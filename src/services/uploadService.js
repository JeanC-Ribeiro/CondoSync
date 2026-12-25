import crypto from 'node:crypto';
import sharp from 'sharp';
import { config } from '../config/env.js';
import { pool, withTransaction } from '../config/database.js';
import { badRequest, notFound } from '../utils/errors.js';
import { recordAudit } from './auditService.js';
import { consumeDemoUpload } from './demoQuotaService.js';
import { readStoredFile, removeStoredFile, storageDriver } from './storage.js';

export const FINALIDADES = {
  logo: { visibilidade: 'publico', width: 512, height: 512, fit: 'inside' },
  capa: { visibilidade: 'publico', width: 1920, height: 1080, fit: 'inside' },
  noticia: { visibilidade: 'publico', width: 1600, height: 1000, fit: 'inside' },
  evento: { visibilidade: 'publico', width: 1600, height: 1000, fit: 'inside' },
  empresa: { visibilidade: 'publico', width: 512, height: 512, fit: 'inside' },
  foto: { visibilidade: 'privado', width: 600, height: 600, fit: 'cover' },
};

const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp']);
export const ACCEPTED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const ACCEPTED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

async function normalizeImage(buffer, finalidade) {
  let metadata;
  try {
    metadata = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw badRequest('O arquivo enviado não é uma imagem válida.');
  }
  if (!ACCEPTED_FORMATS.has(metadata.format)) {
    throw badRequest('Formato não permitido. Envie JPEG, PNG ou WebP.');
  }
  const spec = FINALIDADES[finalidade];
  const { data, info } = await sharp(buffer, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: spec.width, height: spec.height, fit: spec.fit, withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

export async function saveUploadedImage(ctx, { buffer, finalidade }) {
  if (!FINALIDADES[finalidade]) {
    throw badRequest('Finalidade de imagem inválida.');
  }
  if (!buffer || buffer.length === 0) {
    throw badRequest('Nenhum arquivo enviado.');
  }
  const image = await normalizeImage(buffer, finalidade);
  const { visibilidade } = FINALIDADES[finalidade];
  const id = crypto.randomUUID();
  const key = `${id}.webp`;
  const driver = storageDriver();
  let stored = false;
  try {
    return await withTransaction(async (client) => {
      await consumeDemoUpload(client, ctx, image.data.length);
      await client.query(
        `insert into arquivos (id, condominio_id, visibilidade, driver, chave, mime, tamanho, largura, altura, finalidade, criado_por_admin_id)
         values ($1, $2, $3, $4, $5, 'image/webp', $6, $7, $8, $9, $10)`,
        [
          id,
          ctx.condominioId,
          visibilidade,
          driver.name,
          key,
          image.data.length,
          image.width,
          image.height,
          finalidade,
          ctx.admin.id,
        ]
      );
      await driver.put(key, image.data, visibilidade, { db: client, arquivoId: id });
      stored = true;
      await recordAudit(client, ctx, {
        entidade: 'arquivos',
        acao: 'upload',
        detalhes: { arquivo: id, finalidade },
      });
      return {
        id,
        url: `/media/${id}`,
        visibilidade,
        finalidade,
        largura: image.width,
        altura: image.height,
        tamanho: image.data.length,
      };
    });
  } catch (error) {
    if (stored && driver.name === 'local') {
      await driver.remove(key, visibilidade).catch(() => {});
    }
    throw error;
  }
}

export async function getArquivoMetadata(ctx, arquivoId) {
  const { rows } = await pool.query(
    `select id, visibilidade, finalidade, mime, tamanho, largura, altura, criado_em, '/media/' || id::text as url
       from arquivos where condominio_id = $1 and id = $2`,
    [ctx.condominioId, arquivoId]
  );
  if (!rows[0]) {
    throw notFound('Arquivo não encontrado.');
  }
  return rows[0];
}

export async function deleteArquivo(ctx, arquivoId) {
  const arquivo = await withTransaction(async (client) => {
    const { rows } = await client.query(
      'select * from arquivos where condominio_id = $1 and id = $2 for update',
      [ctx.condominioId, arquivoId]
    );
    if (!rows[0]) {
      throw notFound('Arquivo não encontrado.');
    }
    await client.query('delete from arquivos where id = $1', [arquivoId]);
    await recordAudit(client, ctx, {
      entidade: 'arquivos',
      acao: 'remover_arquivo',
      detalhes: { arquivo: arquivoId },
    });
    return rows[0];
  });
  await removeStoredFile(arquivo);
}

export async function findMediaFile(arquivoId) {
  const { rows } = await pool.query(
    `select a.id, a.condominio_id, a.visibilidade, a.driver, a.chave, a.mime, c.origem
       from arquivos a join condominios c on c.id = a.condominio_id
      where a.id = $1`,
    [arquivoId]
  );
  return rows[0] ?? null;
}

export async function loadMediaContent(arquivo) {
  return readStoredFile(arquivo);
}

export function uploadLimits() {
  return { fileSize: config.storage.maxBytes, files: 1, fields: 4, parts: 6 };
}
