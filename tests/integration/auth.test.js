import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, pool } from '../../src/config/database.js';
import {
  createTestApp,
  insertAdmin,
  insertCondominio,
  login,
  PASSWORD,
  resetDatabase,
} from '../helpers/context.js';

const app = createTestApp();

after(closePool);

describe('autenticação e sessões', () => {
  let condominioId;

  before(async () => {
    await resetDatabase();
    condominioId = await insertCondominio({ nome: 'Residencial Teste', slug: 'residencial-teste' });
    await insertAdmin({ email: 'sindico@example.com', condominioIds: [condominioId] });
    await insertAdmin({ email: 'inativo@example.com', condominioIds: [condominioId] });
    await pool.query(`update administradores set ativo = false where email = 'inativo@example.com'`);
  });

  it('realiza login válido com cookie HttpOnly e SameSite=Lax', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'SINDICO@example.com', senha: PASSWORD });
    assert.equal(response.status, 200);
    const cookie = response.headers['set-cookie'].join(';');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.ok(response.body.data.csrfToken);
    assert.equal(response.body.data.condominios.length, 1);
    assert.equal(JSON.stringify(response.body).includes('senha_hash'), false);
  });

  it('rejeita senha incorreta, e-mail inexistente e conta inativa com a mesma mensagem', async () => {
    const wrong = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sindico@example.com', senha: 'errada123456' });
    const missing = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ninguem@example.com', senha: PASSWORD });
    const inactive = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'inativo@example.com', senha: PASSWORD });
    for (const response of [wrong, missing, inactive]) {
      assert.equal(response.status, 401);
      assert.equal(response.body.error.message, 'E-mail ou senha inválidos.');
    }
  });

  it('bloqueia acesso sem autenticação às rotas administrativas', async () => {
    const api = await request(app).get(`/api/v1/condominios/${condominioId}/moradores`);
    assert.equal(api.status, 401);
    const me = await request(app).get('/api/v1/auth/me');
    assert.equal(me.status, 401);
    const page = await request(app).get('/admin/moradores');
    assert.equal(page.status, 302);
    assert.match(page.headers.location, /^\/admin\/login\?next=/);
  });

  it('encerra a sessão no logout e invalida o cookie', async () => {
    const session = await login(app, 'sindico@example.com');
    assert.equal((await session.get('/api/v1/auth/me')).status, 200);
    assert.equal((await session.post('/api/v1/auth/logout')).status, 204);
    assert.equal((await session.get('/api/v1/auth/me')).status, 401);
  });

  it('expira sessões vencidas', async () => {
    const session = await login(app, 'sindico@example.com');
    await pool.query(`update sessoes set expira_em = now() - interval '1 minute'`);
    assert.equal((await session.get('/api/v1/auth/me')).status, 401);
  });

  it('exige CSRF em operações autenticadas de escrita', async () => {
    const session = await login(app, 'sindico@example.com');
    const response = await session.agent
      .post('/api/v1/auth/senha')
      .send({ senha_atual: PASSWORD, nova_senha: 'NovaSenha2026x' });
    assert.equal(response.status, 403);
    assert.match(response.body.error.message, /CSRF/);
  });

  it('rejeita origem cruzada em requisições de escrita', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://atacante.example')
      .send({ email: 'sindico@example.com', senha: PASSWORD });
    assert.equal(response.status, 403);
  });

  it('altera a senha, invalida outras sessões e valida a força da nova senha', async () => {
    const primary = await login(app, 'sindico@example.com');
    const secondary = await login(app, 'sindico@example.com');
    const weak = await primary.post('/api/v1/auth/senha', { senha_atual: PASSWORD, nova_senha: 'curta' });
    assert.equal(weak.status, 422);
    const wrongCurrent = await primary.post('/api/v1/auth/senha', {
      senha_atual: 'incorreta999',
      nova_senha: 'NovaSenha2026x',
    });
    assert.equal(wrongCurrent.status, 422);
    const changed = await primary.post('/api/v1/auth/senha', {
      senha_atual: PASSWORD,
      nova_senha: 'NovaSenha2026x',
    });
    assert.equal(changed.status, 204);
    assert.equal((await primary.get('/api/v1/auth/me')).status, 200);
    assert.equal((await secondary.get('/api/v1/auth/me')).status, 401);
    const relogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'sindico@example.com', senha: 'NovaSenha2026x' });
    assert.equal(relogin.status, 200);
  });

  it('não expõe hash de senha nas listagens de administradores', async () => {
    await insertAdmin({ email: 'geral@example.com', papel: 'plataforma' });
    const platform = await login(app, 'geral@example.com');
    const response = await platform.get('/api/v1/administradores');
    assert.equal(response.status, 200);
    assert.equal(JSON.stringify(response.body).includes('senha'), false);
    assert.equal(JSON.stringify(response.body).includes('scrypt'), false);
  });
});

describe('limitação de tentativas de login', () => {
  it('retorna 429 após tentativas excessivas para a mesma conta', async () => {
    const strictApp = createTestApp({ rateLimitMultiplier: 1 });
    const statuses = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const response = await request(strictApp)
        .post('/api/v1/auth/login')
        .send({ email: 'alvo@example.com', senha: 'tentativa123' });
      statuses.push(response.status);
    }
    assert.deepEqual(statuses.slice(0, 5), [401, 401, 401, 401, 401]);
    assert.equal(statuses.at(-1), 429);
  });
});
