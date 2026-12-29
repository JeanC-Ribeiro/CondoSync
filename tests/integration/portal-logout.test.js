import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, pool } from '../../src/config/database.js';
import { buildTwoTenants, createBasics, createTestApp, tenantUrl } from '../helpers/context.js';

const app = createTestApp();
const NEW_PASSWORD = 'PortalSeguro2026';
const SLUG = 'condominio-alfa';

after(closePool);

function portalClient(agent, slug, csrf) {
  return {
    agent,
    slug,
    csrf,
    session: () => agent.get(`/api/v1/portal/${slug}/sessao`),
    history: () => agent.get(`/api/v1/portal/${slug}/participacoes`),
    logout: (token = csrf) => {
      const call = agent.post(`/api/v1/portal/${slug}/logout`);
      return token === null ? call : call.set('X-CSRF-Token', token);
    },
    endDemo: (token = csrf) => {
      const call = agent.delete('/api/v1/demo/portal');
      return token === null ? call : call.set('X-CSRF-Token', token);
    },
  };
}

async function signIn(slug, email, senha, agent = request.agent(app)) {
  const response = await agent.post(`/api/v1/portal/${slug}/login`).send({ email, senha });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return portalClient(agent, slug, response.body.data.csrfToken);
}

async function openPortalDemo(slug = 'business-tower', perfil = undefined, agent = request.agent(app)) {
  const start = await agent.post('/api/v1/demo/portal').send({ slug, perfil });
  assert.equal(start.status, 201, JSON.stringify(start.body));
  const demoSlug = start.body.data.redirecionar_para.split('/').pop();
  const session = await agent.get(`/api/v1/portal/${demoSlug}/sessao`);
  return portalClient(agent, demoSlug, session.body.data.csrfToken);
}

async function condominioExists(slug) {
  const { rowCount } = await pool.query('select 1 from condominios where slug = $1', [slug]);
  return rowCount > 0;
}

async function assertActive(client) {
  assert.notEqual((await client.session()).body.data, null);
  assert.equal((await client.history()).status, 200);
}

async function assertEnded(client) {
  assert.equal((await client.session()).body.data, null);
  assert.equal((await client.history()).status, 401);
}

async function expireSessions(slug) {
  await pool.query(
    `update portal_sessoes set expira_em = now() - interval '1 minute'
      where condominio_id = (select id from condominios where slug = $1)`,
    [slug]
  );
}

