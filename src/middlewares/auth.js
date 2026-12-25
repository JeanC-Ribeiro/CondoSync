import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { findSessionByToken } from '../services/sessionService.js';
import { forbidden, unauthorized } from '../utils/errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function sessionCookieOptions(expiresAt) {
  return {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  };
}

export function clearSessionCookie(res) {
  res.clearCookie(config.session.cookieName, { ...sessionCookieOptions(), expires: undefined });
}

export async function loadSession(req, res, next) {
  const token = req.cookies?.[config.session.cookieName];
  req.auth = null;
  if (token) {
    req.auth = await findSessionByToken(token);
    if (!req.auth) {
      clearSessionCookie(res);
    }
  }
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.auth) {
    throw unauthorized();
  }
  next();
}

export function requirePlatformAdmin(req, _res, next) {
  if (!req.auth) {
    throw unauthorized();
  }
  if (req.auth.admin.papel !== 'plataforma') {
    throw forbidden('Operação exclusiva do administrador geral da plataforma.');
  }
  next();
}

export function rejectDemo(message = 'Operação indisponível no ambiente demonstrativo.') {
  return (req, _res, next) => {
    if (req.auth?.admin.isDemo) {
      throw forbidden(message);
    }
    next();
  };
}

function tokensMatch(expected, received) {
  if (typeof received !== 'string' || received.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}

export function csrfProtection({ exemptPaths = [], exemptPrefixes = [] } = {}) {
  const exempt = new Set(exemptPaths);
  return (req, _res, next) => {
    if (
      SAFE_METHODS.has(req.method) ||
      !req.auth ||
      exempt.has(req.path) ||
      exemptPrefixes.some((prefix) => req.path.startsWith(prefix))
    ) {
      next();
      return;
    }
    if (!tokensMatch(req.auth.csrfToken, req.get('x-csrf-token'))) {
      throw forbidden('Token CSRF ausente ou inválido.');
    }
    next();
  };
}

function requestOrigin(req) {
  const origin = req.get('origin');
  if (origin) {
    return origin;
  }
  const referer = req.get('referer');
  if (!referer) {
    return null;
  }
  try {
    return new URL(referer).origin;
  } catch {
    return 'invalid';
  }
}

export function originCheck(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  const origin = requestOrigin(req);
  if (origin === null) {
    next();
    return;
  }
  const ownOrigin = `${req.protocol}://${req.get('host')}`;
  if (origin === ownOrigin || config.allowedOrigins.includes(origin) || origin === config.publicUrl) {
    next();
    return;
  }
  throw forbidden('Origem da requisição não permitida.');
}
