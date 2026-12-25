import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, pool } from '../../src/config/database.js';
import { buildTwoTenants, createBasics, createTestApp, PASSWORD, tenantUrl } from '../helpers/context.js';

const app = createTestApp();

after(closePool);

const SQL_PAYLOADS = [
  "' or '1'='1",
  "'; drop table usuarios; --",
  '1 union select senha_hash from administradores --',
  "%' or 1=1 --",
];

const SENSITIVE_MARKERS = [/senha_hash/, /scrypt\$/, /SESSION_SECRET/, /DATABASE_URL/, /csrf_token/];

function assertNoSecrets(text) {
  for (const marker of SENSITIVE_MARKERS) {
    assert.equal(marker.test(text), false, `resposta expõe ${marker}`);
  }
}

async function countUsuarios() {
  const { rows } = await pool.query('select count(*)::int as total from usuarios');
  return rows[0].total;
}

async function enablePortal(ctx, usuarioId) {
  const response = await ctx.adminA.post(tenantUrl(ctx.condoA, `/moradores/${usuarioId}/portal`));
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.data.senha_temporaria;
}

describe('auditoria de segurança', () => {
  let ctx;
  let data;
  let dataB;
  const url = (path) => tenantUrl(ctx.condoA, path);

  before(async () => {
    ctx = await buildTwoTenants(app);
    data = await createBasics(ctx.adminA, ctx.condoA);
    dataB = await createBasics(ctx.adminB, ctx.condoB);
    await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), {
      usuario_id: data.morador.id,
      vinculo: 'proprietario',
    });
  });

  it('neutraliza SQL injection em busca, filtros, ordenação e identificadores', async () => {
    const antes = await countUsuarios();
    for (const payload of SQL_PAYLOADS) {
      const busca = await ctx.adminA.get(url(`/moradores?q=${encodeURIComponent(payload)}`));
      assert.equal(busca.status, 200);
      assert.equal(busca.body.data.length, 0);
      const ordem = await ctx.adminA.get(url(`/moradores?sort=${encodeURIComponent(payload)}`));
      assert.equal(ordem.status, 400);
      const filtro = await ctx.adminA.get(url(`/moradores?ativo=${encodeURIComponent(payload)}`));
      assert.equal(filtro.status, 400);
      const id = await ctx.adminA.get(url(`/moradores/${encodeURIComponent(payload)}`));
      assert.ok([400, 404].includes(id.status), `id ${payload}: ${id.status}`);
      const publico = await request(app).get(
        `/api/v1/publico/condominios/condominio-alfa/noticias?q=${encodeURIComponent(payload)}`
      );
      assert.ok(publico.status < 500, `portal ${payload}: ${publico.status}`);
      const portal = await request(app)
        .post('/api/v1/portal/condominio-alfa/login')
        .send({ email: payload, senha: payload });
      assert.ok([400, 401].includes(portal.status), `login ${payload}: ${portal.status}`);
      const admin = await request(app).post('/api/v1/auth/login').send({ email: payload, senha: payload });
      assert.ok([400, 401].includes(admin.status), `admin ${payload}: ${admin.status}`);
      for (const response of [busca, ordem, filtro, id, publico, portal, admin]) {
        assertNoSecrets(JSON.stringify(response.body));
      }
    }
    assert.equal(await countUsuarios(), antes);
  });

  it('rejeita campos não autorizados no corpo das requisições', async () => {
    const criacao = await ctx.adminA.post(url('/moradores'), {
      nome: 'Pessoa Com Campos Extras',
      email: 'extras@example.com',
      condominio_id: ctx.condoB,
      id: 999999,
      ativo: false,
    });
    assert.equal(criacao.status, 400);
    assert.match(criacao.body.error.details[0].mensagem, /condominio_id.*id.*ativo/);
    const alteracao = await ctx.adminA.patch(url(`/moradores/${data.morador.id}`), {
      senha_hash: 'x',
      condominio_id: ctx.condoB,
    });
    assert.equal(alteracao.status, 400);
    const condominio = await ctx.adminA.patch(`/api/v1/condominios/${ctx.condoA}`, {
      tipo: 'empresarial',
      slug: 'sequestro',
    });
    assert.equal(condominio.status, 400);
    const { rows } = await pool.query('select condominio_id, ativo from usuarios where id = $1', [
      data.morador.id,
    ]);
    assert.deepEqual(rows[0], { condominio_id: ctx.condoA, ativo: true });
  });

  it('impede escalonamento de privilégios do administrador de condomínio', async () => {
    const { rows } = await pool.query(`select id from administradores where email = 'admin.a@example.com'`);
    const proprio = rows[0].id;
    assert.equal(
      (await ctx.adminA.patch(`/api/v1/administradores/${proprio}`, { papel: 'plataforma' })).status,
      403
    );
    assert.equal(
      (
        await ctx.adminA.post('/api/v1/administradores', {
          nome: 'Intruso',
          email: 'intruso@example.com',
          senha: 'SenhaMuitoForte2026',
          papel: 'plataforma',
        })
      ).status,
      403
    );
    assert.equal(
      (await ctx.adminA.patch(`/api/v1/condominios/${ctx.condoB}`, { nome: 'Invadido' })).status,
      403
    );
    assert.equal((await ctx.adminA.get(tenantUrl(ctx.condoB, `/moradores/${dataB.morador.id}`))).status, 403);
    const papel = await pool.query('select papel from administradores where id = $1', [proprio]);
    assert.equal(papel.rows[0].papel, 'condominio');
  });

  it('bloqueia path traversal e identificadores malformados em mídia e arquivos estáticos', async () => {
    const paths = [
      '/media/..%2F..%2F.env',
      '/media/%2e%2e%2f%2e%2e%2fpackage.json',
      "/media/1' or '1'='1",
      '/assets/..%2F..%2F.env',
      '/assets/%2e%2e/%2e%2e/.env',
      '/blog/js/..%2F..%2F..%2Fsrc%2Fconfig%2Fenv.js',
      '/vendor/bootstrap/..%2F..%2F..%2F.env',
      '/admin/js/..%2F..%2F..%2Fpackage.json',
      '/.env',
      '/.local/dev-admin.pw',
      '/db/migrations/001_fundacao.sql',
    ];
    for (const path of paths) {
      const response = await request(app).get(path);
      const redirectedToLogin =
        response.status === 302 && response.headers.location.startsWith('/admin/login');
      assert.ok([400, 404].includes(response.status) || redirectedToLogin, `${path}: ${response.status}`);
      assertNoSecrets(response.text ?? '');
      assert.equal(/condosync_app|"dependencies"/.test(response.text ?? ''), false, path);
    }
  });

  it('emite um novo token de sessão a cada login (sem fixação de sessão)', async () => {
    const agent = request.agent(app);
    agent.jar.setCookie('condosync_sid=token-escolhido-pelo-atacante; Path=/');
    const response = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'admin.a@example.com', senha: PASSWORD });
    assert.equal(response.status, 200);
    const cookie = response.headers['set-cookie']
      .filter((value) => value.startsWith('condosync_sid='))
      .at(-1);
    assert.ok(cookie);
    assert.equal(cookie.includes('token-escolhido-pelo-atacante'), false);
    assert.match(cookie, /HttpOnly/i);
    assert.equal(JSON.stringify(response.body).includes(cookie.split(';')[0].split('=')[1]), false);
    const forjado = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', 'condosync_sid=token-escolhido-pelo-atacante');
    assert.equal(forjado.status, 401);
  });

  it('expira e invalida sessões do portal', async () => {
    const senha = await enablePortal(ctx, data.morador.id);
    const login = async () => {
      const agent = request.agent(app);
      const response = await agent
        .post('/api/v1/portal/condominio-alfa/login')
        .send({ email: data.morador.email, senha });
      assert.equal(response.status, 200);
      assertNoSecrets(JSON.stringify(response.body));
      return agent;
    };
    const ociosa = await login();
    await pool.query(`update portal_sessoes set expira_em = now() - interval '1 minute'`);
    assert.equal((await ociosa.get('/api/v1/portal/condominio-alfa/sessao')).body.data, null);
    const absoluta = await login();
    await pool.query(`update portal_sessoes set expira_absoluto_em = now() - interval '1 minute'`);
    assert.equal((await absoluta.get('/api/v1/portal/condominio-alfa/sessao')).body.data, null);
    const revogada = await login();
    assert.equal((await ctx.adminA.delete(url(`/moradores/${data.morador.id}/portal`))).status, 200);
    assert.equal((await revogada.get('/api/v1/portal/condominio-alfa/sessao')).body.data, null);
    const { rows } = await pool.query('select count(*)::int as total from portal_sessoes');
    assert.equal(rows[0].total, 0);
  });

  it('exige token CSRF e origem própria nas escritas do portal', async () => {
    const senha = await enablePortal(ctx, data.morador.id);
    const agent = request.agent(app);
    const login = await agent
      .post('/api/v1/portal/condominio-alfa/login')
      .send({ email: data.morador.email, senha });
    const csrf = login.body.data.csrfToken;
    const semToken = await agent
      .post('/api/v1/portal/condominio-alfa/senha')
      .send({ senha_atual: senha, nova_senha: 'PortalSeguro2026' });
    assert.equal(semToken.status, 403);
    const tokenErrado = await agent
      .post('/api/v1/portal/condominio-alfa/senha')
      .set('X-CSRF-Token', 'a'.repeat(64))
      .send({ senha_atual: senha, nova_senha: 'PortalSeguro2026' });
    assert.equal(tokenErrado.status, 403);
    const origemExterna = await agent
      .post('/api/v1/portal/condominio-alfa/senha')
      .set('X-CSRF-Token', csrf)
      .set('Origin', 'https://site-malicioso.example')
      .send({ senha_atual: senha, nova_senha: 'PortalSeguro2026' });
    assert.equal(origemExterna.status, 403);
  });

  it('limita tentativas de login no portal por conta', async () => {
    const strictApp = createTestApp({ rateLimitMultiplier: 1 });
    const statuses = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const response = await request(strictApp)
        .post('/api/v1/portal/condominio-alfa/login')
        .send({ email: data.morador.email, senha: `tentativa-${attempt}` });
      statuses.push(response.status);
    }
    assert.deepEqual(statuses.slice(0, 5), [401, 401, 401, 401, 401]);
    assert.equal(statuses.at(-1), 429);
  });

  it('não revela tokens, hashes nem dados de outros moradores ao portal', async () => {
    const senha = await enablePortal(ctx, data.morador.id);
    const agent = request.agent(app);
    await agent.post('/api/v1/portal/condominio-alfa/login').send({ email: data.morador.email, senha });
    for (const path of ['/sessao', '/participacoes']) {
      const response = await agent.get(`/api/v1/portal/condominio-alfa${path}`);
      assert.equal(response.status, 200);
      assertNoSecrets(JSON.stringify(response.body));
      assert.equal(JSON.stringify(response.body).includes(dataB.morador.email), false);
    }
    const outroPortal = await agent.get('/api/v1/portal/condominio-beta/participacoes');
    assert.equal(outroPortal.status, 401);
    const home = await request(app).get('/api/v1/publico/condominios/condominio-alfa');
    assert.equal(JSON.stringify(home.body).includes(data.morador.email), false);
  });
});
