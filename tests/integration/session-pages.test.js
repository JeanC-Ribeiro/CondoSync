import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, pool } from '../../src/config/database.js';
import { buildTwoTenants, createTestApp, login } from '../helpers/context.js';

const app = createTestApp();

after(closePool);

async function cacheOf(agent, path, status = 200) {
  const response = await agent.get(path);
  assert.equal(response.status, status, path);
  return response.headers['cache-control'];
}

describe('páginas e encerramento de sessão', () => {
  let ctx;

  before(async () => {
    ctx = await buildTwoTenants(app);
  });

  it('mantém no-cache nas páginas públicas', async () => {
    for (const path of [
      '/',
      '/blog',
      '/api/docs',
      '/blog/condominio-alfa',
      '/blog/condominio-alfa/noticias',
    ]) {
      assert.equal(await cacheOf(request(app), path), 'no-cache', path);
    }
    assert.equal(await cacheOf(request(app), '/pagina-inexistente', 404), 'no-cache');
    assert.equal(await cacheOf(request(app), '/blog/portal-inexistente', 404), 'no-cache');
  });

  it('preserva no-store no painel e nas seções privadas do portal', async () => {
    assert.equal(await cacheOf(request(app), '/admin/login'), 'no-store');
    for (const path of ['/admin', '/admin/moradores']) {
      assert.equal(await cacheOf(ctx.adminA.agent, path), 'no-store', path);
    }
    for (const path of ['/blog/condominio-alfa/entrar', '/blog/condominio-alfa/minha-conta']) {
      assert.equal(await cacheOf(request(app), path), 'no-store', path);
    }
  });

  it('aplica no-store a todo o portal enquanto houver sessão do portal', async () => {
    const agent = request.agent(app);
    const start = await agent.post('/api/v1/demo/portal').send({ slug: 'business-tower' });
    assert.equal(start.status, 201);
    const path = start.body.data.redirecionar_para;
    assert.equal(await cacheOf(agent, path), 'no-store');
    assert.equal(await cacheOf(agent, '/blog/condominio-alfa'), 'no-store');
    const slug = path.split('/').pop();
    const session = await agent.get(`/api/v1/portal/${slug}/sessao`);
    const end = await agent.delete('/api/v1/demo/portal').set('X-CSRF-Token', session.body.data.csrfToken);
    assert.equal(end.status, 204);
    assert.equal(await cacheOf(agent, '/blog/condominio-alfa'), 'no-cache');
  });

  it('aplica no-store à pré-visualização e mantém restrito o portal não publicado', async () => {
    await pool.query('update condominios set portal_publicado = false where id = $1', [ctx.condoB]);
    assert.equal(await cacheOf(ctx.adminB.agent, '/blog/condominio-beta'), 'no-store');
    assert.equal(await cacheOf(ctx.adminA.agent, '/blog/condominio-beta', 404), 'no-cache');
    assert.equal(await cacheOf(request(app), '/blog/condominio-beta', 404), 'no-cache');
  });

  it('token de uma sessão substituída não encerra a sessão administrativa atual', async () => {
    const agent = request.agent(app);
    const signIn = (email) => agent.post('/api/v1/auth/login').send({ email, senha: 'SenhaSegura2026' });
    const first = (await signIn('admin.a@example.com')).body.data.csrfToken;
    const second = (await signIn('admin.b@example.com')).body.data.csrfToken;
    assert.notEqual(first, second);
    for (const call of [agent.post('/api/v1/auth/logout'), agent.delete('/api/v1/demo/sessoes')]) {
      assert.equal((await call.set('X-CSRF-Token', first)).status, 403);
    }
    assert.equal((await agent.get('/api/v1/auth/me')).body.data.admin.email, 'admin.b@example.com');
    assert.equal((await agent.post('/api/v1/auth/logout').set('X-CSRF-Token', second)).status, 204);
    assert.equal((await agent.get('/api/v1/auth/me')).body.error.code, 'nao_autenticado');
  });

  it('logout administrativo preserva a mesma conta em outro navegador', async () => {
    const first = await login(app, 'admin.a@example.com');
    const second = await login(app, 'admin.a@example.com');
    assert.equal((await first.post('/api/v1/auth/logout')).status, 204);
    assert.equal((await first.get('/api/v1/auth/me')).status, 401);
    assert.equal((await second.get('/api/v1/auth/me')).status, 200);
  });
});
