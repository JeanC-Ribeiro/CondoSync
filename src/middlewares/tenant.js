import { findAccessibleCondominio } from '../services/accessService.js';
import { badRequest, forbidden, notFound, unauthorized } from '../utils/errors.js';

export function parseId(raw, label = 'identificador') {
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0 || String(value) !== String(raw)) {
    throw badRequest(`${label} inválido.`);
  }
  return value;
}

export async function requireCondominioAccess(req, _res, next) {
  if (!req.auth) {
    throw unauthorized();
  }
  const condominioId = parseId(req.params.condominioId, 'Condomínio');
  const condominio = await findAccessibleCondominio(req.auth.admin, condominioId);
  if (!condominio) {
    if (req.auth.admin.papel === 'plataforma') {
      throw notFound('Condomínio não encontrado.');
    }
    throw forbidden('Você não possui acesso a este condomínio.');
  }
  if (!condominio.ativo && req.method !== 'GET') {
    throw forbidden('Condomínio inativo: operações de escrita estão bloqueadas.');
  }
  req.condominio = condominio;
  next();
}
