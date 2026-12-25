import { z } from 'zod';
import { unprocessable } from '../utils/errors.js';
import { isValidCnpj, isValidCpf } from '../utils/documents.js';
import {
  enumOf,
  id,
  optionalCpfOrCnpj,
  optionalEmail,
  optionalId,
  optionalPhone,
  optionalText,
  requiredText,
} from '../validators/common.js';
import { blockIfReferenced, defineResource, enumFilter, idFilter, reference } from './shared.js';

function validatePrestador(_db, _ctx, values) {
  if (!values.documento) {
    return;
  }
  const valid = values.tipo_pessoa === 'PF' ? isValidCpf(values.documento) : isValidCnpj(values.documento);
  if (!valid) {
    throw unprocessable(
      values.tipo_pessoa === 'PF'
        ? 'Pessoa física requer CPF válido.'
        : 'Pessoa jurídica requer CNPJ válido.',
      [{ campo: 'documento', mensagem: 'Documento incompatível com o tipo de pessoa.' }]
    );
  }
}

export const prestadoresResource = defineResource({
  name: 'prestadores',
  label: 'Prestador de serviços',
  table: 'prestadores',
  alias: 'p',
  selectSql: `
    p.id, p.nome, p.tipo_pessoa, p.documento, p.telefone, p.email, p.especialidade, p.observacoes,
    p.ativo, p.criado_em, p.atualizado_em,
    (select string_agg(s.nome, ', ' order by s.nome)
       from servico_prestadores sp join servicos s on s.id = sp.servico_id
      where sp.prestador_id = p.id and s.ativo) as servicos_resumo,
    (select count(*)::int from chamados c where c.prestador_id = p.id and c.ativo) as atendimentos_total`,
  fromSql: 'prestadores p',
  createSchema: z.strictObject({
    nome: requiredText(150, 3),
    tipo_pessoa: enumOf(['PF', 'PJ']),
    documento: optionalCpfOrCnpj,
    telefone: optionalPhone,
    email: optionalEmail,
    especialidade: requiredText(80, 3),
    observacoes: optionalText(2000),
  }),
  searchColumns: ['p.nome', 'p.documento', 'p.especialidade', 'p.email'],
  sortColumns: { nome: 'p.nome', especialidade: 'p.especialidade', criado_em: 'p.criado_em' },
  defaultSort: 'nome',
  filters: {
    tipo_pessoa: enumFilter('p.tipo_pessoa', ['PF', 'PJ']),
    servico_id: {
      schema: id,
      where: (param) =>
        `exists (select 1 from servico_prestadores sp where sp.prestador_id = p.id and sp.servico_id = ${param})`,
    },
  },
  validate: validatePrestador,
  beforeInactivate: (db, ctx, current) =>
    blockIfReferenced(db, ctx.condominioId, [
      {
        label: 'chamado(s) em andamento',
        sql: `select count(*)::int as total from chamados
               where condominio_id = $1 and prestador_id = $2 and ativo and status_id in (1, 2)`,
        params: [current.id],
      },
    ]),
});

async function replaceServicoPrestadores(db, ctx, servicoId, prestadorIds) {
  if (prestadorIds === undefined) {
    return;
  }
  const unique = [...new Set(prestadorIds)];
  if (unique.length > 0) {
    const { rows } = await db.query(
      'select id from prestadores where condominio_id = $1 and id = any($2::bigint[]) and ativo',
      [ctx.condominioId, unique]
    );
    if (rows.length !== unique.length) {
      throw unprocessable('Um ou mais prestadores são inválidos, inativos ou de outro condomínio.', [
        { campo: 'prestador_ids', mensagem: 'Prestador inválido.' },
      ]);
    }
  }
  await db.query('delete from servico_prestadores where condominio_id = $1 and servico_id = $2', [
    ctx.condominioId,
    servicoId,
  ]);
  for (const prestadorId of unique) {
    await db.query(
      'insert into servico_prestadores (condominio_id, servico_id, prestador_id) values ($1, $2, $3)',
      [ctx.condominioId, servicoId, prestadorId]
    );
  }
}

export const servicosResource = defineResource({
  name: 'servicos',
  label: 'Serviço',
  table: 'servicos',
  alias: 's',
  selectSql: `
    s.id, s.nome, s.descricao, s.categoria, s.responsavel_usuario_id, r.nome as responsavel_nome, r.cargo as responsavel_cargo,
    s.equipe_id, eq.nome as equipe_nome, z.nome as setor_nome, s.ativo, s.criado_em, s.atualizado_em,
    coalesce((select json_agg(json_build_object('id', p.id, 'nome', p.nome) order by p.nome)
       from servico_prestadores sp join prestadores p on p.id = sp.prestador_id
      where sp.servico_id = s.id and p.ativo), '[]'::json) as prestadores,
    (select count(*)::int from chamados c where c.servico_id = s.id and c.ativo) as chamados_total`,
  fromSql: `servicos s
    left join usuarios r on r.condominio_id = s.condominio_id and r.id = s.responsavel_usuario_id
    left join equipes eq on eq.condominio_id = s.condominio_id and eq.id = s.equipe_id
    left join zonas z on z.condominio_id = eq.condominio_id and z.id = eq.zona_id`,
  createSchema: z.strictObject({
    nome: requiredText(100, 3),
    descricao: optionalText(2000),
    categoria: optionalText(40),
    responsavel_usuario_id: optionalId,
    equipe_id: optionalId,
    prestador_ids: z.array(id).max(30).optional(),
  }),
  virtualFields: ['prestador_ids'],
  references: {
    responsavel_usuario_id: reference.funcionario('Responsável'),
    equipe_id: reference.equipe(),
  },
  searchColumns: ['s.nome', 's.descricao', 's.categoria', 'r.nome', 'eq.nome'],
  sortColumns: { nome: 's.nome', categoria: 's.categoria', criado_em: 's.criado_em' },
  defaultSort: 'nome',
  filters: {
    equipe_id: idFilter('s.equipe_id'),
    responsavel_usuario_id: idFilter('s.responsavel_usuario_id'),
    zona_id: idFilter('eq.zona_id'),
  },
  afterSave: (db, ctx, id, virtual) => replaceServicoPrestadores(db, ctx, id, virtual.prestador_ids),
  beforeInactivate: (db, ctx, current) =>
    blockIfReferenced(db, ctx.condominioId, [
      {
        label: 'chamado(s) em aberto',
        sql: `select count(*)::int as total from chamados
               where condominio_id = $1 and servico_id = $2 and ativo and status_id in (1, 2)`,
        params: [current.id],
      },
    ]),
});
