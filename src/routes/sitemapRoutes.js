import { Router } from 'express';
import { config } from '../config/env.js';
import { pool } from '../config/database.js';

function escapeXml(value) {
  return String(value).replace(
    /[<>&'"]/g,
    (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[char]
  );
}

export function buildSitemapRouter() {
  const router = Router();
  router.get('/sitemap.xml', async (_req, res) => {
    const { rows } = await pool.query(
      `select c.slug, null::text as tipo, null::text as item, c.atualizado_em from condominios c
        where c.ativo and c.portal_publicado and c.origem <> 'demo'
       union all
       select c.slug, 'noticias', n.slug, n.atualizado_em from noticias n join condominios c on c.id = n.condominio_id
        where c.ativo and c.portal_publicado and c.origem <> 'demo' and n.ativo and n.status = 'publicado' and n.publicado_em <= now()
       union all
       select c.slug, 'eventos', e.slug, e.atualizado_em from eventos e join condominios c on c.id = e.condominio_id
        where c.ativo and c.portal_publicado and c.origem <> 'demo' and e.ativo and e.publico
       limit 5000`
    );
    const urls = rows.map((row) => {
      const loc = row.tipo
        ? `${config.publicUrl}/blog/${row.slug}/${row.tipo}/${row.item}`
        : `${config.publicUrl}/blog/${row.slug}`;
      return `<url><loc>${escapeXml(loc)}</loc><lastmod>${new Date(row.atualizado_em).toISOString()}</lastmod></url>`;
    });
    res
      .type('application/xml')
      .set('Cache-Control', 'public, max-age=3600')
      .send(
        `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${escapeXml(`${config.publicUrl}/blog`)}</loc></url>${urls.join('')}</urlset>`
      );
  });
  return router;
}
