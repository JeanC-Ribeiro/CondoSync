import { z } from 'zod';
import { id, optionalId, optionalText, requiredText } from '../validators/common.js';
import { blockIfReferenced, defineResource, idFilter, reference } from './shared.js';

export const equipesResource = defineResource({
  name: 'equipes',
  label: 'Equipe',
  table: 'equipes',
  alias: 'eq',
  selectSql: `
    eq.id, eq.zona_id, z.nome as zona_nome, eq.nome, eq.descricao, eq.responsavel_usuario_id,
    r.nome as responsavel_nome, eq.ativo, eq.criado_em, eq.atualizado_em,
    (select count(*)::int from equipe_usuarios eu where eu.equipe_id = eq.id and eu.ativo) as membros_total,
    (select string_agg(u.nome, ', ' order by u.nome)
       from equipe_usuarios eu join usuarios u on u.id = eu.usuario_id
      where eu.equipe_id = eq.id and eu.ativo and u.ativo) as membros_resumo`,
  fromSql: `equipes eq
    join zonas z on z.condominio_id = eq.condominio_id and z.id = eq.zona_id
    left join usuarios r on r.condominio_id = eq.condominio_id and r.id = eq.responsavel_usuario_id`,
  createSchema: z.strictObject({
    zona_id: id,
    nome: requiredText(80, 2),
    descricao: optionalText(2000),
    responsavel_usuario_id: optionalId,
  }),
  references: {
    zona_id: reference.zona('Setor'),
    responsavel_usuario_id: reference.funcionario('Responsável'),
  },
  searchColumns: ['eq.nome', 'eq.descricao', 'z.nome', 'r.nome'],
  sortColumns: { nome: 'eq.nome', setor: 'z.nome', criado_em: 'eq.criado_em' },
  defaultSort: 'nome',
  filters: {
    zona_id: idFilter('eq.zona_id'),
    usuario_id: {
      schema: id,
      where: (p) =>
        `exists (select 1 from equipe_usuarios eu where eu.equipe_id = eq.id and eu.usuario_id = ${p} and eu.ativo)`,
    },
  },
  beforeInactivate: async (db, ctx, current) => {
    await blockIfReferenced(db, ctx.condominioId, [
      {
        label: 'serviço(s) atribuídos',
        sql: 'select count(*)::int as total from servicos where condominio_id = $1 and equipe_id = $2 and ativo',
        params: [current.id],
      },
    ]);
    await db.query(
      'update equipe_usuarios set ativo = false where condominio_id = $1 and equipe_id = $2 and ativo',
      [ctx.condominioId, current.id]
    );
  },
});