describe('encerramento de sessão do portal', () => {
  let ctx;
  let morador;

  before(async () => {
    ctx = await buildTwoTenants(app);
    const data = await createBasics(ctx.adminA, ctx.condoA);
    morador = data.morador;
    const url = (path) => tenantUrl(ctx.condoA, path);
    const vinculo = await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), {
      usuario_id: morador.id,
      vinculo: 'proprietario',
    });
    assert.equal(vinculo.status, 201);
    const acesso = await ctx.adminA.post(url(`/moradores/${morador.id}/portal`));
    const session = await signIn(SLUG, morador.email, acesso.body.data.senha_temporaria);
    const troca = await session.agent
      .post(`/api/v1/portal/${SLUG}/senha`)
      .set('X-CSRF-Token', session.csrf)
      .send({ senha_atual: acesso.body.data.senha_temporaria, nova_senha: NEW_PASSWORD });
    assert.equal(troca.status, 204);
  });

  for (const [slug, perfil] of [
    ['residencial-aurora', 'morador'],
    ['business-tower', 'colaborador'],
    ['urban-life', 'morador'],
    ['urban-life', 'colaborador'],
  ]) {
    it(`encerra a demonstração ${slug} como ${perfil} e preserva a de outro visitante`, async () => {
      const demo = await openPortalDemo(slug, perfil);
      const other = await openPortalDemo(slug, perfil);
      const response = await demo.endDemo();
      assert.equal(response.status, 204);
      assert.match(response.headers['set-cookie'].join(';'), /condosync_portal_sid=;/);
      assert.equal(await condominioExists(demo.slug), false);
      await assertEnded(demo);
      assert.equal((await demo.agent.get(`/api/v1/publico/condominios/${demo.slug}`)).status, 404);
      await assertActive(other);
      assert.equal((await other.endDemo()).status, 204);
    });
  }

  it('recusa encerrar a demonstração sem CSRF ou com token incorreto', async () => {
    const demo = await openPortalDemo();
    const other = await openPortalDemo();
    assert.equal((await demo.endDemo(null)).status, 403);
    assert.equal((await demo.endDemo(other.csrf)).status, 403);
    assert.equal(await condominioExists(demo.slug), true);
    await assertActive(demo);
    assert.equal((await demo.endDemo()).status, 204);
    assert.equal((await other.endDemo()).status, 204);
  });

  it('não remove a cópia quando a sessão demonstrativa expirou', async () => {
    const demo = await openPortalDemo();
    await expireSessions(demo.slug);
    assert.equal((await demo.endDemo()).status, 403);
    assert.equal(await condominioExists(demo.slug), true);
    await assertEnded(demo);
    assert.equal((await demo.agent.get(`/blog/${demo.slug}`)).status, 404);
  });

  it('com o painel ativo, encerra apenas a própria sessão e preserva outra conta da cópia', async () => {
    const agent = request.agent(app);
    assert.equal((await agent.post('/api/v1/demo/sessoes').send({})).status, 201);
    const demo = await openPortalDemo('business-tower', undefined, agent);
    const me = (await agent.get('/api/v1/auth/me')).body.data;
    const { id } = me.condominios.find((condominio) => condominio.slug === demo.slug);
    const active = (await demo.session()).body.data.conta.email;
    const people = await agent.get(tenantUrl(id, '/colaboradores?pageSize=50'));
    const person = people.body.data.find((item) => item.email && item.email !== active);
    const access = await agent
      .post(tenantUrl(id, `/colaboradores/${person.id}/portal`))
      .set('X-CSRF-Token', me.csrfToken);
    assert.equal(access.status, 200, JSON.stringify(access.body));
    const other = await signIn(demo.slug, person.email, access.body.data.senha_temporaria);
    assert.equal((await demo.endDemo()).status, 204);
    await assertEnded(demo);
    await assertActive(other);
    assert.equal(await condominioExists(demo.slug), true);
    assert.equal((await agent.get('/api/v1/auth/me')).status, 200);
    assert.equal((await agent.get(`/api/v1/publico/condominios/${demo.slug}`)).status, 200);
  });

  it('não permite que uma conta não demonstrativa use o encerramento da demonstração', async () => {
    const session = await signIn(SLUG, morador.email, NEW_PASSWORD);
    assert.equal((await session.endDemo()).status, 403);
    assert.equal(await condominioExists(SLUG), true);
    await assertActive(session);
    assert.equal((await session.logout()).status, 204);
  });

  it('recusa o logout sem CSRF e mantém a sessão válida', async () => {
    const session = await signIn(SLUG, morador.email, NEW_PASSWORD);
    assert.equal((await session.logout(null)).status, 403);
    assert.equal((await session.logout('token-incorreto')).status, 403);
    await assertActive(session);
    assert.equal((await session.logout()).status, 204);
    await assertEnded(session);
  });

  it('invalida o cookie encerrado e preserva a mesma conta em outro navegador', async () => {
    const agent = request.agent(app);
    const login = await agent
      .post(`/api/v1/portal/${SLUG}/login`)
      .send({ email: morador.email, senha: NEW_PASSWORD });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const session = portalClient(agent, SLUG, login.body.data.csrfToken);
    const other = await signIn(SLUG, morador.email, NEW_PASSWORD);
    assert.equal((await session.logout()).status, 204);
    const reused = await request(app).get(`/api/v1/portal/${SLUG}/participacoes`).set('Cookie', cookie);
    assert.equal(reused.status, 401);
    await assertActive(other);
    assert.equal((await other.logout()).status, 204);
  });

  it('token de uma sessão anterior não encerra a sessão atual do navegador', async () => {
    const first = await signIn(SLUG, morador.email, NEW_PASSWORD);
    const demo = await openPortalDemo('business-tower', undefined, first.agent);
    assert.equal((await first.logout()).status, 403);
    assert.equal((await first.session()).body.data, null);
    await assertActive(demo);
    assert.equal((await demo.endDemo()).status, 204);
  });

  it('novo login da mesma conta gera outro token e invalida a sessão anterior do navegador', async () => {
    const agent = request.agent(app);
    const login = await agent
      .post(`/api/v1/portal/${SLUG}/login`)
      .send({ email: morador.email, senha: NEW_PASSWORD });
    const oldCookie = login.headers['set-cookie'][0].split(';')[0];
    const first = portalClient(agent, SLUG, login.body.data.csrfToken);
    assert.equal((await first.session()).body.data.csrfToken, first.csrf);
    const second = await signIn(SLUG, morador.email, NEW_PASSWORD, agent);
    assert.notEqual(second.csrf, first.csrf);
    assert.equal((await second.session()).body.data.csrfToken, second.csrf);
    const reused = await request(app).get(`/api/v1/portal/${SLUG}/participacoes`).set('Cookie', oldCookie);
    assert.equal(reused.status, 401);
    assert.equal((await first.logout()).status, 403);
    await assertActive(second);
    assert.equal((await second.logout()).status, 204);
  });

  it('confirma o logout de uma sessão já expirada', async () => {
    const session = await signIn(SLUG, morador.email, NEW_PASSWORD);
    await expireSessions(SLUG);
    assert.equal((await session.logout()).status, 204);
    await assertEnded(session);
  });

  it('mantém independentes as sessões do painel e do portal', async () => {
    const agent = ctx.adminA.agent;
    const session = await signIn(SLUG, morador.email, NEW_PASSWORD, agent);
    assert.equal((await session.logout()).status, 204);
    assert.equal((await agent.get('/api/v1/auth/me')).status, 200);
    const again = await signIn(SLUG, morador.email, NEW_PASSWORD, agent);
    assert.equal((await ctx.adminA.post('/api/v1/auth/logout')).status, 204);
    assert.equal((await agent.get('/api/v1/auth/me')).status, 401);
    await assertActive(again);
  });

  it('mantém o portal não publicado restrito depois do logout', async () => {
    const session = await signIn(SLUG, morador.email, NEW_PASSWORD);
    await pool.query('update condominios set portal_publicado = false where slug = $1', [SLUG]);
    const portal = `/api/v1/publico/condominios/${SLUG}`;
    assert.equal((await session.agent.get(portal)).status, 200);
    assert.equal((await session.logout()).status, 204);
    assert.equal((await session.agent.get(portal)).status, 404);
  });
});
