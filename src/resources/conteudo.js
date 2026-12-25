import { z } from 'zod';
import { conflict, unprocessable } from '../utils/errors.js';
import { slugify } from '../utils/slug.js';
import {
  booleanField,
  dateTime,
  enumOf,
  id,
  optionalDateTime,
  optionalId,
  optionalText,
  requiredText,
  slugField,
} from '../validators/common.js';
import {
  booleanFilter,
  defineResource,
  enumFilter,
  idFilter,
  mediaUrl,
  periodFilters,
  reference,
  uniqueSlug,
} from './shared.js';

export const CATEGORIAS_NOTICIA = [
  'comunicado',
  'manutencao',
  'seguranca',
  'eventos',
  'financeiro',
  'comunidade',
  'sustentabilidade',
  'negocios',
];

const optionalUuid = z.preprocess((value) => (value === '' ? null : value), z.uuid().nullable()).optional();

async function withSlug(db, ctx, table, values, current) {
  const result = { ...values };
  if (result.slug) {
    result.slug = await uniqueSlug(db, table, ctx.condominioId, slugify(result.slug), current?.id ?? null);
  } else if (!current) {
    result.slug = await uniqueSlug(db, table, ctx.condominioId, slugify(result.titulo));
  } else {
    delete result.slug;
  }
  return result;
}

function withPublicationDate(values, current) {
  const result = { ...values };
  const status = result.status ?? current?.status;
  const publishedAt = 'publicado_em' in result ? result.publicado_em : current?.publicado_em;
  if (status === 'publicado' && !publishedAt) {
    result.publicado_em = new Date();
  }
  if (result.publicado_em === undefined) {
    delete result.publicado_em;
  }
  return result;
}

export const noticiasResource = defineResource({
  name: 'noticias',
  label: 'Notícia',
  table: 'noticias',
  alias: 'n',
  selectSql: `
    n.id, n.titulo, n.slug, n.resumo, n.conteudo, n.categoria, n.imagem_arquivo_id, ${mediaUrl('n.imagem_arquivo_id')} as imagem_url,
    n.autor_admin_id, adm.nome as autor_admin_nome, n.autor_usuario_id, au.nome as autor_usuario_nome,
    n.status, n.destaque, n.publicado_em, n.ativo, n.criado_em, n.atualizado_em`,
  fromSql: `noticias n
    left join administradores adm on adm.id = n.autor_admin_id
    left join usuarios au on au.condominio_id = n.condominio_id and au.id = n.autor_usuario_id`,
  createSchema: z.strictObject({
    titulo: requiredText(150, 5),
    slug: slugField.optional(),
    resumo: optionalText(300),
    conteudo: requiredText(20000, 20),
    categoria: enumOf(CATEGORIAS_NOTICIA),
    imagem_arquivo_id: optionalUuid,
    autor_usuario_id: optionalId,
    status: enumOf(['rascunho', 'publicado']),
    destaque: booleanField.optional(),
    publicado_em: optionalDateTime,
  }),
  references: {
    imagem_arquivo_id: reference.arquivo(['noticia', 'capa'], 'Imagem'),
    autor_usuario_id: reference.usuario('Autor'),
  },
  prepareCreate: async (db, ctx, values) =>
    withPublicationDate(
      await withSlug(db, ctx, 'noticias', { ...values, autor_admin_id: ctx.admin.id }, null),
      null
    ),
  prepareUpdate: async (db, ctx, values, current) =>
    withPublicationDate(await withSlug(db, ctx, 'noticias', values, current), current),
  searchColumns: ['n.titulo', 'n.resumo', 'n.conteudo', 'n.categoria'],
  sortColumns: {
    publicado_em: 'n.publicado_em',
    titulo: 'n.titulo',
    criado_em: 'n.criado_em',
    status: 'n.status',
  },
  defaultSort: 'criado_em',
  defaultOrder: 'desc',
  filters: {
    ...periodFilters('coalesce(n.publicado_em, n.criado_em)'),
    status: enumFilter('n.status', ['rascunho', 'publicado']),
    categoria: enumFilter('n.categoria', CATEGORIAS_NOTICIA),
    destaque: booleanFilter('n.destaque'),
  },
});

