import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { findPortalSession } from '../services/portalSessionService.js';
import { forbidden, unauthorized } from '../utils/errors.js';
import { sessionCookieOptions } from './auth.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function clearPortalCookie(res) {
  res.clearCookie(config.session.portalCookieName, { ...sessionCookieOptions(), expires: undefined });
}

export function setPortalCookie(res, session) {
  res.cookie(config.session.portalCookieName, session.token, sessionCookieOptions(session.expiresAt));
}

export async function loadPortalSession(req, res, next) {
  const token = req.cookies?.[config.session.portalCookieName];
  req.portalAuth = null;
  if (token) {
    req.portalAuth = await findPortalSession(token);
    if (!req.portalAuth) {
      clearPortalCookie(res);
    }
  }
  next();
}

export function requirePortalSession(req, _res, next) {
  if (!req.portalAuth || req.portalAuth.conta.condominioSlug !== req.params.slug) {
    throw unauthorized('Entre com sua conta do portal deste condomínio.');
  }
  next();
}

export function portalCsrf(req, _res, next) {
  if (SAFE_METHODS.has(req.method) || !req.portalAuth) {
    next();
    return;
  }
  const expected = req.portalAuth.csrfToken;
  const received = req.get('x-csrf-token');
  if (
    typeof received !== 'string' ||
    received.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received))
  ) {
    throw forbidden('Token CSRF ausente ou inválido.');
  }
  next();
}
