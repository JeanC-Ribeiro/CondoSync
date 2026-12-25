import { z } from 'zod';
import { refreshOccupancy } from '../services/linkService.js';
import { unprocessable } from '../utils/errors.js';
import { isValidCnpj } from '../utils/documents.js';
import {
  optionalCep,
  optionalCpfOrCnpj,
  optionalEmail,
  optionalId,
  optionalPhone,
  optionalText,
  requiredText,
} from '../validators/common.js';
import { assertCondominioSupports, defineResource, idFilter, mediaUrl, reference } from './shared.js';

async function validateEmpresa(_db, ctx, values) {
  assertCondominioSupports(
    ctx,
    ['empresarial', 'misto'],
    'Empresas só podem ser cadastradas em condomínios empresariais ou mistos.'
  );
  if (values.documento && !isValidCnpj(values.documento)) {
    throw unprocessable('Empresas devem possuir CNPJ válido.', [
      { campo: 'documento', mensagem: 'Informe um CNPJ.' },
    ]);
  }
}

async function beforeInactivateEmpresa(db, ctx, current) {
  await db.query(
    'update empresa_usuarios set ativo = false where condominio_id = $1 and empresa_id = $2 and ativo',
    [ctx.condominioId, current.id]
  );
  const { rows } = await db.query(
    `update empresa_unidades set ativo = false where condominio_id = $1 and empresa_id = $2 and ativo returning unidade_id`,
    [ctx.condominioId, current.id]
  );
  for (const row of rows) {
    await refreshOccupancy(db, ctx.condominioId, row.unidade_id);
  }
}

export const empresasResource = defineResource({
  name: 'empresas',
  label: 'Empresa',
  table: 'empresas',
  alias: 'e',
  selectSql: `
    e.id, e.razao_social, e.nome_fantasia, e.documento, e.ramo, e.cep, e.endereco, e.telefone, e.email,
    e.logo_arquivo_id, ${mediaUrl('e.logo_arquivo_id')} as logo_url, e.responsavel_usuario_id,
    r.nome as responsavel_nome, e.ativo, e.criado_em, e.atualizado_em,
    (select count(*)::int from empresa_usuarios eu where eu.empresa_id = e.id and eu.ativo) as usuarios_total,
    (select string_agg(un.identificador, ', ' order by un.identificador collate ordenacao_natural)
       from empresa_unidades eun join unidades un on un.id = eun.unidade_id
      where eun.empresa_id = e.id and eun.ativo and un.ativo) as unidades_resumo`,
  fromSql: `empresas e left join usuarios r on r.condominio_id = e.condominio_id and r.id = e.responsavel_usuario_id`,
  createSchema: z.strictObject({
    razao_social: requiredText(150, 3),
    nome_fantasia: optionalText(120),
    documento: optionalCpfOrCnpj,
    ramo: optionalText(80),
    cep: optionalCep,
    endereco: optionalText(160),
    telefone: optionalPhone,
    email: optionalEmail,
    logo_arquivo_id: z.preprocess((value) => (value === '' ? null : value), z.uuid().nullable()).optional(),
    responsavel_usuario_id: optionalId,
  }),
  references: {
    responsavel_usuario_id: reference.usuario('Responsável', 'tipo_usuario_id in (3, 4)'),
    logo_arquivo_id: reference.arquivo(['empresa', 'logo'], 'Logotipo'),
  },
  searchColumns: ['e.razao_social', 'e.nome_fantasia', 'e.documento', 'e.ramo', 'r.nome'],
  sortColumns: {
    razao_social: 'e.razao_social',
    nome_fantasia: 'e.nome_fantasia',
    ramo: 'e.ramo',
    criado_em: 'e.criado_em',
  },
  defaultSort: 'razao_social',
  filters: { responsavel_usuario_id: idFilter('e.responsavel_usuario_id') },
  validate: validateEmpresa,
  beforeInactivate: beforeInactivateEmpresa,
});
