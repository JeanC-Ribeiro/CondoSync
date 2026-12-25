import { z } from 'zod';
import { pool, withTransaction } from '../config/database.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';
import { enumOf, id, partialOf, requiredText } from '../validators/common.js';
import { hashPassword, isStrongPassword, PASSWORD_RULES } from './passwordService.js';
import { destroyAdminSessions } from './sessionService.js';

const emailField = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
  z.email('E-mail inválido.').max(160)
);

const passwordField = z.string().refine(isStrongPassword, PASSWORD_RULES.description);

const createSchema = z.strictObject({
  nome: requiredText(120, 3),
  email: emailField,
  papel: enumOf(['plataforma', 'condominio']),
  senha: passwordField,
  condominio_ids: z.array(id).max(200).optional(),
});

const updateSchema = partialOf(
  z.strictObject({
    nome: requiredText(120, 3),
    email: emailField,
    papel: enumOf(['plataforma', 'condominio']),
    senha: passwordField,
    condominio_ids: z.array(id).max(200),
  })
);

const SELECT_SQL = `
  select a.id, a.nome, a.email, a.papel, a.ativo, a.ultimo_login_em, a.criado_em, a.atualizado_em,
         coalesce((select json_agg(json_build_object('id', c.id, 'nome', c.nome, 'slug', c.slug) order by c.nome)
            from admin_condominios ac join condominios c on c.id = ac.condominio_id
           where ac.admin_id = a.id), '[]'::json) as condominios
    from administradores a
   where a.demo_sessao_id is null`;

export async function listAdmins({ includeInactive }) {
  const { rows } = await pool.query(`${SELECT_SQL} ${includeInactive ? '' : 'and a.ativo'} order by a.nome`);
  return rows;
}

async function loadAdmin(db, adminId) {
  const { rows } = await db.query(`${SELECT_SQL} and a.id = $1`, [adminId]);
  if (!rows[0]) {
    throw notFound('Administrador não encontrado.');
  }
  return rows[0];
}

export function getAdmin(adminId) {
  return loadAdmin(pool, adminId);
}

async function assertEmailAvailable(db, email, ignoreId = null) {
  const { rowCount } = await db.query(
    'select 1 from administradores where lower(email) = $1 and ($2::bigint is null or id <> $2)',
    [email, ignoreId]
  );
  if (rowCount > 0) {
    throw conflict('Já existe um administrador com este e-mail.', [
      { campo: 'email', mensagem: 'E-mail em uso.' },
    ]);
  }
}

async function replaceCondominios(db, adminId, condominioIds) {
  const unique = [...new Set(condominioIds)];
  if (unique.length > 0) {
    const { rows } = await db.query(
      `select id from condominios where id = any($1::bigint[]) and origem <> 'demo'`,
      [unique]
    );
    if (rows.length !== unique.length) {
      throw unprocessable('Um ou mais condomínios informados não existem.', [
        { campo: 'condominio_ids', mensagem: 'Condomínio inválido.' },
      ]);
    }
  }
  await db.query('delete from admin_condominios where admin_id = $1', [adminId]);
  for (const condominioId of unique) {
    await db.query('insert into admin_condominios (admin_id, condominio_id) values ($1, $2)', [
      adminId,
      condominioId,
    ]);
  }
}

async function assertAnotherPlatformAdmin(db, excludingId) {
  const { rows } = await db.query(
    `select count(*)::int as total from administradores where papel = 'plataforma' and ativo and id <> $1 and demo_sessao_id is null`,
    [excludingId]
  );
  if (rows[0].total === 0) {
    throw conflict('A plataforma precisa manter ao menos um administrador geral ativo.');
  }
}

export async function createAdmin(input) {
  const values = createSchema.parse(input);
  return withTransaction(async (client) => {
    await assertEmailAvailable(client, values.email);
    const { rows } = await client.query(
      `insert into administradores (nome, email, senha_hash, papel) values ($1, $2, $3, $4) returning id`,
      [values.nome, values.email, await hashPassword(values.senha), values.papel]
    );
    await replaceCondominios(client, rows[0].id, values.condominio_ids ?? []);
    return loadAdmin(client, rows[0].id);
  });
}

export async function updateAdmin(actor, adminId, input) {
  const values = updateSchema.parse(input);
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'select id, papel, ativo from administradores where id = $1 and demo_sessao_id is null for update',
      [adminId]
    );
    const current = rows[0];
    if (!current) {
      throw notFound('Administrador não encontrado.');
    }
    if (values.email) {
      await assertEmailAvailable(client, values.email, adminId);
    }
    if (values.papel === 'condominio' && current.papel === 'plataforma') {
      await assertAnotherPlatformAdmin(client, adminId);
    }
    const assignments = [];
    const params = [adminId];
    for (const column of ['nome', 'email', 'papel']) {
      if (values[column] !== undefined) {
        params.push(values[column]);
        assignments.push(`${column} = $${params.length}`);
      }
    }
    if (values.senha) {
      params.push(await hashPassword(values.senha));
      assignments.push(`senha_hash = $${params.length}`, 'senha_alterada_em = now()');
    }
    if (assignments.length > 0) {
      await client.query(`update administradores set ${assignments.join(', ')} where id = $1`, params);
    }
    if (values.condominio_ids) {
      await replaceCondominios(client, adminId, values.condominio_ids);
    }
    const sensitiveChange = values.senha || (values.papel && values.papel !== current.papel);
    if (sensitiveChange && adminId !== actor.id) {
      await client.query('delete from sessoes where admin_id = $1', [adminId]);
    }
    return loadAdmin(client, adminId);
  });
}

export async function setAdminActive(actor, adminId, active) {
  if (!active && actor.id === adminId) {
    throw conflict('Você não pode inativar a própria conta.');
  }
  const admin = await withTransaction(async (client) => {
    const { rows } = await client.query(
      'select id, papel, ativo from administradores where id = $1 and demo_sessao_id is null for update',
      [adminId]
    );
    if (!rows[0]) {
      throw notFound('Administrador não encontrado.');
    }
    if (!active && rows[0].papel === 'plataforma') {
      await assertAnotherPlatformAdmin(client, adminId);
    }
    await client.query('update administradores set ativo = $2 where id = $1', [adminId, active]);
    return loadAdmin(client, adminId);
  });
  if (!active) {
    await destroyAdminSessions(adminId);
  }
  return admin;
}
