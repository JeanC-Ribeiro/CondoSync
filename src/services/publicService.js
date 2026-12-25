import { z } from 'zod';
import { pool } from '../config/database.js';
import { SITUACAO_ENQUETE_SQL, CATEGORIAS_NOTICIA } from '../resources/conteudo.js';
import { badRequest, notFound } from '../utils/errors.js';
import { findAccessibleCondominio } from './accessService.js';

const PUBLIC_CONDOMINIO_SQL = `
  c.id, c.nome, c.slug, c.tipo, c.descricao, c.endereco, c.cidade, c.uf, c.cep,
  case when c.logo_arquivo_id is null then null else '/media/' || c.logo_arquivo_id end as logo_url,
  case when c.capa_arquivo_id is null then null else '/media/' || c.capa_arquivo_id end as capa_url,
  c.portal_slogan, c.portal_sobre, c.portal_email_publico, c.portal_telefone_publico,
  c.portal_mostrar_eventos, c.portal_mostrar_enquetes, c.portal_publicado, c.origem`;

const NEWS_SQL = `
  n.id, n.titulo, n.slug, n.resumo, n.categoria, n.destaque, n.publicado_em,
  case when n.imagem_arquivo_id is null then null else '/media/' || n.imagem_arquivo_id end as imagem_url,
  coalesce(au.nome, 'Administração do condomínio') as autor_nome`;

const NEWS_FROM = `noticias n left join usuarios au on au.condominio_id = n.condominio_id and au.id = n.autor_usuario_id and au.ativo`;
const NEWS_VISIBLE = `n.condominio_id = $1 and n.ativo and n.status = 'publicado' and n.publicado_em <= now()`;

const EVENT_SQL = `
  ev.id, ev.titulo, ev.slug, ev.descricao, ev.inicio, ev.fim, ev.status, z.nome as local_nome,
  case when ev.imagem_arquivo_id is null then null else '/media/' || ev.imagem_arquivo_id end as imagem_url,
  (coalesce(ev.fim, ev.inicio) >= now()) as futuro`;

const EVENT_FROM = `eventos ev join zonas z on z.condominio_id = ev.condominio_id and z.id = ev.zona_id`;
const EVENT_VISIBLE = `ev.condominio_id = $1 and ev.ativo and ev.publico`;

const POLL_SQL = `
  eq.id, eq.pergunta, eq.descricao, eq.inicio, eq.fim, eq.resultados_publicos, eq.publico_elegivel,
  ${SITUACAO_ENQUETE_SQL} as situacao,
  coalesce((select json_agg(json_build_object('id', o.id, 'texto', o.texto,
      'votos', case when eq.resultados_publicos then (select count(*)::int from enquete_votos v where v.opcao_id = o.id and v.ativo) end)
      order by o.ordem) from enquete_opcoes o where o.enquete_id = eq.id and o.ativo), '[]'::json) as opcoes,
  case when eq.resultados_publicos then (select count(*)::int from enquete_votos v where v.enquete_id = eq.id and v.ativo) end as total_votos`;

const POLL_VISIBLE = `eq.condominio_id = $1 and eq.ativo and eq.publica and eq.status = 'publicada' and eq.inicio <= now()`;

const pageSchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(24).default(9),
});

function paging(query) {
  const parsed = pageSchema.safeParse({ page: query.page, pageSize: query.pageSize });
  if (!parsed.success) {
    throw badRequest('Paginação inválida.');
  }
  return parsed.data;
}

function stripInternal(condominio, preview) {
  const { id: _id, origem, portal_publicado: _publicado, ...publicFields } = condominio;
  return { ...publicFields, preview, vitrine: origem === 'seed' };
}

export async function listPublicPortals() {
  const { rows } = await pool.query(
    `select ${PUBLIC_CONDOMINIO_SQL} from condominios c
      where c.ativo and c.portal_publicado and c.origem <> 'demo' order by c.nome`
  );
  return rows.map((row) => stripInternal(row, false));
}

