import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

const PG_ERRORS = {
  23505: { status: 409, code: 'duplicado', message: 'Já existe um registro ativo com esses dados.' },
  23503: {
    status: 422,
    code: 'referencia_invalida',
    message: 'Referência a registro inexistente ou de outro condomínio.',
  },
  23514: { status: 422, code: 'regra_violada', message: 'Os dados violam uma regra de integridade.' },
  23502: { status: 422, code: 'campo_obrigatorio', message: 'Campo obrigatório ausente.' },
  '22P02': { status: 400, code: 'requisicao_invalida', message: 'Formato de dado inválido.' },
  22001: { status: 422, code: 'texto_longo', message: 'Um dos campos excede o tamanho máximo.' },
  22007: { status: 400, code: 'data_invalida', message: 'Data ou horário inválido.' },
  22008: { status: 400, code: 'data_invalida', message: 'Data ou horário fora do intervalo permitido.' },
};

function formatZodIssues(error) {
  return error.issues.map((issue) => ({
    campo: issue.path.join('.') || null,
    mensagem: issue.message,
  }));
}

function fromKnownError(error) {
  if (error instanceof AppError) {
    return { status: error.status, code: error.code, message: error.message, details: error.details };
  }
  if (error instanceof ZodError) {
    return {
      status: 400,
      code: 'validacao',
      message: 'Dados inválidos.',
      details: formatZodIssues(error),
    };
  }
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return {
      status: tooLarge ? 413 : 400,
      code: tooLarge ? 'arquivo_grande' : 'upload_invalido',
      message: tooLarge ? 'Arquivo excede o tamanho máximo permitido.' : 'Upload inválido.',
    };
  }
  if (error?.type === 'entity.too.large') {
    return { status: 413, code: 'payload_grande', message: 'Requisição excede o tamanho máximo.' };
  }
  if (error?.type === 'entity.parse.failed') {
    return { status: 400, code: 'json_invalido', message: 'JSON malformado.' };
  }
  if (typeof error?.code === 'string' && PG_ERRORS[error.code]) {
    return { ...PG_ERRORS[error.code] };
  }
  return null;
}

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'rota_inexistente', message: 'Recurso não encontrado.' } });
}

export function errorHandler(error, req, res, _next) {
  const known = fromKnownError(error);
  if (!known) {
    logger.error('erro_nao_tratado', { method: req.method, path: req.path, error: error?.message });
  }
  const payload = known ?? { status: 500, code: 'erro_interno', message: 'Erro interno do servidor.' };
  if (res.headersSent) {
    res.end();
    return;
  }
  const body = { error: { code: payload.code, message: payload.message } };
  if (payload.details) {
    body.error.details = payload.details;
  }
  res.status(payload.status).json(body);
}
