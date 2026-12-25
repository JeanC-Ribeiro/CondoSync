import { Router } from 'express';
import {
  listPublicPortals,
  portalEventItem,
  portalEvents,
  portalHome,
  portalNews,
  portalNewsItem,
  portalPollItem,
  portalPolls,
  publicCondominio,
  resolvePortal,
} from '../services/publicService.js';
import { sendData } from '../utils/respond.js';

function cacheHeaders(res, portal) {
  res.set('Cache-Control', portal.preview ? 'private, no-store' : 'public, max-age=60');
  if (portal.preview) {
    res.set('X-Robots-Tag', 'noindex, nofollow');
  }
}

export function buildPublicRouter() {
  const router = Router();

  router.get('/condominios', async (_req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    sendData(res, await listPublicPortals());
  });

  const portalRouter = Router({ mergeParams: true });
  portalRouter.use(async (req, res, next) => {
    req.portal = await resolvePortal(req.params.slug, req.auth, req.portalAuth);
    cacheHeaders(res, req.portal);
    next();
  });
  portalRouter.get('/', async (req, res) => sendData(res, await portalHome(req.portal)));
  portalRouter.get('/sobre', (req, res) => sendData(res, publicCondominio(req.portal)));
  portalRouter.get('/noticias', async (req, res) => res.json(await portalNews(req.portal, req.query)));
  portalRouter.get('/noticias/:noticiaSlug', async (req, res) =>
    sendData(res, await portalNewsItem(req.portal, req.params.noticiaSlug))
  );
  portalRouter.get('/eventos', async (req, res) => res.json(await portalEvents(req.portal, req.query)));
  portalRouter.get('/eventos/:eventoSlug', async (req, res) =>
    sendData(res, await portalEventItem(req.portal, req.params.eventoSlug))
  );
  portalRouter.get('/enquetes', async (req, res) => res.json(await portalPolls(req.portal, req.query)));
  portalRouter.get('/enquetes/:enqueteId', async (req, res) =>
    sendData(res, await portalPollItem(req.portal, req.params.enqueteId))
  );

  router.use('/condominios/:slug', portalRouter);
  return router;
}