export const eventosResource = defineResource({
  name: 'eventos',
  label: 'Evento',
  table: 'eventos',
  alias: 'ev',
  selectSql: `
    ev.id, ev.titulo, ev.slug, ev.descricao, ev.zona_id, z.nome as zona_nome, ev.inicio, ev.fim,
    ev.imagem_arquivo_id, ${mediaUrl('ev.imagem_arquivo_id')} as imagem_url, ev.autor_admin_id, adm.nome as autor_admin_nome,
    ev.autor_usuario_id, au.nome as autor_usuario_nome, ev.status, ev.publico,
    (coalesce(ev.fim, ev.inicio) >= now()) as futuro, ev.ativo, ev.criado_em, ev.atualizado_em`,
  fromSql: `eventos ev
    join zonas z on z.condominio_id = ev.condominio_id and z.id = ev.zona_id
    left join administradores adm on adm.id = ev.autor_admin_id
    left join usuarios au on au.condominio_id = ev.condominio_id and au.id = ev.autor_usuario_id`,
  createSchema: z.strictObject({
    titulo: requiredText(150, 5),
    slug: slugField.optional(),
    descricao: requiredText(10000, 10),
    zona_id: id,
    inicio: dateTime,
    fim: optionalDateTime,
    imagem_arquivo_id: optionalUuid,
    autor_usuario_id: optionalId,
    status: enumOf(['agendado', 'cancelado']).optional(),
    publico: booleanField.optional(),
  }),
  references: {
    zona_id: reference.zona('Local'),
    imagem_arquivo_id: reference.arquivo(['evento', 'capa'], 'Imagem'),
    autor_usuario_id: reference.usuario('Autor'),
  },
  prepareCreate: (db, ctx, values) =>
    withSlug(db, ctx, 'eventos', { ...values, autor_admin_id: ctx.admin.id }, null),
  prepareUpdate: (db, ctx, values, current) => withSlug(db, ctx, 'eventos', values, current),
  validate: (_db, _ctx, values) => {
    if (values.fim && new Date(values.fim) <= new Date(values.inicio)) {
      throw unprocessable('O término do evento deve ser posterior ao início.', [
        { campo: 'fim', mensagem: 'Término inválido.' },
      ]);
    }
  },
  searchColumns: ['ev.titulo', 'ev.descricao', 'z.nome'],
  sortColumns: { inicio: 'ev.inicio', titulo: 'ev.titulo', criado_em: 'ev.criado_em' },
  defaultSort: 'inicio',
  filters: {
    ...periodFilters('ev.inicio'),
    zona_id: idFilter('ev.zona_id'),
    status: enumFilter('ev.status', ['agendado', 'cancelado']),
    quando: {
      schema: z.enum(['futuros', 'passados']),
      where: (p) =>
        `(case when ${p} = 'futuros' then coalesce(ev.fim, ev.inicio) >= now() else coalesce(ev.fim, ev.inicio) < now() end)`,
    },
  },
});

export const SITUACAO_ENQUETE_SQL = `case
    when eq.status = 'rascunho' then 'rascunho'
    when now() < eq.inicio then 'agendada'
    when now() > eq.fim then 'encerrada'
    else 'aberta' end`;

const opcoesSchema = z
  .array(requiredText(120))
  .min(2, 'Informe ao menos duas opções.')
  .max(10, 'Máximo de 10 opções.')
  .refine(
    (options) => new Set(options.map((option) => option.toLowerCase())).size === options.length,
    'Opções duplicadas.'
  );

async function replaceOpcoes(db, ctx, enqueteId, opcoes, current) {
  if (opcoes === undefined) {
    return;
  }
  if (current) {
    const { rows } = await db.query(
      'select count(*)::int as total from enquete_votos where condominio_id = $1 and enquete_id = $2 and ativo',
      [ctx.condominioId, enqueteId]
    );
    if (rows[0].total > 0) {
      throw conflict('As opções não podem ser alteradas depois que a enquete recebeu votos.');
    }
    await db.query(
      'update enquete_opcoes set ativo = false where condominio_id = $1 and enquete_id = $2 and ativo',
      [ctx.condominioId, enqueteId]
    );
  }
  for (const [index, texto] of opcoes.entries()) {
    await db.query(
      'insert into enquete_opcoes (condominio_id, enquete_id, texto, ordem) values ($1, $2, $3, $4)',
      [ctx.condominioId, enqueteId, texto, index + 1]
    );
  }
}

