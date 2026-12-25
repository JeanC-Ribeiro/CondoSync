import { Router } from 'express';
import {
  clearPortalCookie,
  portalCsrf,
  requirePortalSession,
  setPortalCookie,
} from '../middlewares/portalAuth.js';
import { changePortalPassword, describePortalSession, portalLogin } from '../services/portalAuthService.js';
import { destroyPortalSession, findPortalSession } from '../services/portalSessionService.js';
import { castPortalVote, participationHistory, pollParticipation } from '../services/portalVoteService.js';
import { notFound } from '../utils/errors.js';
import { sendData } from '../utils/respond.js';

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function noStore(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

function validSlug(req, _res, next) {
  if (!SLUG_PATTERN.test(req.params.slug) || req.params.slug.length > 80) {
    throw notFound('Portal não encontrado.');
  }
  next();
}

export function buildPortalRouter({ limiters }) {
  const router = Router({ mergeParams: true });
  router.use(noStore, validSlug);

  router.post('/login', limiters.portalLoginByIp, limiters.portalLoginByAccount, async (req, res) => {
    if (req.portalAuth) {
      await destroyPortalSession(req.portalAuth.sessionId);
    }
    const session = await portalLogin(req.params.slug, req.body ?? {}, { userAgent: req.get('user-agent') });
    setPortalCookie(res, session);
    sendData(res, describePortalSession(await findPortalSession(session.token)));
  });

  router.use(portalCsrf);

  router.post('/logout', async (req, res) => {
    if (req.portalAuth) {
      await destroyPortalSession(req.portalAuth.sessionId);
    }
    clearPortalCookie(res);
    res.status(204).end();
  });

  router.get('/sessao', (req, res) => {
    const own = req.portalAuth?.conta.condominioSlug === req.params.slug;
    sendData(res, own ? describePortalSession(req.portalAuth) : null);
  });

  router.post('/senha', requirePortalSession, async (req, res) => {
    await changePortalPassword(req.portalAuth, req.body ?? {});
    res.status(204).end();
  });

  router.get('/participacoes', requirePortalSession, async (req, res) => {
    sendData(res, await participationHistory(req.portalAuth));
  });

  router.get('/enquetes/:enqueteId/participacao', requirePortalSession, async (req, res) => {
    sendData(res, await pollParticipation(req.portalAuth, req.params.enqueteId));
  });

  router.post('/enquetes/:enqueteId/votos', limiters.portalVotes, requirePortalSession, async (req, res) => {
    sendData(res, await castPortalVote(req.portalAuth, req.params.enqueteId, req.body ?? {}), 201);
  });

  return router;
}
