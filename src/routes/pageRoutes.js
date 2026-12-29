import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { config } from '../config/env.js';
import { portalEventItem, portalNewsItem, resolvePortal } from '../services/publicService.js';
import { AppError } from '../utils/errors.js';

const PUBLIC_DIR = path.join(config.projectRoot, 'public');
const templateCache = new Map();

function readTemplate(relativePath) {
  if (config.isProduction && templateCache.has(relativePath)) {
    return templateCache.get(relativePath);
  }
  const content = fs.readFileSync(path.join(PUBLIC_DIR, relativePath), 'utf8');
  templateCache.set(relativePath, content);
  return content;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncate(text, max) {
  const clean = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function sendHtml(res, html, status = 200) {
  if (!res.get('Cache-Control')) {
    res.set('Cache-Control', 'no-cache');
  }
  res.status(status).type('html').send(html);
}

function sendNotFoundPage(res) {
  sendHtml(res, readTemplate('404.html'), 404);
}

const SECTION_TITLES = {
  noticias: 'Notícias',
  eventos: 'Eventos',
  enquetes: 'Enquetes',
  sobre: 'Sobre o condomínio',
  entrar: 'Entrar',
  'minha-conta': 'Minha conta',
};

const PRIVATE_SECTIONS = new Set(['entrar', 'minha-conta']);

async function portalMeta(portal, segments) {
  const condominio = portal.condominio;
  const base = {
    title: `${condominio.nome} — Portal do condomínio`,
    description: truncate(
      condominio.portal_slogan || condominio.descricao || `Portal oficial do ${condominio.nome}.`,
      160
    ),
    image: condominio.capa_url,
  };
  const [section, itemSlug] = segments;
  if (!section) {
    return base;
  }
  if (section === 'noticias' && itemSlug) {
    const noticia = await portalNewsItem(portal, itemSlug);
    return {
      title: `${noticia.titulo} — ${condominio.nome}`,
      description: truncate(noticia.resumo || noticia.conteudo, 160),
      image: noticia.imagem_url || base.image,
      type: 'article',
    };
  }
  if (section === 'eventos' && itemSlug) {
    const evento = await portalEventItem(portal, itemSlug);
    return {
      title: `${evento.titulo} — ${condominio.nome}`,
      description: truncate(evento.descricao, 160),
      image: evento.imagem_url || base.image,
    };
  }
  if (SECTION_TITLES[section] && !itemSlug) {
    return { ...base, title: `${SECTION_TITLES[section]} — ${condominio.nome}` };
  }
  if (section === 'enquetes' && itemSlug) {
    return { ...base, title: `Enquete — ${condominio.nome}` };
  }
  return null;
}

function renderPortal(meta, portal, url, privateSection) {
  const absolute = (value) =>
    value ? `${config.publicUrl}${value}` : `${config.publicUrl}/assets/img/og-condosync.png`;
  const replacements = {
    __META_TITLE__: escapeHtml(meta.title),
    __META_DESCRIPTION__: escapeHtml(meta.description),
    __META_IMAGE__: escapeHtml(absolute(meta.image)),
    __META_URL__: escapeHtml(`${config.publicUrl}${url}`),
    __META_TYPE__: meta.type ?? 'website',
    __META_ROBOTS__: portal.preview || privateSection ? 'noindex, nofollow' : 'index, follow',
    __PORTAL_SLUG__: escapeHtml(portal.condominio.slug),
  };
  return Object.entries(replacements).reduce(
    (html, [key, value]) => html.split(key).join(value),
    readTemplate('blog/portal.html')
  );
}

async function handlePortal(req, res) {
  const segments = (req.params.rest ?? []).filter(Boolean);
  if (segments.length > 2) {
    sendNotFoundPage(res);
    return;
  }
  try {
    const portal = await resolvePortal(req.params.slug, req.auth, req.portalAuth);
    const meta = await portalMeta(portal, segments);
    if (!meta) {
      sendNotFoundPage(res);
      return;
    }
    const privateSection = PRIVATE_SECTIONS.has(segments[0]);
    if (privateSection && segments.length > 1) {
      sendNotFoundPage(res);
      return;
    }
    if (portal.preview || privateSection) {
      res.set('X-Robots-Tag', 'noindex, nofollow');
    }
    if (portal.preview || privateSection || req.portalAuth) {
      res.set('Cache-Control', 'no-store');
    }
    sendHtml(res, renderPortal(meta, portal, req.originalUrl.split('?')[0], privateSection));
  } catch (error) {
    if (error instanceof AppError && error.status === 404) {
      sendNotFoundPage(res);
      return;
    }
    throw error;
  }
}

function adminShell(req, res) {
  if (!req.auth) {
    res.redirect(`/admin/login?next=${encodeURIComponent(req.originalUrl)}`);
    return;
  }
  res.set('Cache-Control', 'no-store');
  sendHtml(res, readTemplate('admin/index.html'));
}

export function buildPageRouter() {
  const router = Router();
  router.get('/', (_req, res) => sendHtml(res, readTemplate('index.html')));
  router.get('/admin/login', (req, res) => {
    if (req.auth) {
      res.redirect('/admin');
      return;
    }
    res.set('Cache-Control', 'no-store');
    sendHtml(res, readTemplate('admin/login.html'));
  });
  router.get('/admin', adminShell);
  router.get('/admin/*splat', adminShell);
  router.get('/api/docs', (_req, res) => sendHtml(res, readTemplate('docs.html')));
  router.get('/blog', (_req, res) => sendHtml(res, readTemplate('blog/index.html')));
  router.get('/blog/:slug', handlePortal);
  router.get('/blog/:slug/*rest', handlePortal);
  router.get('/robots.txt', (_req, res) => {
    res
      .type('text/plain')
      .send(
        `User-agent: *\nDisallow: /admin\nDisallow: /api/\nAllow: /blog\nSitemap: ${config.publicUrl}/sitemap.xml\n`
      );
  });
  return router;
}

export { sendNotFoundPage };
