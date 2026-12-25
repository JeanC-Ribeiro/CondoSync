import { z } from 'zod';
import { unprocessable } from '../utils/errors.js';
import { enumOf, id, optionalId, optionalText, requiredText } from '../validators/common.js';
import { blockIfReferenced, defineResource, enumFilter, idFilter, reference } from './shared.js';

export const TIPOS_ZONA = { residencial: 1, comercial: 2, administrativo: 3, area_comum: 4, servico: 5 };
export const STATUS_OCUPACAO = ['ocupada', 'disponivel', 'manutencao'];

export const zonasResource = defineResource({
  name: 'zonas',
  label: 'Zona',
  table: 'zonas',
  alias: 'z',
  selectSql: `
    z.id, z.tipo_zona_id, tz.codigo as tipo_codigo, tz.nome as tipo_nome, z.nome, z.descricao,
    z.responsavel_usuario_id, r.nome as responsavel_nome, z.ativo, z.criado_em, z.atualizado_em,
    (select count(*)::int from unidades un where un.zona_id = z.id and un.ativo) as unidades_total,
    (select count(*)::int from equipes e where e.zona_id = z.id and e.ativo) as equipes_total`,
  fromSql: `zonas z
    join tipos_zona tz on tz.id = z.tipo_zona_id
    left join usuarios r on r.condominio_id = z.condominio_id and r.id = z.responsavel_usuario_id`,
  createSchema: z.strictObject({
    tipo_zona_id: z.coerce
      .number()
      .int()
      .refine((value) => Object.values(TIPOS_ZONA).includes(value), 'Tipo de zona inválido.'),
    nome: requiredText(100, 2),
    descricao: optionalText(2000),
    responsavel_usuario_id: optionalId,
  }),
  references: { responsavel_usuario_id: reference.usuario('Responsável') },
  searchColumns: ['z.nome', 'z.descricao', 'r.nome', 'tz.nome'],
  sortColumns: { nome: 'z.nome', tipo: 'tz.nome', criado_em: 'z.criado_em' },
  defaultSort: 'nome',
  filters: {
    tipo_zona_id: idFilter('z.tipo_zona_id'),
    tipo: { schema: enumOf(Object.keys(TIPOS_ZONA)), where: (p) => `tz.codigo = ${p}` },
    responsavel_usuario_id: idFilter('z.responsavel_usuario_id'),
  },
  beforeInactivate: (db, ctx, current) =>
    blockIfReferenced(db, ctx.condominioId, [
      {
        label: 'unidade(s)',
        sql: 'select count(*)::int as total from unidades where condominio_id = $1 and zona_id = $2 and ativo',
        params: [current.id],
      },
      {
        label: 'equipe(s)',
        sql: 'select count(*)::int as total from equipes where condominio_id = $1 and zona_id = $2 and ativo',
        params: [current.id],
      },
      {
        label: 'funcionário(s) lotados no setor',
        sql: 'select count(*)::int as total from usuarios where condominio_id = $1 and setor_zona_id = $2 and ativo',
        params: [current.id],
      },
      {
        label: 'evento(s) futuros',
        sql: 'select count(*)::int as total from eventos where condominio_id = $1 and zona_id = $2 and ativo and inicio > now()',
        params: [current.id],
      },
    ]),
});

const UNIDADE_TIPOS_POR_CONDOMINIO = {
  residencial: ['residencial'],
  empresarial: ['comercial'],
  misto: ['residencial', 'comercial'],
};

const ZONA_POR_UNIDADE = { residencial: TIPOS_ZONA.residencial, comercial: TIPOS_ZONA.comercial };

async function validateUnidade(db, ctx, values) {
  if (!UNIDADE_TIPOS_POR_CONDOMINIO[ctx.condominio.tipo].includes(values.tipo)) {
    throw unprocessable(`Condomínios do tipo ${ctx.condominio.tipo} não admitem unidades ${values.tipo}s.`);
  }
  const { rows } = await db.query('select tipo_zona_id from zonas where condominio_id = $1 and id = $2', [
    ctx.condominioId,
    values.zona_id,
  ]);
  if (rows[0] && rows[0].tipo_zona_id !== ZONA_POR_UNIDADE[values.tipo]) {
    throw unprocessable(
      values.tipo === 'residencial'
        ? 'Unidades residenciais devem pertencer a uma zona residencial.'
        : 'Salas comerciais devem pertencer a uma zona comercial (conjunto/andar).',
      [{ campo: 'zona_id', mensagem: 'Tipo de zona incompatível.' }]
    );
  }
}

