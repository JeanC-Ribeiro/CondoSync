import '../setup-env.js';
import { config } from '../../src/config/env.js';
import { closePool, pool, withTransaction } from '../../src/config/database.js';
import { assertTestDatabase } from '../../src/db/safety.js';
import { hashPassword } from '../../src/services/passwordService.js';

assertTestDatabase(config.database.url);

export const PORTAL_PASSWORD = 'PortalRegressao2026';
export const PANEL_PASSWORD = 'PainelRegressao2026';
export const PANEL_ADMINS = [
  { nome: 'Administração E2E Um', email: 'e2e-painel-1@example.com' },
  { nome: 'Administração E2E Dois', email: 'e2e-painel-2@example.com' },
];
const FIXTURE_PREFIX = 'e2e-saida-';
const FIXTURES = [
  { tipo: 'residencial', perfis: ['morador'] },
  { tipo: 'empresarial', perfis: ['colaborador'] },
  { tipo: 'misto', perfis: ['morador', 'morador', 'colaborador'] },
];
const accounts = new Map();
const demoSessions = new Set();

async function insertReturningId(client, sql, params) {
  const { rows } = await client.query(`${sql} returning id`, params);
  return rows[0].id;
}

async function insertPerson(
  client,
  { condominioId, slug, perfil, position, unidadeId, empresaId, senhaHash }
) {
  const nome = `Pessoa E2E ${perfil} ${position + 1}`;
  const email = `${slug}-${perfil}-${position + 1}@example.com`;
  const usuarioId = await insertReturningId(
    client,
    'insert into usuarios (condominio_id, tipo_usuario_id, nome, email) values ($1, $2, $3, $4)',
    [condominioId, perfil === 'morador' ? 1 : 4, nome, email]
  );
  if (perfil === 'morador') {
    await client.query(
      'insert into unidade_usuarios (condominio_id, unidade_id, usuario_id) values ($1, $2, $3)',
      [condominioId, unidadeId, usuarioId]
    );
  } else {
    await client.query(
      'insert into empresa_usuarios (condominio_id, empresa_id, usuario_id) values ($1, $2, $3)',
      [condominioId, empresaId, usuarioId]
    );
  }
  await client.query(
    `insert into portal_contas (condominio_id, usuario_id, senha_hash, troca_senha_obrigatoria)
     values ($1, $2, $3, false)`,
    [condominioId, usuarioId, senhaHash]
  );
  accounts.set(`${slug}|${perfil}|${position}`, { email, nome });
}

async function insertFixture(client, { tipo, perfis }, senhaHash) {
  const slug = `${FIXTURE_PREFIX}${tipo}`;
  const condominioId = await insertReturningId(
    client,
    'insert into condominios (nome, slug, tipo) values ($1, $2, $3)',
    [`Condomínio E2E ${tipo}`, slug, tipo]
  );
  const zonaId = await insertReturningId(
    client,
    'insert into zonas (condominio_id, tipo_zona_id, nome) values ($1, 1, $2)',
    [condominioId, 'Torre E2E']
  );
  const unidadeId = await insertReturningId(
    client,
    "insert into unidades (condominio_id, zona_id, tipo, identificador) values ($1, $2, 'residencial', $3)",
    [condominioId, zonaId, 'E2E 101']
  );
  const empresaId = await insertReturningId(
    client,
    'insert into empresas (condominio_id, razao_social) values ($1, $2)',
    [condominioId, 'Empresa E2E Ltda.']
  );
  for (const [index, perfil] of perfis.entries()) {
    const position = perfis.slice(0, index).filter((item) => item === perfil).length;
    await insertPerson(client, {
      condominioId,
      slug,
      perfil,
      position,
      unidadeId,
      empresaId,
      senhaHash,
    });
  }
}

async function deleteFixtures(client) {
  await client.query('delete from condominios where slug = any($1::text[])', [
    FIXTURES.map(({ tipo }) => `${FIXTURE_PREFIX}${tipo}`),
  ]);
}

export async function createPortalFixtures() {
  const senhaHash = await hashPassword(PORTAL_PASSWORD);
  await withTransaction(async (client) => {
    await deleteFixtures(client);
    for (const fixture of FIXTURES) await insertFixture(client, fixture, senhaHash);
  });
}

export async function removePortalFixtures() {
  await deleteFixtures(pool);
  await pool.query('delete from demo_sessoes where id = any($1::bigint[])', [[...demoSessions]]);
}

export function accountOf(slug, perfil, position = 0) {
  return accounts.get(`${slug}|${perfil}|${position}`);
}

async function deletePanelAdmins(client) {
  await client.query('delete from administradores where email = any($1::text[])', [
    PANEL_ADMINS.map(({ email }) => email),
  ]);
}

export async function createPanelFixtures() {
  await createPortalFixtures();
  const senhaHash = await hashPassword(PANEL_PASSWORD);
  await withTransaction(async (client) => {
    await deletePanelAdmins(client);
    for (const { nome, email } of PANEL_ADMINS) {
      const adminId = await insertReturningId(
        client,
        "insert into administradores (nome, email, senha_hash, papel) values ($1, $2, $3, 'condominio')",
        [nome, email, senhaHash]
      );
      await client.query(
        `insert into admin_condominios (admin_id, condominio_id)
         select $1, id from condominios where slug = $2`,
        [adminId, `${FIXTURE_PREFIX}misto`]
      );
    }
  });
}

export async function removePanelFixtures() {
  await deletePanelAdmins(pool);
  await removePortalFixtures();
}

export async function expirePanelSessions(email) {
  await pool.query(
    `update sessoes set expira_em = now() - interval '1 minute'
      where admin_id = (select id from administradores where email = $1)`,
    [email]
  );
}

export async function condominioExists(slug) {
  const { rowCount } = await pool.query('select 1 from condominios where slug = $1', [slug]);
  return rowCount > 0;
}

export async function expirePortalSessions(slug) {
  await pool.query(
    `update portal_sessoes set expira_em = now() - interval '1 minute'
      where condominio_id = (select id from condominios where slug = $1)`,
    [slug]
  );
}

export async function trackDemo(slug) {
  const { rows } = await pool.query('select demo_sessao_id from condominios where slug = $1', [slug]);
  if (rows[0]?.demo_sessao_id) demoSessions.add(rows[0].demo_sessao_id);
}

export async function removeDemo(slug) {
  await pool.query(
    `delete from demo_sessoes where id = (select demo_sessao_id from condominios where slug = $1)`,
    [slug]
  );
}

export async function setPortalPublished(slug, published) {
  if (!slug.startsWith(FIXTURE_PREFIX)) throw new Error('Somente condomínios criados pelos testes.');
  await pool.query('update condominios set portal_publicado = $2 where slug = $1', [slug, published]);
}

export function closeTestDatabase() {
  return closePool();
}
