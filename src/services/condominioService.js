import { z } from 'zod';
import { pool, withTransaction } from '../config/database.js';
import { conflict, forbidden, notFound, unprocessable } from '../utils/errors.js';
import { slugify } from '../utils/slug.js';
import { isValidCnpj } from '../utils/documents.js';
import {
  booleanField,
  enumOf,
  optionalCep,
  optionalCpfOrCnpj,
  optionalEmail,
  optionalPhone,
  optionalText,
  partialOf,
  requiredText,
  slugField,
} from '../validators/common.js';
import { findAccessibleCondominio, listAccessibleCondominios } from './accessService.js';
import { recordAudit } from './auditService.js';

export const TIPOS_CONDOMINIO = ['residencial', 'empresarial', 'misto'];

const optionalUuid = z.preprocess((value) => (value === '' ? null : value), z.uuid().nullable()).optional();

const descriptiveFields = {
  nome: requiredText(120, 3),
  descricao: optionalText(5000),
  documento: optionalCpfOrCnpj,
  endereco: optionalText(160),
  cep: optionalCep,
  cidade: optionalText(80),
  uf: z
    .preprocess(
      (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim().toUpperCase() : null),
      z
        .string()
        .regex(/^[A-Z]{2}$/, 'UF inválida.')
        .nullable()
    )
    .optional(),
  telefone: optionalPhone,
  email: optionalEmail,
  portal_publicado: booleanField.optional(),
  portal_slogan: optionalText(160),
  portal_sobre: optionalText(10000),
  portal_email_publico: optionalEmail,
  portal_telefone_publico: optionalPhone,
  portal_mostrar_eventos: booleanField.optional(),
  portal_mostrar_enquetes: booleanField.optional(),
};

const createSchema = z.strictObject({
  ...descriptiveFields,
  slug: slugField.optional(),
  tipo: enumOf(TIPOS_CONDOMINIO),
});

const platformUpdateSchema = partialOf(
  z.strictObject({
    ...descriptiveFields,
    slug: slugField,
    tipo: enumOf(TIPOS_CONDOMINIO),
    logo_arquivo_id: optionalUuid,
    capa_arquivo_id: optionalUuid,
  })
);

const managerUpdateSchema = partialOf(
  z.strictObject({ ...descriptiveFields, logo_arquivo_id: optionalUuid, capa_arquivo_id: optionalUuid })
);

const DETAIL_SQL = `
  select c.id, c.nome, c.slug, c.tipo, c.descricao, c.documento, c.endereco, c.cep, c.cidade, c.uf, c.telefone, c.email,
         c.logo_arquivo_id, case when c.logo_arquivo_id is null then null else '/media/' || c.logo_arquivo_id end as logo_url,
         c.capa_arquivo_id, case when c.capa_arquivo_id is null then null else '/media/' || c.capa_arquivo_id end as capa_url,
         c.portal_publicado, c.portal_slogan, c.portal_sobre, c.portal_email_publico, c.portal_telefone_publico,
         c.portal_mostrar_eventos, c.portal_mostrar_enquetes, c.origem, c.ativo, c.criado_em, c.atualizado_em,
         (select count(*)::int from unidades u where u.condominio_id = c.id and u.ativo) as unidades_total,
         (select count(*)::int from admin_condominios ac where ac.condominio_id = c.id) as administradores_total
    from condominios c where c.id = $1`;

async function loadDetail(db, id) {
  const { rows } = await db.query(DETAIL_SQL, [id]);
  return rows[0] ?? null;
}

export async function listCondominios(admin, { includeInactive }) {
  const accessible = await listAccessibleCondominios(admin, { includeInactive });
  const details = await Promise.all(accessible.map((item) => loadDetail(pool, item.id)));
  return details.filter(Boolean);
}

export async function getCondominio(admin, id) {
  const accessible = await findAccessibleCondominio(admin, id);
  if (!accessible) {
    throw admin.papel === 'plataforma'
      ? notFound('Condomínio não encontrado.')
      : forbidden('Você não possui acesso a este condomínio.');
  }
  return loadDetail(pool, id);
}

async function assertSlugAvailable(db, slug, ignoreId = null) {
  const { rowCount } = await db.query(
    'select 1 from condominios where slug = $1 and ($2::bigint is null or id <> $2)',
    [slug, ignoreId]
  );
  if (rowCount > 0) {
    throw conflict('Já existe um condomínio com este endereço (slug).', [
      { campo: 'slug', mensagem: 'Slug em uso.' },
    ]);
  }
}

