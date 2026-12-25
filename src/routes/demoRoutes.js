import { Router } from 'express';
import { config } from '../config/env.js';
import { clearSessionCookie, requireAuth, sessionCookieOptions } from '../middlewares/auth.js';
import { clearPortalCookie, portalCsrf, setPortalCookie } from '../middlewares/portalAuth.js';
import {
  demoStatus,
  endDemoSession,
  endPortalDemo,
  restoreDemoData,
  startDemoSession,
  startPortalDemo,
} from '../services/demoService.js';
import { destroyPortalSession } from '../services/portalSessionService.js';
import { destroySession } from '../services/sessionService.js';
import { sendData } from '../utils/respond.js';

export function buildDemoRouter({ limiters }) {
  const router = Router();

  router.get('/', (_req, res) => {
    sendData(res, {
      habilitado: config.demo.enabled,
      duracao_minutos: config.demo.sessionMinutes,
      limite_criacoes: config.demo.maxCreations,
      limite_uploads: config.demo.maxUploads,
    });
  });

  router.post('/sessoes', limiters.demoStart, async (req, res) => {
    if (req.auth) {
      await destroySession(req.auth.sessionId);
    }
    const session = await startDemoSession({ ip: req.ip, userAgent: req.get('user-agent') });
    res.cookie(config.session.cookieName, session.token, sessionCookieOptions(session.expiresAt));
    sendData(res, { expira_em: session.expiresAt, redirecionar_para: '/admin' }, 201);
  });

  router.post('/portal', limiters.demoStart, async (req, res) => {
    if (req.portalAuth) {
      await destroyPortalSession(req.portalAuth.sessionId);
    }
    const body = req.body ?? {};
    const session = await startPortalDemo({
      ip: req.ip,
      userAgent: req.get('user-agent'),
      auth: req.auth,
      slug: body.slug,
      perfil: body.perfil,
    });
    setPortalCookie(res, session);
    res.set('Cache-Control', 'no-store');
    sendData(
      res,
      { expira_em: session.expiresAt, perfil: session.perfil, redirecionar_para: session.redirect },
      201
    );
  });

  router.delete('/portal', portalCsrf, async (req, res) => {
    await endPortalDemo(req.portalAuth);
    clearPortalCookie(res);
    res.status(204).end();
  });

  router.get('/status', requireAuth, async (req, res) => {
    sendData(res, req.auth.admin.isDemo ? await demoStatus(req.auth) : null);
  });

  router.post('/restaurar', requireAuth, async (req, res) => {
    await restoreDemoData(req.auth);
    res.status(204).end();
  });

  router.delete('/sessoes', requireAuth, async (req, res) => {
    await endDemoSession(req.auth);
    clearSessionCookie(res);
    res.status(204).end();
  });

  return router;
}