export const enquetesResource = defineResource({
  name: 'enquetes',
  label: 'Enquete',
  table: 'enquetes',
  alias: 'eq',
  selectSql: `
    eq.id, eq.pergunta, eq.descricao, eq.zona_id, z.nome as zona_nome, eq.inicio, eq.fim, eq.status, eq.publica,
    eq.resultados_publicos, eq.publico_elegivel, eq.autor_admin_id, adm.nome as autor_admin_nome, eq.autor_usuario_id, au.nome as autor_usuario_nome,
    ${SITUACAO_ENQUETE_SQL} as situacao, eq.ativo, eq.criado_em, eq.atualizado_em,
    (select count(*)::int from enquete_votos v where v.enquete_id = eq.id and v.ativo) as total_votos,
    (select count(*)::int from enquete_votos v where v.enquete_id = eq.id and v.ativo and v.origem = 'portal') as votos_portal,
    coalesce((select json_agg(json_build_object(
        'id', o.id, 'texto', o.texto, 'ordem', o.ordem,
        'votos', (select count(*)::int from enquete_votos v where v.opcao_id = o.id and v.ativo)) order by o.ordem)
       from enquete_opcoes o where o.enquete_id = eq.id and o.ativo), '[]'::json) as opcoes`,
  fromSql: `enquetes eq
    left join zonas z on z.condominio_id = eq.condominio_id and z.id = eq.zona_id
    left join administradores adm on adm.id = eq.autor_admin_id
    left join usuarios au on au.condominio_id = eq.condominio_id and au.id = eq.autor_usuario_id`,
  createSchema: z.strictObject({
    pergunta: requiredText(200, 5),
    descricao: optionalText(3000),
    zona_id: optionalId,
    inicio: dateTime,
    fim: dateTime,
    status: enumOf(['rascunho', 'publicada']),
    publica: booleanField.optional(),
    resultados_publicos: booleanField.optional(),
    publico_elegivel: enumOf(['todos', 'moradores', 'colaboradores']).optional(),
    autor_usuario_id: optionalId,
    opcoes: opcoesSchema,
  }),
  virtualFields: ['opcoes'],
  references: { zona_id: reference.zona('Setor'), autor_usuario_id: reference.usuario('Autor') },
  prepareCreate: (_db, ctx, values) => ({ ...values, autor_admin_id: ctx.admin.id }),
  validate: async (db, ctx, values, current) => {
    if (current && current.publico_elegivel !== values.publico_elegivel) {
      const { rows } = await db.query(
        'select count(*)::int as total from enquete_votos where condominio_id = $1 and enquete_id = $2 and ativo',
        [ctx.condominioId, current.id]
      );
      if (rows[0].total > 0) {
        throw conflict('O público elegível não pode ser alterado depois que a enquete recebeu votos.');
      }
    }
    if (new Date(values.fim) <= new Date(values.inicio)) {
      throw unprocessable('O encerramento deve ser posterior ao início.', [
        { campo: 'fim', mensagem: 'Período inválido.' },
      ]);
    }
    const incompativel =
      (ctx.condominio.tipo === 'residencial' && values.publico_elegivel === 'colaboradores') ||
      (ctx.condominio.tipo === 'empresarial' && values.publico_elegivel === 'moradores');
    if (incompativel) {
      throw unprocessable('Público elegível incompatível com o tipo do condomínio.', [
        { campo: 'publico_elegivel', mensagem: 'Público incompatível.' },
      ]);
    }
  },
  afterSave: (db, ctx, enqueteId, virtual, current) =>
    replaceOpcoes(db, ctx, enqueteId, virtual.opcoes, current),
  searchColumns: ['eq.pergunta', 'eq.descricao', 'z.nome'],
  sortColumns: { inicio: 'eq.inicio', fim: 'eq.fim', pergunta: 'eq.pergunta', criado_em: 'eq.criado_em' },
  defaultSort: 'inicio',
  defaultOrder: 'desc',
  filters: {
    ...periodFilters('eq.inicio'),
    situacao: {
      schema: z.enum(['rascunho', 'agendada', 'aberta', 'encerrada']),
      where: (p) => `(${SITUACAO_ENQUETE_SQL}) = ${p}`,
    },
    status: enumFilter('eq.status', ['rascunho', 'publicada']),
    zona_id: idFilter('eq.zona_id'),
  },
});