async function beforeInactivateUnidade(db, ctx, current) {
  await blockIfReferenced(db, ctx.condominioId, [
    {
      label: 'chamado(s) em aberto',
      sql: `select count(*)::int as total from chamados
             where condominio_id = $1 and unidade_id = $2 and ativo and status_id in (1, 2)`,
      params: [current.id],
    },
  ]);
  for (const table of ['unidade_usuarios', 'empresa_unidades']) {
    await db.query(
      `update ${table} set ativo = false where condominio_id = $1 and unidade_id = $2 and ativo`,
      [ctx.condominioId, current.id]
    );
  }
}

const unidadeFields = {
  zona_id: id,
  identificador: requiredText(40),
  bloco: optionalText(30),
  numero: optionalText(15),
  andar: z
    .preprocess((value) => (value === '' ? null : value), z.coerce.number().int().min(-5).max(200).nullable())
    .optional(),
  area_m2: z
    .preprocess((value) => (value === '' ? null : value), z.coerce.number().positive().max(999999).nullable())
    .optional(),
  status_ocupacao: enumOf(STATUS_OCUPACAO).optional(),
  observacoes: optionalText(2000),
};

function buildUnidadeResource({ name, label, tipo }) {
  const fields = tipo ? unidadeFields : { ...unidadeFields, tipo: enumOf(['residencial', 'comercial']) };
  return defineResource({
    name,
    label,
    table: 'unidades',
    alias: 'un',
    auditEntity: 'unidades',
    selectSql: `
      un.id, un.zona_id, z.nome as zona_nome, un.tipo, un.identificador, un.bloco, un.numero, un.andar, un.area_m2,
      un.status_ocupacao, un.observacoes, un.ativo, un.criado_em, un.atualizado_em,
      (select count(*)::int from unidade_usuarios uu where uu.unidade_id = un.id and uu.ativo) as usuarios_total,
      (select string_agg(u.nome, ', ' order by uu.principal desc, u.nome)
         from unidade_usuarios uu join usuarios u on u.id = uu.usuario_id
        where uu.unidade_id = un.id and uu.ativo and u.ativo) as usuarios_resumo,
      (select coalesce(e.nome_fantasia, e.razao_social)
         from empresa_unidades eu join empresas e on e.id = eu.empresa_id
        where eu.unidade_id = un.id and eu.ativo and e.ativo limit 1) as empresa_nome`,
    fromSql: `unidades un join zonas z on z.condominio_id = un.condominio_id and z.id = un.zona_id`,
    scopes: tipo ? [(params) => `un.tipo = ${params.add(tipo)}`] : [],
    createSchema: z.strictObject(fields),
    fixedValues: tipo ? { tipo } : undefined,
    references: { zona_id: reference.zona() },
    searchColumns: ['un.identificador', 'un.bloco', 'un.numero', 'z.nome'],
    sortColumns: {
      identificador: 'un.identificador collate ordenacao_natural',
      zona: 'z.nome',
      bloco: 'un.bloco',
      andar: 'un.andar',
      status: 'un.status_ocupacao',
      criado_em: 'un.criado_em',
    },
    defaultSort: 'identificador',
    filters: {
      zona_id: idFilter('un.zona_id'),
      status_ocupacao: enumFilter('un.status_ocupacao', STATUS_OCUPACAO),
      tipo: enumFilter('un.tipo', ['residencial', 'comercial']),
      usuario_id: {
        schema: id,
        where: (p) =>
          `exists (select 1 from unidade_usuarios uu where uu.unidade_id = un.id and uu.usuario_id = ${p} and uu.ativo)`,
      },
    },
    validate: validateUnidade,
    beforeInactivate: beforeInactivateUnidade,
  });
}

export const unidadesResource = buildUnidadeResource({ name: 'unidades', label: 'Unidade' });
export const residenciasResource = buildUnidadeResource({
  name: 'residencias',
  label: 'Residência',
  tipo: 'residencial',
});
export const salasResource = buildUnidadeResource({
  name: 'salas',
  label: 'Sala comercial',
  tipo: 'comercial',
});