export async function resolvePortal(slug, auth, portalAuth = null) {
  if (typeof slug !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 80) {
    throw notFound('Portal não encontrado.');
  }
  const { rows } = await pool.query(
    `select ${PUBLIC_CONDOMINIO_SQL} from condominios c where c.slug = $1 and c.ativo`,
    [slug]
  );
  const condominio = rows[0];
  if (!condominio) {
    throw notFound('Portal não encontrado.');
  }
  const publiclyVisible = condominio.portal_publicado && condominio.origem !== 'demo';
  if (publiclyVisible) {
    return { condominio, preview: false };
  }
  if (portalAuth?.conta.condominioId === condominio.id) {
    return { condominio, preview: true };
  }
  if (auth && (await findAccessibleCondominio(auth.admin, condominio.id))) {
    return { condominio, preview: true };
  }
  throw notFound('Portal não encontrado.');
}

export async function portalHome(portal) {
  const id = portal.condominio.id;
  const [destaques, recentes, eventos, enquetes, totais] = await Promise.all([
    pool.query(
      `select ${NEWS_SQL} from ${NEWS_FROM} where ${NEWS_VISIBLE} and n.destaque order by n.publicado_em desc limit 3`,
      [id]
    ),
    pool.query(
      `select ${NEWS_SQL} from ${NEWS_FROM} where ${NEWS_VISIBLE} order by n.publicado_em desc limit 6`,
      [id]
    ),
    portal.condominio.portal_mostrar_eventos
      ? pool.query(
          `select ${EVENT_SQL} from ${EVENT_FROM} where ${EVENT_VISIBLE} and ev.status = 'agendado'
             and coalesce(ev.fim, ev.inicio) >= now() order by ev.inicio limit 4`,
          [id]
        )
      : { rows: [] },
    portal.condominio.portal_mostrar_enquetes
      ? pool.query(`select ${POLL_SQL} from enquetes eq where ${POLL_VISIBLE} order by eq.fim desc limit 3`, [
          id,
        ])
      : { rows: [] },
    pool.query(
      `select (select count(*)::int from unidades where condominio_id = $1 and ativo) as unidades,
              (select count(*)::int from zonas where condominio_id = $1 and ativo and tipo_zona_id = 4) as areas_comuns,
              (select count(*)::int from empresas where condominio_id = $1 and ativo) as empresas`,
      [id]
    ),
  ]);
  return {
    condominio: stripInternal(portal.condominio, portal.preview),
    destaques: destaques.rows,
    noticias: recentes.rows,
    eventos: eventos.rows,
    enquetes: enquetes.rows,
    numeros: totais.rows[0],
  };
}

