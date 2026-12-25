import { z } from 'zod';
import { unprocessable } from '../utils/errors.js';
import {
  dateTime,
  enumOf,
  id,
  optionalDateTime,
  optionalId,
  optionalText,
  requiredText,
} from '../validators/common.js';
import { defineResource, enumFilter, idFilter, periodFilters, reference } from './shared.js';

export const TIPOS_VISITA = ['pessoal', 'empresarial', 'prestador', 'entrega'];
const MAX_FUTURE_ENTRY_MS = 12 * 60 * 60 * 1000;
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

export function assertVisitTimes(entrada, saida) {
  const now = Date.now();
  if (entrada && entrada.getTime() > now + MAX_FUTURE_ENTRY_MS) {
    throw unprocessable('A entrada não pode ser registrada com mais de 12 horas de antecedência.', [
      { campo: 'entrada_em', mensagem: 'Horário muito distante.' },
    ]);
  }
  if (saida) {
    if (saida.getTime() < entrada.getTime()) {
      throw unprocessable('O horário de saída não pode ser anterior ao horário de entrada.', [
        { campo: 'saida_em', mensagem: 'Saída anterior à entrada.' },
      ]);
    }
    if (saida.getTime() > now + CLOCK_TOLERANCE_MS) {
      throw unprocessable('O horário de saída não pode estar no futuro.', [
        { campo: 'saida_em', mensagem: 'Saída futura.' },
      ]);
    }
  }
}

async function validateVisita(db, ctx, values) {
  assertVisitTimes(new Date(values.entrada_em), values.saida_em ? new Date(values.saida_em) : null);
  if (values.empresa_id) {
    const { rowCount } = await db.query(
      `select 1 from empresa_unidades where condominio_id = $1 and empresa_id = $2 and unidade_id = $3 and ativo`,
      [ctx.condominioId, values.empresa_id, values.unidade_id]
    );
    if (rowCount === 0) {
      throw unprocessable('A empresa informada não ocupa a unidade visitada.', [
        { campo: 'empresa_id', mensagem: 'Empresa não vinculada à unidade.' },
      ]);
    }
  }
}

export const visitasResource = defineResource({
  name: 'visitas',
  label: 'Visita',
  table: 'visitas',
  alias: 'v',
  selectSql: `
    v.id, v.unidade_id, un.identificador as unidade_identificador, un.tipo as unidade_tipo, z.nome as zona_nome,
    v.empresa_id, coalesce(e.nome_fantasia, e.razao_social) as empresa_nome, v.visitante_nome,
    v.visitante_documento, v.tipo, v.motivo, v.entrada_em, v.saida_em, (v.saida_em is null) as presente,
    v.registrado_por_admin_id, v.ativo, v.criado_em, v.atualizado_em,
    (select string_agg(u.nome, ', ' order by uu.principal desc, u.nome)
       from unidade_usuarios uu join usuarios u on u.id = uu.usuario_id
      where uu.unidade_id = v.unidade_id and uu.ativo and u.ativo) as moradores_resumo`,
  fromSql: `visitas v
    join unidades un on un.condominio_id = v.condominio_id and un.id = v.unidade_id
    join zonas z on z.condominio_id = un.condominio_id and z.id = un.zona_id
    left join empresas e on e.condominio_id = v.condominio_id and e.id = v.empresa_id`,
  createSchema: z.strictObject({
    unidade_id: id,
    empresa_id: optionalId,
    visitante_nome: requiredText(120, 3),
    visitante_documento: requiredText(20, 5).refine(
      (value) => /^[A-Za-z0-9.\-/ ]+$/.test(value),
      'Documento inválido.'
    ),
    tipo: enumOf(TIPOS_VISITA).optional(),
    motivo: optionalText(160),
    entrada_em: dateTime,
    saida_em: optionalDateTime,
  }),
  references: { unidade_id: reference.unidade(), empresa_id: reference.empresa() },
  prepareCreate: (_db, ctx, values) => ({ ...values, registrado_por_admin_id: ctx.admin.id }),
  searchColumns: ['v.visitante_nome', 'v.visitante_documento', 'un.identificador', 'v.motivo'],
  sortColumns: {
    entrada_em: 'v.entrada_em',
    saida_em: 'v.saida_em',
    visitante_nome: 'v.visitante_nome',
    unidade: 'un.identificador',
  },
  defaultSort: 'entrada_em',
  defaultOrder: 'desc',
  filters: {
    ...periodFilters('v.entrada_em'),
    unidade_id: idFilter('v.unidade_id'),
    empresa_id: idFilter('v.empresa_id'),
    tipo: enumFilter('v.tipo', TIPOS_VISITA),
    usuario_id: {
      schema: id,
      where: (p) =>
        `exists (select 1 from unidade_usuarios uu where uu.unidade_id = v.unidade_id and uu.usuario_id = ${p} and uu.ativo)`,
    },
    presentes: {
      schema: z.enum(['true', 'false']).transform((value) => value === 'true'),
      where: (p) => `((v.saida_em is null) = ${p})`,
    },
  },
  validate: validateVisita,
});
