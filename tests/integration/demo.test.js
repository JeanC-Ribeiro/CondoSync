import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, pool } from '../../src/config/database.js';
import { cleanupExpiredDemos } from '../../src/services/demoService.js';
import {
  createTestApp,
  insertAdmin,
  insertCondominio,
  login,
  resetDatabase,
  tenantUrl,
  tinyPng,
} from '../helpers/context.js';

const app = createTestApp();

after(closePool);

async function startDemo() {
  const agent = request.agent(app);
  const start = await agent.post('/api/v1/demo/sessoes').set('Origin', 'http://localhost:3001').send({});
  assert.equal(start.status, 201);
  const me = await agent.get('/api/v1/auth/me');
  assert.equal(me.status, 200);
  const csrf = me.body.data.csrfToken;
  return {
    agent,
    me: me.body.data,
    get: (url) => agent.get(url),
    post: (url, body = {}) => agent.post(url).set('X-CSRF-Token', csrf).send(body),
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

describe('ambiente demonstrativo', () => {
  let realCondo;
  let platform;

  before(async () => {
    await resetDatabase();
    realCondo = await insertCondominio({ nome: 'Condomínio Real', slug: 'condominio-real' });
    await insertAdmin({ email: 'plataforma@example.com', papel: 'plataforma' });
    platform = await login(app, 'plataforma@example.com');
  });

  it('cria sessão com condomínios próprios e cookie seguro', async () => {
    const demo = await startDemo();
    assert.equal(demo.me.admin.demo, true);
    assert.match(demo.me.admin.email, /@demo\.condosync\.invalid$/);
    assert.ok(demo.me.condominios.every((condominio) => /-demo-/.test(condominio.slug)));
    assert.ok(demo.me.condominios.length >= 1);
    assert.ok(demo.me.condominios.every((condominio) => condominio.id !== realCondo));
    const status = await demo.get('/api/v1/demo/status');
    assert.equal(status.status, 200);
    assert.ok(new Date(status.body.data.expira_em) > new Date());
  });

  it('isola cada visitante dos demais e dos condomínios reais', async () => {
    const first = await startDemo();
    const second = await startDemo();
    const foreign = first.me.condominios[0].id;
    assert.equal((await second.get(tenantUrl(foreign, '/moradores'))).status, 403);
    assert.equal((await first.get(tenantUrl(realCondo, '/moradores'))).status, 403);
    const listing = await first.get('/api/v1/condominios');
    assert.ok(listing.body.data.every((condominio) => condominio.id !== realCondo));
  });

  it('oculta condomínios demonstrativos da administração da plataforma e do portal público', async () => {
    const demo = await startDemo();
    const demoCondo = demo.me.condominios[0];
    const listing = await platform.get('/api/v1/condominios?pageSize=100');
    assert.ok(listing.body.data.every((condominio) => condominio.id !== demoCondo.id));
    assert.equal((await platform.get(tenantUrl(demoCondo.id, '/moradores'))).status, 404);
    const portals = await request(app).get('/api/v1/publico/condominios');
    assert.ok(portals.body.data.every((portal) => portal.slug !== demoCondo.slug));
  });

  it('impede alteração de senha e criação de condomínios na demonstração', async () => {
    const demo = await startDemo();
    const password = await demo.post('/api/v1/auth/senha', { senha_atual: 'x', nova_senha: 'NovaSenha2026' });
    assert.equal(password.status, 403);
    const condo = await demo.post('/api/v1/condominios', {
      nome: 'Novo',
      slug: 'novo-condo',
      tipo: 'residencial',
    });
    assert.equal(condo.status, 403);
  });

  it('aplica a cota de novos registros e a cota de uploads', async () => {
    const demo = await startDemo();
    const condoId = demo.me.condominios[0].id;
    const statuses = [];
    for (let index = 0; index < 6; index += 1) {
      const response = await demo.post(tenantUrl(condoId, '/funcionarios'), {
        nome: `Funcionário Demo ${index}`,
        cargo: 'Apoio',
      });
      statuses.push(response.status);
    }
    assert.deepEqual(statuses.slice(0, 5), [201, 201, 201, 201, 201]);
    assert.equal(statuses[5], 429);
    const image = { buffer: await tinyPng(), name: 'foto.png', type: 'image/png' };
    const uploads = [];
    for (let index = 0; index < 3; index += 1) {
      uploads.push(
        (await demo.upload(tenantUrl(condoId, '/arquivos'), { finalidade: 'noticia' }, image)).status
      );
    }
    assert.deepEqual(uploads, [201, 201, 429]);
  });

  it('restaura os dados originais e zera as cotas', async () => {
    const demo = await startDemo();
    const condoId = demo.me.condominios[0].id;
    const before = await demo.get(tenantUrl(condoId, '/funcionarios?pageSize=1'));
    await demo.post(tenantUrl(condoId, '/funcionarios'), { nome: 'Registro Temporário', cargo: 'Apoio' });
    assert.equal((await demo.post('/api/v1/demo/restaurar')).status, 204);
    const me = await demo.get('/api/v1/auth/me');
    const baseSlug = demo.me.condominios[0].slug.split('-demo-')[0];
    const restoredId = me.body.data.condominios.find((condominio) =>
      condominio.slug.startsWith(`${baseSlug}-demo-`)
    ).id;
    const after = await demo.get(
      tenantUrl(restoredId, '/funcionarios?pageSize=1&q=Registro%20Tempor%C3%A1rio')
    );
    assert.equal(after.body.meta.total, 0);
    const count = await demo.get(tenantUrl(restoredId, '/funcionarios?pageSize=1'));
    assert.equal(count.body.meta.total, before.body.meta.total);
    const status = await demo.get('/api/v1/demo/status');
    assert.equal(status.body.data.criacoes, 0);
  });

  it('encerra a sessão e remove todos os dados do visitante', async () => {
    const demo = await startDemo();
    const ids = demo.me.condominios.map((condominio) => condominio.id);
    assert.equal((await demo.delete('/api/v1/demo/sessoes')).status, 204);
    assert.equal((await demo.get('/api/v1/auth/me')).status, 401);
    const { rows } = await pool.query(
      'select count(*)::int as total from condominios where id = any($1::bigint[])',
      [ids]
    );
    assert.equal(rows[0].total, 0);
  });

  it('remove sessões demonstrativas expiradas na limpeza', async () => {
    const demo = await startDemo();
    const ids = demo.me.condominios.map((condominio) => condominio.id);
    await pool.query(
      `update demo_sessoes set expira_em = now() - interval '1 minute'
        where id = (select demo_sessao_id from condominios where id = $1)`,
      [ids[0]]
    );
    const result = await cleanupExpiredDemos();
    assert.ok(result.demos >= 1);
    const { rows } = await pool.query(
      'select count(*)::int as total from condominios where id = any($1::bigint[])',
      [ids]
    );
    assert.equal(rows[0].total, 0);
    assert.equal((await demo.get('/api/v1/auth/me')).status, 401);
  });

  it('não permite usar operações de demonstração fora dela', async () => {
    assert.equal((await platform.post('/api/v1/demo/restaurar')).status, 403);
  });

  async function startPortalDemo(perfil, slug = 'residencial-aurora') {
    const agent = request.agent(app);
    const start = await agent
      .post('/api/v1/demo/portal')
      .set('Origin', 'http://localhost:3001')
      .send({ slug, perfil });
    assert.equal(start.status, 201, JSON.stringify(start.body));
    const demoSlug = start.body.data.redirecionar_para.split('/').pop();
    const sessao = await agent.get(`/api/v1/portal/${demoSlug}/sessao`);
    assert.equal(sessao.status, 200);
    const csrf = sessao.body.data.csrfToken;
    return {
      agent,
      demoSlug,
      sessao: sessao.body.data,
      get: (path) => agent.get(`/api/v1/portal/${demoSlug}${path}`),
      post: (path, body = {}) =>
        agent.post(`/api/v1/portal/${demoSlug}${path}`).set('X-CSRF-Token', csrf).send(body),
    };
  }

  it('permite experimentar o portal como morador e votar apenas na cópia isolada', async () => {
    const realPoll = await pool.query(
      `insert into enquetes (condominio_id, pergunta, inicio, fim, status, publica)
       values ($1, 'Enquete real?', now() - interval '1 hour', now() + interval '1 day', 'publicada', true) returning id`,
      [realCondo]
    );
    const demo = await startPortalDemo('morador');
    assert.match(demo.demoSlug, /^residencial-aurora-demo-/);
    assert.equal(demo.sessao.conta.demo, true);
    assert.deepEqual(demo.sessao.conta.perfis, ['morador']);
    assert.equal(demo.sessao.conta.troca_senha_obrigatoria, false);
    const portal = await demo.agent.get(`/api/v1/publico/condominios/${demo.demoSlug}/enquetes`);
    assert.equal(portal.status, 200);
    const aberta = portal.body.data.find(
      (enquete) => enquete.situacao === 'aberta' && enquete.publico_elegivel !== 'colaboradores'
    );
    assert.ok(aberta, 'a demonstração deve ter uma enquete aberta para moradores');
    const participacao = await demo.get(`/enquetes/${aberta.id}/participacao`);
    assert.equal(participacao.body.data.pode_votar, true);
    const voto = await demo.post(`/enquetes/${aberta.id}/votos`, { opcao_id: aberta.opcoes[0].id });
    assert.equal(voto.status, 201);
    assert.equal(
      (await demo.post(`/enquetes/${aberta.id}/votos`, { opcao_id: aberta.opcoes[0].id })).status,
      409
    );
    assert.equal((await demo.post('/senha', { senha_atual: 'x', nova_senha: 'OutraSenha2026' })).status, 422);
    const outro = await startPortalDemo('morador');
    assert.notEqual(outro.demoSlug, demo.demoSlug);
    const alheio = await outro.agent.get(`/api/v1/portal/${demo.demoSlug}/sessao`);
    assert.equal(alheio.body.data, null);
    const anonimo = await request(app).get(`/api/v1/publico/condominios/${demo.demoSlug}`);
    assert.equal(anonimo.status, 404);
    const votosReais = await pool.query(
      'select count(*)::int as total from enquete_votos where enquete_id = $1',
      [realPoll.rows[0].id]
    );
    assert.equal(votosReais.rows[0].total, 0);
    const portalLogin = await request(app)
      .post(`/api/v1/portal/${demo.demoSlug}/login`)
      .send({ email: 'qualquer@example.com', senha: 'SenhaQualquer2026' });
    assert.equal(portalLogin.status, 401);
    const fim = await demo.agent.delete('/api/v1/demo/portal').set('X-CSRF-Token', demo.sessao.csrfToken);
    assert.equal(fim.status, 204);
    const restante = await pool.query('select count(*)::int as total from condominios where slug = $1', [
      demo.demoSlug,
    ]);
    assert.equal(restante.rows[0].total, 0);
  });

  it('oferece a experiência de colaborador no condomínio empresarial', async () => {
    const demo = await startPortalDemo(undefined, 'business-tower');
    assert.deepEqual(demo.sessao.conta.perfis, ['colaborador']);
    assert.equal((await demo.agent.get('/api/v1/auth/me')).status, 401);
    const invalido = await request(app)
      .post('/api/v1/demo/portal')
      .set('Origin', 'http://localhost:3001')
      .send({ slug: 'condominio-real' });
    assert.equal(invalido.status, 400);
  });
});