export async function portalNews(portal, query) {
  const { page, pageSize } = paging(query);
  const params = [portal.condominio.id];
  const clauses = [NEWS_VISIBLE];
  if (typeof query.q === 'string' && query.q.trim()) {
    params.push(
      `%${query.q
        .trim()
        .slice(0, 80)
        .replace(/[\\%_]/g, (char) => `\\${char}`)}%`
    );
    clauses.push(
      `(n.titulo ilike $${params.length} or n.resumo ilike $${params.length} or n.conteudo ilike $${params.length})`
    );
  }
  if (query.categoria) {
    if (!CATEGORIAS_NOTICIA.includes(query.categoria)) {
      throw badRequest('Categoria inválida.');
    }
    params.push(query.categoria);
    clauses.push(`n.categoria = $${params.length}`);
  }
  const where = clauses.join(' and ');
  const total = await pool.query(`select count(*)::int as total from ${NEWS_FROM} where ${where}`, params);
  const { rows } = await pool.query(
    `select ${NEWS_SQL} from ${NEWS_FROM} where ${where} order by n.publicado_em desc, n.id desc
      limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, pageSize, (page - 1) * pageSize]
  );
  const categorias = await pool.query(
    `select n.categoria, count(*)::int as total from noticias n where ${NEWS_VISIBLE} group by n.categoria order by n.categoria`,
    [portal.condominio.id]
  );
  return {
    data: rows,
    meta: {
      page,
      pageSize,
      total: total.rows[0].total,
      totalPages: Math.max(1, Math.ceil(total.rows[0].total / pageSize)),
    },
    categorias: categorias.rows,
  };
}

export async function portalNewsItem(portal, slug) {
  const { rows } = await pool.query(
    `select ${NEWS_SQL}, n.conteudo from ${NEWS_FROM} where ${NEWS_VISIBLE} and n.slug = $2`,
    [portal.condominio.id, String(slug).slice(0, 170)]
  );
  if (!rows[0]) {
    throw notFound('Notícia não encontrada.');
  }
  const related = await pool.query(
    `select ${NEWS_SQL} from ${NEWS_FROM} where ${NEWS_VISIBLE} and n.id <> $2 order by (n.categoria = $3) desc, n.publicado_em desc limit 3`,
    [portal.condominio.id, rows[0].id, rows[0].categoria]
  );
  return { ...rows[0], relacionadas: related.rows };
}

export async function portalEvents(portal, query) {
  if (!portal.condominio.portal_mostrar_eventos) {
    return { data: [], meta: { page: 1, pageSize: 0, total: 0, totalPages: 1 } };
  }
  const { page, pageSize } = paging(query);
  const past = query.quando === 'passados';
  const condition = past ? 'coalesce(ev.fim, ev.inicio) < now()' : 'coalesce(ev.fim, ev.inicio) >= now()';
  const where = `${EVENT_VISIBLE} and ${condition}`;
  const total = await pool.query(`select count(*)::int as total from ${EVENT_FROM} where ${where}`, [
    portal.condominio.id,
  ]);
  const { rows } = await pool.query(
    `select ${EVENT_SQL} from ${EVENT_FROM} where ${where} order by ev.inicio ${past ? 'desc' : 'asc'} limit $2 offset $3`,
    [portal.condominio.id, pageSize, (page - 1) * pageSize]
  );
  return {
    data: rows,
    meta: {
      page,
      pageSize,
      total: total.rows[0].total,
      totalPages: Math.max(1, Math.ceil(total.rows[0].total / pageSize)),
    },
  };
}

export async function portalEventItem(portal, slug) {
  if (!portal.condominio.portal_mostrar_eventos) {
    throw notFound('Evento não encontrado.');
  }
  const { rows } = await pool.query(
    `select ${EVENT_SQL} from ${EVENT_FROM} where ${EVENT_VISIBLE} and ev.slug = $2`,
    [portal.condominio.id, String(slug).slice(0, 170)]
  );
  if (!rows[0]) {
    throw notFound('Evento não encontrado.');
  }
  return rows[0];
}

export async function portalPolls(portal, query) {
  if (!portal.condominio.portal_mostrar_enquetes) {
    return { data: [], meta: { page: 1, pageSize: 0, total: 0, totalPages: 1 } };
  }
  const { page, pageSize } = paging(query);
  const total = await pool.query(`select count(*)::int as total from enquetes eq where ${POLL_VISIBLE}`, [
    portal.condominio.id,
  ]);
  const { rows } = await pool.query(
    `select ${POLL_SQL} from enquetes eq where ${POLL_VISIBLE}
      order by (now() between eq.inicio and eq.fim) desc, eq.fim desc limit $2 offset $3`,
    [portal.condominio.id, pageSize, (page - 1) * pageSize]
  );
  return {
    data: rows,
    meta: {
      page,
      pageSize,
      total: total.rows[0].total,
      totalPages: Math.max(1, Math.ceil(total.rows[0].total / pageSize)),
    },
  };
}

export async function portalPollItem(portal, rawId) {
  const pollId = Number(rawId);
  if (!portal.condominio.portal_mostrar_enquetes || !Number.isSafeInteger(pollId) || pollId <= 0) {
    throw notFound('Enquete não encontrada.');
  }
  const { rows } = await pool.query(
    `select ${POLL_SQL} from enquetes eq where ${POLL_VISIBLE} and eq.id = $2`,
    [portal.condominio.id, pollId]
  );
  if (!rows[0]) {
    throw notFound('Enquete não encontrada.');
  }
  return rows[0];
}

export function publicCondominio(portal) {
  return stripInternal(portal.condominio, portal.preview);
}
