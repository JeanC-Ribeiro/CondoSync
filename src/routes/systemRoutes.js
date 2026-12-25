import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/env.js';
import { query } from '../config/database.js';
import { buildOpenApi } from '../docs/openapi.js';
import { requireAuth } from '../middlewares/auth.js';
import { PRIORIDADES, STATUS_AGENDAMENTO, STATUS_ALERTA, TIPOS_ALERTA } from '../resources/chamados.js';
import { CATEGORIAS_NOTICIA } from '../resources/conteudo.js';
import { STATUS_OCUPACAO } from '../resources/estrutura.js';
import { TIPOS_VISITA } from '../resources/visitas.js';
import { FINALIDADES } from '../services/uploadService.js';
import { sendData } from '../utils/respond.js';

const packageJson = JSON.parse(fs.readFileSync(path.join(config.projectRoot, 'package.json'), 'utf8'));

async function loadLookups() {
  const [tiposUsuario, tiposZona, statusChamado] = await Promise.all([
    query('select id, codigo, nome from tipos_usuario order by id'),
    query('select id, codigo, nome from tipos_zona order by id'),
    query('select id, codigo, nome, finaliza from status_chamado order by ordem'),
  ]);
  return {
    tipos_usuario: tiposUsuario.rows,
    tipos_zona: tiposZona.rows,
    status_chamado: statusChamado.rows,
  };
}

export async function healthHandler(_req, res) {
  try {
    await query('select 1');
    res.json({
      status: 'ok',
      banco: 'ok',
      versao: packageJson.version,
      uptime_s: Math.round(process.uptime()),
    });
  } catch {
    res.status(503).json({ status: 'degradado', banco: 'indisponivel' });
  }
}

export function buildSystemRouter({ crudServices }) {
  const router = Router();
  let openApiCache = null;

  router.get('/health', healthHandler);

  router.get('/openapi.json', (_req, res) => {
    openApiCache ??= buildOpenApi(crudServices, { serverUrl: config.publicUrl });
    res.json(openApiCache);
  });

  router.get('/referencias', requireAuth, async (_req, res) => {
    sendData(res, {
      ...(await loadLookups()),
      prioridades: PRIORIDADES,
      status_agendamento: STATUS_AGENDAMENTO,
      status_alerta: STATUS_ALERTA,
      tipos_alerta: TIPOS_ALERTA,
      categorias_noticia: CATEGORIAS_NOTICIA,
      status_ocupacao: STATUS_OCUPACAO,
      tipos_visita: TIPOS_VISITA,
      finalidades_imagem: Object.keys(FINALIDADES),
    });
  });

  for (const [route, key] of [
    ['/tipos_usuario', 'tipos_usuario'],
    ['/tipos_zona', 'tipos_zona'],
    ['/status_chamado', 'status_chamado'],
  ]) {
    router.get(route, requireAuth, async (_req, res) => sendData(res, (await loadLookups())[key]));
    router.get(`${route}/:id`, requireAuth, async (req, res) => {
      const item = (await loadLookups())[key].find((entry) => String(entry.id) === req.params.id);
      if (!item) {
        res.status(404).json({ error: { code: 'nao_encontrado', message: 'Registro não encontrado.' } });
        return;
      }
      sendData(res, item);
    });
  }

  return router;
}
