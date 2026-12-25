import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { pool, withTransaction } from '../config/database.js';
import { condominioRowFromTemplate, SHOWCASE_TEMPLATES } from '../../db/seeds/builder.js';
import { createDemoCondominios } from '../../db/seeds/index.js';
import { AppError, badRequest, forbidden, notFound } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { hashPassword } from './passwordService.js';
import { perfisSql } from './portalIdentity.js';
import { createPortalSession, purgeExpiredPortalSessions } from './portalSessionService.js';
import { createSession, purgeExpiredSessions } from './sessionService.js';
import { removeStoredFile } from './storage.js';

function originHash(ip) {
  return crypto
    .createHmac('sha256', config.session.secret)
    .update(String(ip ?? ''))
    .digest('hex');
}

async function uploadedFilesOf(db, demoSessaoIds) {
  const { rows } = await db.query(
    `select a.id, a.driver, a.chave, a.visibilidade
       from arquivos a join condominios c on c.id = a.condominio_id
      where c.demo_sessao_id = any($1::bigint[]) and a.driver = 'local'`,
    [demoSessaoIds]
  );
  return rows;
}

async function removeFiles(files) {
  for (const file of files) {
    await removeStoredFile(file).catch((error) =>
      logger.warn('falha_remocao_arquivo_demo', { arquivo: file.id, error: error.message })
    );
  }
}

async function populateDemo(client, demoSessaoId, adminId) {
  const token = crypto.randomBytes(4).toString('hex');
  const condominioIds = await createDemoCondominios(client, { demoSessaoId, token, adminId });
  for (const condominioId of condominioIds) {
    await client.query('insert into admin_condominios (admin_id, condominio_id) values ($1, $2)', [
      adminId,
      condominioId,
    ]);
  }
  return condominioIds;
}

async function createDemoEnvironment(ip) {
  if (!config.demo.enabled) {
    throw forbidden('O ambiente demonstrativo está desativado.');
  }
  const { rows } = await pool.query(
    'select count(*)::int as total from demo_sessoes where expira_em > now()'
  );
  if (rows[0].total >= config.demo.maxActiveSessions) {
    throw new AppError(
      503,
      'demo_indisponivel',
      'O ambiente demonstrativo atingiu a capacidade máxima. Tente novamente em alguns minutos.'
    );
  }
  const expiresAt = new Date(Date.now() + config.demo.sessionMinutes * 60000);
  return withTransaction(async (client) => {
    const demo = await client.query(
      'insert into demo_sessoes (expira_em, origem_hash) values ($1, $2) returning id',
      [expiresAt, originHash(ip)]
    );
    const demoSessaoId = demo.rows[0].id;
    const admin = await client.query(
      `insert into administradores (nome, email, senha_hash, papel, demo_sessao_id)
       values ('Visitante da demonstração', $1, $2, 'condominio', $3) returning id`,
      [
        `visitante-${crypto.randomUUID()}@demo.condosync.invalid`,
        await hashPassword(crypto.randomBytes(24).toString('hex')),
        demoSessaoId,
      ]
    );
    await populateDemo(client, demoSessaoId, admin.rows[0].id);
    return { adminId: admin.rows[0].id, demoSessaoId, expiresAt };
  });
}

export async function startDemoSession({ ip, userAgent }) {
  const demo = await createDemoEnvironment(ip);
  return createSession(demo.adminId, { userAgent, absoluteLimit: demo.expiresAt });
}

const SHOWCASE_SLUGS = SHOWCASE_TEMPLATES.map((key) => condominioRowFromTemplate(key).slug);

function baseSlugOf(slug) {
  if (typeof slug !== 'string') return null;
  return SHOWCASE_SLUGS.find((base) => slug === base || slug.startsWith(`${base}-demo-`)) ?? null;
}

const DEMO_PERSON_SQL = `
  select x.id from (
      select u.id, u.condominio_id, ${perfisSql('u', 'c')}
        from usuarios u join condominios c on c.id = u.condominio_id
       where u.condominio_id = $1 and u.ativo and u.email is not null
    ) x
   where (case when $2 = 'colaborador' then x.perfil_colaborador else x.perfil_morador end)
   order by exists (
      select 1 from enquetes eq
       where eq.condominio_id = x.condominio_id and eq.ativo and eq.publica and eq.status = 'publicada'
         and now() between eq.inicio and eq.fim
         and not exists (
           select 1 from enquete_votos v where v.enquete_id = eq.id and v.usuario_id = x.id and v.ativo)
    ) desc, x.id
   limit 1`;

