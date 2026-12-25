import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { buildContext } from '../controllers/crudController.js';
import { badRequest } from '../utils/errors.js';
import { sendData } from '../utils/respond.js';
import {
  ACCEPTED_EXTENSIONS,
  ACCEPTED_MIME_TYPES,
  deleteArquivo,
  FINALIDADES,
  getArquivoMetadata,
  saveUploadedImage,
  uploadLimits,
} from '../services/uploadService.js';

const uuidSchema = z.uuid();

function parseUuid(raw) {
  const parsed = uuidSchema.safeParse(raw);
  if (!parsed.success) {
    throw badRequest('Identificador de arquivo inválido.');
  }
  return parsed.data;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: uploadLimits(),
  fileFilter: (_req, file, callback) => {
    if (!ACCEPTED_MIME_TYPES.has(file.mimetype) || !ACCEPTED_EXTENSIONS.test(file.originalname)) {
      callback(badRequest('Tipo de arquivo não permitido. Envie JPEG, PNG ou WebP.'));
      return;
    }
    callback(null, true);
  },
});

export function buildArquivoRoutes({ limiters }) {
  const router = Router({ mergeParams: true });

  router.post('/', limiters.uploads, upload.single('arquivo'), async (req, res) => {
    const finalidade = String(req.body?.finalidade ?? '');
    if (!(finalidade in FINALIDADES)) {
      throw badRequest(`Finalidade inválida. Use: ${Object.keys(FINALIDADES).join(', ')}.`);
    }
    if (!req.file) {
      throw badRequest('Envie o arquivo no campo "arquivo".');
    }
    const saved = await saveUploadedImage(buildContext(req), { buffer: req.file.buffer, finalidade });
    sendData(res, saved, 201);
  });

  router.get('/:arquivoId', async (req, res) => {
    sendData(res, await getArquivoMetadata(buildContext(req), parseUuid(req.params.arquivoId)));
  });

  router.delete('/:arquivoId', async (req, res) => {
    await deleteArquivo(buildContext(req), parseUuid(req.params.arquivoId));
    res.status(204).end();
  });

  return router;
}
