import { Router } from 'express';
import { config } from '../config/env.js';
import { clearSessionCookie, requireAuth, sessionCookieOptions } from '../middlewares/auth.js';
import { changePassword, describeSession, login } from '../services/authService.js';
import { destroySession, findSessionByToken } from '../services/sessionService.js';
import { sendData } from '../utils/respond.js';

export function buildAuthRouter({ limiters }) {
  const router = Router();

  router.post('/login', limiters.loginByIp, limiters.loginByAccount, async (req, res) => {
    if (req.auth) {
      await destroySession(req.auth.sessionId);
    }
    const session = await login(req.body ?? {}, { userAgent: req.get('user-agent') });
    res.cookie(config.session.cookieName, session.token, sessionCookieOptions(session.expiresAt));
    const auth = await findSessionByToken(session.token);
    sendData(res, await describeSession(auth));
  });

  router.post('/logout', async (req, res) => {
    if (req.auth) {
      await destroySession(req.auth.sessionId);
    }
    clearSessionCookie(res);
    res.status(204).end();
  });

  router.get('/me', requireAuth, async (req, res) => {
    sendData(res, await describeSession(req.auth));
  });

  router.post('/senha', requireAuth, async (req, res) => {
    await changePassword(req.auth, req.body ?? {});
    res.status(204).end();
  });

  return router;
}