export async function startPortalDemo({ ip, userAgent, auth, slug, perfil }) {
  const baseSlug = baseSlugOf(slug);
  if (!baseSlug) {
    throw badRequest('Portal demonstrativo inválido.');
  }
  if (perfil !== undefined && perfil !== 'morador' && perfil !== 'colaborador') {
    throw badRequest('Perfil inválido.');
  }
  const demo = auth?.admin.isDemo
    ? { adminId: auth.admin.id, demoSessaoId: auth.admin.demoSessaoId, expiresAt: auth.admin.demoExpiraEm }
    : await createDemoEnvironment(ip);
  const { rows } = await pool.query(
    'select id, slug, tipo from condominios where demo_sessao_id = $1 and slug like $2 and ativo',
    [demo.demoSessaoId, `${baseSlug}-demo-%`]
  );
  const condominio = rows[0];
  if (!condominio) {
    throw notFound('Portal demonstrativo não encontrado.');
  }
  const escolhido = perfil ?? (condominio.tipo === 'empresarial' ? 'colaborador' : 'morador');
  const person = await pool.query(DEMO_PERSON_SQL, [condominio.id, escolhido]);
  if (!person.rows[0]) {
    throw notFound('Não há pessoa fictícia com esse perfil neste condomínio.');
  }
  const conta = await pool.query(
    `insert into portal_contas (condominio_id, usuario_id, senha_hash, troca_senha_obrigatoria, ativo, habilitado_por_admin_id)
     values ($1, $2, $3, false, true, $4)
     on conflict (condominio_id, usuario_id) do update set ativo = true, troca_senha_obrigatoria = false
     returning id, condominio_id`,
    [
      condominio.id,
      person.rows[0].id,
      await hashPassword(crypto.randomBytes(24).toString('hex')),
      demo.adminId,
    ]
  );
  const session = await createPortalSession(conta.rows[0], { userAgent, absoluteLimit: demo.expiresAt });
  return { ...session, redirect: `/blog/${condominio.slug}`, perfil: escolhido };
}

export async function endPortalDemo(portalAuth) {
  if (!portalAuth?.conta.isDemo) {
    throw forbidden('Disponível apenas no ambiente demonstrativo.');
  }
  const { rows } = await pool.query('select demo_sessao_id from condominios where id = $1', [
    portalAuth.conta.condominioId,
  ]);
  const demoSessaoId = rows[0].demo_sessao_id;
  const adminSessions = await pool.query(
    `select 1 from sessoes s join administradores a on a.id = s.admin_id
      where a.demo_sessao_id = $1 and s.expira_em > now() limit 1`,
    [demoSessaoId]
  );
  if (adminSessions.rowCount > 0) {
    await pool.query('delete from portal_sessoes where id = $1', [portalAuth.sessionId]);
    return;
  }
  const files = await uploadedFilesOf(pool, [demoSessaoId]);
  await pool.query('delete from demo_sessoes where id = $1', [demoSessaoId]);
  await removeFiles(files);
}

export async function restoreDemoData(auth) {
  if (!auth.admin.isDemo) {
    throw forbidden('Disponível apenas no ambiente demonstrativo.');
  }
  const demoSessaoId = auth.admin.demoSessaoId;
  const files = await uploadedFilesOf(pool, [demoSessaoId]);
  await withTransaction(async (client) => {
    await client.query('delete from condominios where demo_sessao_id = $1', [demoSessaoId]);
    await client.query('update demo_sessoes set criacoes = 0, uploads = 0, upload_bytes = 0 where id = $1', [
      demoSessaoId,
    ]);
    await populateDemo(client, demoSessaoId, auth.admin.id);
  });
  await removeFiles(files);
}

export async function endDemoSession(auth) {
  if (!auth.admin.isDemo) {
    throw forbidden('Disponível apenas no ambiente demonstrativo.');
  }
  const files = await uploadedFilesOf(pool, [auth.admin.demoSessaoId]);
  await pool.query('delete from demo_sessoes where id = $1', [auth.admin.demoSessaoId]);
  await removeFiles(files);
}

export async function cleanupExpiredDemos() {
  const { rows } = await pool.query('select id from demo_sessoes where expira_em <= now()');
  const ids = rows.map((row) => row.id);
  let removed = 0;
  if (ids.length > 0) {
    const files = await uploadedFilesOf(pool, ids);
    const result = await pool.query('delete from demo_sessoes where id = any($1::bigint[])', [ids]);
    removed = result.rowCount;
    await removeFiles(files);
  }
  const sessions = (await purgeExpiredSessions()) + (await purgeExpiredPortalSessions());
  return { demos: removed, sessions };
}

export async function demoStatus(auth) {
  const { rows } = await pool.query(
    'select expira_em, criacoes, uploads, upload_bytes from demo_sessoes where id = $1',
    [auth.admin.demoSessaoId]
  );
  const usage = rows[0];
  return {
    expira_em: usage?.expira_em ?? null,
    criacoes: usage?.criacoes ?? 0,
    limite_criacoes: config.demo.maxCreations,
    uploads: usage?.uploads ?? 0,
    limite_uploads: config.demo.maxUploads,
  };
}
