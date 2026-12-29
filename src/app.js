import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { config } from './config/env.js';
import { csrfProtection, loadSession, originCheck, requireAuth } from './middlewares/auth.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { buildRateLimiters } from './middlewares/rateLimits.js';
import { docsSecurityHeaders, permissionsPolicy, securityHeaders } from './middlewares/security.js';
import { requireCondominioAccess } from './middlewares/tenant.js';
import { buildAuthRouter } from './routes/authRoutes.js';
import { buildDemoRouter } from './routes/demoRoutes.js';
import { buildMediaRouter } from './routes/mediaRoutes.js';
import { buildPageRouter, sendNotFoundPage } from './routes/pageRoutes.js';
import { buildPortalRouter } from './routes/portalRoutes.js';
import { loadPortalSession } from './middlewares/portalAuth.js';
import { buildAdminRouter, buildCondominioRouter } from './routes/platformRoutes.js';
import { buildPublicRouter } from './routes/publicRoutes.js';
import { buildSitemapRouter } from './routes/sitemapRoutes.js';
import { buildSystemRouter, healthHandler } from './routes/systemRoutes.js';
import { buildTenantRouter, crudServices } from './routes/tenantRoutes.js';

const STATIC_OPTIONS = { index: false, fallthrough: true, maxAge: 0 };
const PUBLIC_API_DOCUMENTS = new Set(['/health', '/openapi.json', '/demo']);
const VENDOR_OPTIONS = { ...STATIC_OPTIONS, maxAge: config.isProduction ? '1d' : 0 };

function vendor(relative) {
  return express.static(path.join(config.projectRoot, 'node_modules', relative), VENDOR_OPTIONS);
}

function mountStatic(app) {
  const publicDir = path.join(config.projectRoot, 'public');
  app.use('/assets', express.static(path.join(publicDir, 'assets'), STATIC_OPTIONS));
  app.use('/admin/js', express.static(path.join(publicDir, 'admin', 'js'), STATIC_OPTIONS));
  app.use('/blog/js', express.static(path.join(publicDir, 'blog', 'js'), STATIC_OPTIONS));
  app.use('/vendor/bootstrap', vendor('bootstrap/dist'));
  app.use('/vendor/bootstrap-icons', vendor('bootstrap-icons/font'));
  app.use('/vendor/chart.js', vendor('chart.js/dist'));
  app.use('/vendor/swagger-ui', vendor('swagger-ui-dist'));
  app.get('/favicon.ico', (_req, res) => res.redirect(301, '/assets/img/favicon.svg'));
}

function privateByDefault(req, res, next) {
  const publicDocument = req.method === 'GET' && PUBLIC_API_DOCUMENTS.has(req.path);
  if (!publicDocument) {
    res.set('Cache-Control', 'no-store');
  }
  next();
}

function buildApiRouter(limiters) {
  const api = express.Router();
  api.use(privateByDefault);
  api.use(limiters.api);
  api.use(originCheck);
  api.use(
    csrfProtection({
      exemptPaths: ['/auth/login', '/demo/sessoes', '/demo/portal'],
      exemptPrefixes: ['/portal/'],
    })
  );
  api.use('/', buildSystemRouter({ crudServices }));
  api.use('/auth', buildAuthRouter({ limiters }));
  api.use('/demo', buildDemoRouter({ limiters }));
  api.use('/publico', limiters.publicApi, buildPublicRouter());
  api.use('/portal/:slug', limiters.publicApi, buildPortalRouter({ limiters }));
  api.use('/administradores', buildAdminRouter());
  api.use('/condominios', buildCondominioRouter());
  api.use(
    '/condominios/:condominioId',
    requireAuth,
    requireCondominioAccess,
    buildTenantRouter({ limiters })
  );
  api.use(notFoundHandler);
  return api;
}

export function createApp({ rateLimitMultiplier = 1 } = {}) {
  const app = express();
  const limiters = buildRateLimiters({ multiplier: rateLimitMultiplier });
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.set('etag', 'strong');

  app.use(securityHeaders);
  app.use(permissionsPolicy);
  app.get('/healthz', healthHandler);
  mountStatic(app);
  app.use(cookieParser());
  app.use(express.json({ limit: '256kb', strict: true }));
  app.use(loadSession);
  app.use(loadPortalSession);

  app.use('/media', buildMediaRouter());
  app.use('/api/v1', buildApiRouter(limiters));
  app.use('/api/docs', docsSecurityHeaders);
  app.use(buildSitemapRouter());
  app.use(buildPageRouter());

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      notFoundHandler(req, res);
      return;
    }
    sendNotFoundPage(res);
  });
  app.use(errorHandler);
  return app;
}
