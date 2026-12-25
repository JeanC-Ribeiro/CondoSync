import { Router } from 'express';
import { z } from 'zod';
import { findAccessibleCondominio } from '../services/accessService.js';
import { findMediaFile, loadMediaContent } from '../services/uploadService.js';
import { logger } from '../utils/logger.js';

const uuidSchema = z.uuid();

function sendMissing(res) {
  res.status(404).json({ error: { code: 'nao_encontrado', message: 'Arquivo não encontrado.' } });
}

async function canAccess(req, arquivo) {
  const restricted = arquivo.visibilidade === 'privado' || arquivo.origem === 'demo';
  if (!restricted) {
    return true;
  }
  const portalOwnPublicFile =
    arquivo.visibilidade === 'publico' && req.portalAuth?.conta.condominioId === arquivo.condominio_id;
  if (portalOwnPublicFile) {
    return true;
  }
  if (!req.auth) {
    return false;
  }
  return Boolean(await findAccessibleCondominio(req.auth.admin, arquivo.condominio_id));
}

export function buildMediaRouter() {
  const router = Router();
  router.get('/:arquivoId', async (req, res) => {
    const parsed = uuidSchema.safeParse(req.params.arquivoId);
    if (!parsed.success) {
      sendMissing(res);
      return;
    }
    const arquivo = await findMediaFile(parsed.data);
    if (!arquivo || !(await canAccess(req, arquivo))) {
      sendMissing(res);
      return;
    }
    let content;
    try {
      content = await loadMediaContent(arquivo);
    } catch (error) {
      logger.warn('arquivo_indisponivel', { arquivo: arquivo.id, error: error.message });
      sendMissing(res);
      return;
    }
    const isPublic = arquivo.visibilidade === 'publico' && arquivo.origem !== 'demo';
    res.set({
      'Content-Type': arquivo.mime,
      'Content-Length': String(content.length),
      'Cache-Control': isPublic ? 'public, max-age=86400' : 'private, no-store',
      'Content-Disposition': 'inline',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    res.end(content);
  });
  return router;
}