function assertCnpj(values) {
  if (values.documento && !isValidCnpj(values.documento)) {
    throw unprocessable('O documento do condomínio deve ser um CNPJ válido.', [
      { campo: 'documento', mensagem: 'CNPJ inválido.' },
    ]);
  }
}

async function assertImagesBelong(db, condominioId, values) {
  for (const [column, finalidade] of [
    ['logo_arquivo_id', 'logo'],
    ['capa_arquivo_id', 'capa'],
  ]) {
    if (!values[column]) {
      continue;
    }
    const { rowCount } = await db.query(
      'select 1 from arquivos where condominio_id = $1 and id = $2 and finalidade = $3',
      [condominioId, values[column], finalidade]
    );
    if (rowCount === 0) {
      throw unprocessable('Imagem inválida para este condomínio.', [
        { campo: column, mensagem: 'Imagem inválida.' },
      ]);
    }
  }
}

async function assertTipoChangeAllowed(db, condominioId, tipo) {
  const blocked = { residencial: ['comercial'], empresarial: ['residencial'], misto: [] }[tipo];
  if (blocked.length === 0) {
    return;
  }
  const { rows } = await db.query(
    'select count(*)::int as total from unidades where condominio_id = $1 and ativo and tipo = any($2::text[])',
    [condominioId, blocked]
  );
  if (rows[0].total > 0) {
    throw conflict(
      `Não é possível alterar o tipo: existem ${rows[0].total} unidade(s) incompatíveis ativas.`
    );
  }
}

export async function createCondominio(ctx, input) {
  const values = createSchema.parse(input);
  assertCnpj(values);
  return withTransaction(async (client) => {
    const slug = values.slug ?? slugify(values.nome);
    await assertSlugAvailable(client, slug);
    const columns = Object.keys({ ...values, slug });
    const data = { ...values, slug };
    const { rows } = await client.query(
      `insert into condominios (${columns.join(', ')}) values (${columns.map((_, index) => `$${index + 1}`).join(', ')}) returning id`,
      columns.map((column) => data[column])
    );
    await recordAudit(
      client,
      { condominioId: rows[0].id, admin: ctx.admin },
      { entidade: 'condominios', registroId: rows[0].id, acao: 'criar' }
    );
    return loadDetail(client, rows[0].id);
  });
}

export async function updateCondominio(ctx, id, input) {
  const accessible = await findAccessibleCondominio(ctx.admin, id);
  if (!accessible) {
    throw ctx.admin.papel === 'plataforma'
      ? notFound('Condomínio não encontrado.')
      : forbidden('Você não possui acesso a este condomínio.');
  }
  const schema = ctx.admin.papel === 'plataforma' ? platformUpdateSchema : managerUpdateSchema;
  const values = schema.parse(input);
  assertCnpj(values);
  return withTransaction(async (client) => {
    const { rows } = await client.query('select * from condominios where id = $1 for update', [id]);
    if (!rows[0].ativo) {
      throw conflict('Condomínio inativo. Reative antes de editar.');
    }
    if (values.slug && values.slug !== rows[0].slug) {
      await assertSlugAvailable(client, values.slug, id);
    }
    if (values.tipo && values.tipo !== rows[0].tipo) {
      await assertTipoChangeAllowed(client, id, values.tipo);
    }
    await assertImagesBelong(client, id, values);
    const columns = Object.keys(values);
    await client.query(
      `update condominios set ${columns.map((column, index) => `${column} = $${index + 2}`).join(', ')} where id = $1`,
      [id, ...columns.map((column) => values[column])]
    );
    await recordAudit(
      client,
      { condominioId: id, admin: ctx.admin },
      {
        entidade: 'condominios',
        registroId: id,
        acao: 'atualizar',
        detalhes: { campos: columns },
      }
    );
    return loadDetail(client, id);
  });
}

export async function setCondominioActive(ctx, id, active) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `select id, ativo from condominios where id = $1 and origem <> 'demo' for update`,
      [id]
    );
    if (!rows[0]) {
      throw notFound('Condomínio não encontrado.');
    }
    if (rows[0].ativo !== active) {
      await client.query('update condominios set ativo = $2 where id = $1', [id, active]);
      await recordAudit(
        client,
        { condominioId: id, admin: ctx.admin },
        {
          entidade: 'condominios',
          registroId: id,
          acao: active ? 'reativar' : 'inativar',
        }
      );
    }
    return loadDetail(client, id);
  });
}
