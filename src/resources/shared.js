import { z } from 'zod';
import { conflict, unprocessable } from '../utils/errors.js';
import { dateOnly, id, partialOf } from '../validators/common.js';

export const LOCAL_DATE_SQL = (column) => `(${column} at time zone 'America/Sao_Paulo')::date`;

export function defineResource(def) {
  return {
    defaultOrder: 'asc',
    ...def,
    updateSchema: def.updateSchema ?? partialOf(def.createSchema),
  };
}

export function periodFilters(column) {
  return {
    periodo_de: { schema: dateOnly, where: (p) => `${LOCAL_DATE_SQL(column)} >= ${p}::date` },
    periodo_ate: { schema: dateOnly, where: (p) => `${LOCAL_DATE_SQL(column)} <= ${p}::date` },
  };
}

export function idFilter(column) {
  return { schema: id, where: (p) => `${column} = ${p}` };
}

export function enumFilter(column, values) {
  return { schema: z.enum(values), where: (p) => `${column} = ${p}` };
}

export function booleanFilter(column) {
  return {
    schema: z.enum(['true', 'false']).transform((value) => value === 'true'),
    where: (p) => `${column} = ${p}`,
  };
}

export const reference = {
  usuario: (label = 'Usuário', where) => ({ table: 'usuarios', label, where }),
  funcionario: (label = 'Funcionário') => ({ table: 'usuarios', label, where: 'tipo_usuario_id = 2' }),
  morador: (label = 'Morador') => ({ table: 'usuarios', label, where: 'tipo_usuario_id = 1' }),
  zona: (label = 'Zona', where) => ({ table: 'zonas', label, where }),
  unidade: (label = 'Unidade', where) => ({ table: 'unidades', label, where }),
  empresa: (label = 'Empresa') => ({ table: 'empresas', label }),
  equipe: (label = 'Equipe') => ({ table: 'equipes', label }),
  servico: (label = 'Serviço') => ({ table: 'servicos', label }),
  prestador: (label = 'Prestador') => ({ table: 'prestadores', label }),
  chamado: (label = 'Chamado') => ({ table: 'chamados', label }),
  arquivo: (finalidades, label = 'Imagem') => ({
    table: 'arquivos',
    label,
    activeColumn: false,
    where: `finalidade in (${finalidades.map((item) => `'${item}'`).join(', ')})`,
  }),
};

export function mediaUrl(column) {
  return `case when ${column} is null then null else '/media/' || ${column}::text end`;
}

export async function blockIfReferenced(db, condominioId, checks) {
  const blockers = [];
  for (const check of checks) {
    const { rows } = await db.query(check.sql, [condominioId, ...check.params]);
    if (rows[0].total > 0) {
      blockers.push(`${rows[0].total} ${check.label}`);
    }
  }
  if (blockers.length > 0) {
    throw conflict(`Não é possível inativar: existem vínculos ativos (${blockers.join(', ')}).`, blockers);
  }
}

export function assertCondominioSupports(ctx, allowed, message) {
  if (!allowed.includes(ctx.condominio.tipo)) {
    throw unprocessable(message);
  }
}

export async function uniqueSlug(db, table, condominioId, base, ignoreId = null) {
  const root = base.slice(0, 150) || 'item';
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = attempt === 0 ? root : `${root}-${attempt + 1}`;
    const { rowCount } = await db.query(
      `select 1 from ${table} where condominio_id = $1 and slug = $2 and ($3::bigint is null or id <> $3)`,
      [condominioId, candidate, ignoreId]
    );
    if (rowCount === 0) {
      return candidate;
    }
  }
  return `${root}-${Date.now()}`;
}
