import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/database.js';
import { parseListOptions } from '../controllers/crudController.js';
import { CHARTS } from '../services/chartService.js';
import { buildDashboard } from '../services/dashboardService.js';
import { generateReport, REPORTS } from '../services/reportService.js';
import { listRecords } from '../repositories/crudRepository.js';
import { periodFilters } from '../resources/shared.js';
import { notFound } from '../utils/errors.js';
import { slugify } from '../utils/slug.js';
import { sendData, sendList } from '../utils/respond.js';

const auditoriaDef = {
  alias: 'au',
  selectSql: `au.id, au.entidade, au.registro_id, au.acao, au.detalhes, au.criado_em, a.nome as admin_nome`,
  fromSql: `auditoria au left join administradores a on a.id = au.admin_id`,
  searchColumns: ['au.entidade', 'au.acao', 'a.nome'],
  sortColumns: { criado_em: 'au.criado_em', entidade: 'au.entidade' },
  defaultSort: 'criado_em',
  defaultOrder: 'desc',
  filters: {
    ...periodFilters('au.criado_em'),
    entidade: { schema: z.string().regex(/^[a-z_]{3,40}$/), where: (p) => `au.entidade = ${p}` },
    acao: { schema: z.string().regex(/^[a-z_]{3,20}$/), where: (p) => `au.acao = ${p}` },
  },
};

export function buildInsightRoutes({ limiters }) {
  const router = Router({ mergeParams: true });

  router.get('/dashboard', async (req, res) => {
    sendData(res, await buildDashboard(req.condominio, req.query));
  });

  router.get('/graficos/:nome', async (req, res) => {
    const chart = CHARTS[req.params.nome];
    if (!chart) {
      throw notFound('Gráfico inexistente.');
    }
    sendData(res, await chart(req.condominio.id, req.query));
  });

  router.get('/relatorios', (_req, res) => {
    sendData(
      res,
      Object.entries(REPORTS).map(([nome, report]) => ({ nome, titulo: report.title }))
    );
  });

  router.get('/relatorios/:nome.pdf', limiters.reports, async (req, res) => {
    const pdf = await generateReport(req.params.nome, req.condominio, req.query);
    if (!pdf) {
      throw notFound('Relatório inexistente.');
    }
    const filename = `${req.params.nome}-${slugify(req.condominio.slug)}.pdf`;
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
      'Content-Length': String(pdf.length),
    });
    res.end(pdf);
  });

  router.get('/auditoria', async (req, res) => {
    const options = parseListOptions(auditoriaDef, req.query);
    const result = await listRecords(pool, auditoriaDef, req.condominio.id, {
      ...options,
      activeState: 'todos',
    });
    sendList(res, { ...result, page: options.page, pageSize: options.pageSize });
  });

  return router;
}
