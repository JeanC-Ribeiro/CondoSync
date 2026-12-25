import '../setup-env.js';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { config } from '../../src/config/env.js';
import { pool } from '../../src/config/database.js';
import { migrateUp } from '../../src/db/migrator.js';
import { assertTestDatabase } from '../../src/db/safety.js';
import { hashPassword } from '../../src/services/passwordService.js';

assertTestDatabase(config.database.url);
assertTestDatabase(config.database.migrationUrl);

export const PASSWORD = 'SenhaSegura2026';
let passwordHashPromise;

const PRESERVED_TABLES = new Set(['schema_migrations', 'tipos_usuario', 'tipos_zona', 'status_chamado']);

export async function resetDatabase() {
  await migrateUp(config.database.migrationUrl, () => {});
  const client = new pg.Client({ connectionString: config.database.migrationUrl });
  await client.connect();
  try {
    const { rows } = await client.query(`select tablename from pg_tables where schemaname = 'public'`);
    const tables = rows.map((row) => row.tablename).filter((table) => !PRESERVED_TABLES.has(table));
    await client.query(
      `truncate table ${tables.map((table) => `"${table}"`).join(', ')} restart identity cascade`
    );
  } finally {
    await client.end();
  }
}

export function createTestApp(options = { rateLimitMultiplier: 100 }) {
  return createApp(options);
}

export async function insertCondominio({
  nome,
  slug,
  tipo = 'residencial',
  origem = 'manual',
  portal_publicado = true,
}) {
  const { rows } = await pool.query(
    `insert into condominios (nome, slug, tipo, origem, portal_publicado) values ($1, $2, $3, $4, $5) returning id`,
    [nome, slug, tipo, origem, portal_publicado]
  );
  return rows[0].id;
}

export async function insertAdmin({
  email,
  papel = 'condominio',
  condominioIds = [],
  nome = 'Administrador de Teste',
}) {
  passwordHashPromise ??= hashPassword(PASSWORD);
  const { rows } = await pool.query(
    `insert into administradores (nome, email, senha_hash, papel) values ($1, $2, $3, $4) returning id`,
    [nome, email, await passwordHashPromise, papel]
  );
  for (const condominioId of condominioIds) {
    await pool.query('insert into admin_condominios (admin_id, condominio_id) values ($1, $2)', [
      rows[0].id,
      condominioId,
    ]);
  }
  return rows[0].id;
}

export async function login(app, email, password = PASSWORD) {
  const agent = request.agent(app);
  const response = await agent.post('/api/v1/auth/login').send({ email, senha: password });
  if (response.status !== 200) {
    throw new Error(`Login falhou (${response.status}): ${JSON.stringify(response.body)}`);
  }
  const csrf = response.body.data.csrfToken;
  return {
    agent,
    csrf,
    get: (url) => agent.get(url),
    post: (url, body = {}) => agent.post(url).set('X-CSRF-Token', csrf).send(body),
    patch: (url, body = {}) => agent.patch(url).set('X-CSRF-Token', csrf).send(body),
    put: (url, body = {}) => agent.put(url).set('X-CSRF-Token', csrf).send(body),
    delete: (url) => agent.delete(url).set('X-CSRF-Token', csrf),
    upload: (url, fields, file) => {
      let req = agent.post(url).set('X-CSRF-Token', csrf);
      for (const [key, value] of Object.entries(fields)) {
        req = req.field(key, value);
      }
      return req.attach('arquivo', file.buffer, { filename: file.name, contentType: file.type });
    },
  };
}

export async function buildTwoTenants(app) {
  await resetDatabase();
  const condoA = await insertCondominio({ nome: 'Condomínio Alfa', slug: 'condominio-alfa', tipo: 'misto' });
  const condoB = await insertCondominio({ nome: 'Condomínio Beta', slug: 'condominio-beta', tipo: 'misto' });
  await insertAdmin({ email: 'admin.a@example.com', condominioIds: [condoA] });
  await insertAdmin({ email: 'admin.b@example.com', condominioIds: [condoB] });
  await insertAdmin({ email: 'plataforma@example.com', papel: 'plataforma' });
  const adminA = await login(app, 'admin.a@example.com');
  const adminB = await login(app, 'admin.b@example.com');
  const platform = await login(app, 'plataforma@example.com');
  return { condoA, condoB, adminA, adminB, platform };
}

export function tenantUrl(condominioId, path) {
  return `/api/v1/condominios/${condominioId}${path}`;
}

export async function createBasics(session, condominioId) {
  const url = (path) => tenantUrl(condominioId, path);
  const zonaRes = await session.post(url('/zonas'), { tipo_zona_id: 1, nome: `Torre ${condominioId}` });
  const comercialRes = await session.post(url('/zonas'), {
    tipo_zona_id: 2,
    nome: `Boulevard ${condominioId}`,
  });
  const setorRes = await session.post(url('/zonas'), {
    tipo_zona_id: 3,
    nome: `Administração ${condominioId}`,
  });
  const unidadeRes = await session.post(url('/unidades'), {
    tipo: 'residencial',
    zona_id: zonaRes.body.data.id,
    identificador: 'Apto 101',
  });
  const salaRes = await session.post(url('/unidades'), {
    tipo: 'comercial',
    zona_id: comercialRes.body.data.id,
    identificador: 'Sala 01',
  });
  const moradorRes = await session.post(url('/moradores'), {
    nome: `Morador Fictício ${condominioId}`,
    email: `morador${condominioId}@example.com`,
    documento: condominioId % 2 === 0 ? '529.982.247-25' : '111.444.777-35',
  });
  const funcionarioRes = await session.post(url('/funcionarios'), {
    nome: `Funcionário Fictício ${condominioId}`,
    cargo: 'Zelador',
  });
  const servicoRes = await session.post(url('/servicos'), {
    nome: `Reparo elétrico ${condominioId}`,
    responsavel_usuario_id: funcionarioRes.body.data.id,
  });
  for (const response of [
    zonaRes,
    comercialRes,
    setorRes,
    unidadeRes,
    salaRes,
    moradorRes,
    funcionarioRes,
    servicoRes,
  ]) {
    if (response.status !== 201) {
      throw new Error(`Falha ao criar dados básicos: ${response.status} ${JSON.stringify(response.body)}`);
    }
  }
  return {
    zona: zonaRes.body.data,
    zonaComercial: comercialRes.body.data,
    setor: setorRes.body.data,
    unidade: unidadeRes.body.data,
    sala: salaRes.body.data,
    morador: moradorRes.body.data,
    funcionario: funcionarioRes.body.data,
    servico: servicoRes.body.data,
  };
}

export async function tinyPng() {
  const sharp = (await import('sharp')).default;
  return sharp({ create: { width: 64, height: 48, channels: 3, background: '#14B8A6' } })
    .png()
    .toBuffer();
}
