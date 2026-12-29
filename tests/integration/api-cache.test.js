import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, pool } from '../../src/config/database.js';
import {
  buildTwoTenants,
  createBasics,
  createTestApp,
  insertAdmin,
  login,
  PASSWORD,
  tenantUrl,
  tinyPng,
} from '../helpers/context.js';

const app = createTestApp();
const PUBLIC_DOCUMENTS = ['/health', '/openapi.json', '/demo'];
const PUBLIC_PORTAL = '/api/v1/publico/condominios/condominio-alfa';
const PUBLIC_CACHE = 'public, max-age=60';

after(closePool);

function assertPrivate(response, label) {
  assert.match(response.headers['cache-control'] ?? '', /(^|, )no-store$/, `${label} (${response.status})`);
}

async function expectPrivate(call, status, label) {
  const response = await call;
  assert.equal(response.status, status, `${label}: ${JSON.stringify(response.body)}`);
  assertPrivate(response, label);
  return response;
}

describe('política de cache das respostas da API', () => {
  let ctx;
  let data;
  let spec;
  const url = (path) => tenantUrl(ctx.condoA, path);

  before(async () => {
    ctx = await buildTwoTenants(app);
    data = await createBasics(ctx.adminA, ctx.condoA);
    spec = (await request(app).get('/api/v1/openapi.json')).body;
  });

  function documentedGets() {
    return Object.entries(spec.paths)
      .filter(([, operations]) => operations.get)
      .map(([path]) => path.replace('/api/v1', ''))
      .filter((path) => !PUBLIC_DOCUMENTS.includes(path) && !path.startsWith('/publico'));
  }

  function concrete(path) {
    return `/api/v1${path
      .replace('{condominioId}', ctx.condoA)
      .replace('{slug}', 'condominio-alfa')
      .replace(/\{[^}]+\}/g, '1')}`;
  }

  it('nenhuma consulta privada documentada fica sem no-store, com ou sem autenticação', async () => {
    const paths = documentedGets();
    assert.ok(paths.length > 40, `apenas ${paths.length} rotas encontradas`);
    for (const client of [ctx.adminA.agent, ctx.platform.agent, request(app)]) {
      for (const path of paths) {
        assertPrivate(await client.get(concrete(path)), path);
      }
    }
  });

  it('protege as respostas do painel com dados pessoais', async () => {
    const { morador, funcionario } = data;
    for (const path of [
      '/moradores',
      `/moradores/${morador.id}`,
      `/moradores/${morador.id}/historico`,
      `/moradores/${morador.id}/portal`,
      `/funcionarios/${funcionario.id}`,
      '/visitas',
      '/chamados',
      '/auditoria',
      '/dashboard',
    ]) {
      await expectPrivate(ctx.adminA.get(url(path)), 200, path);
    }
    await expectPrivate(ctx.adminA.get('/api/v1/condominios'), 200, 'condomínios');
    await expectPrivate(ctx.platform.get('/api/v1/administradores'), 200, 'administradores');
  });

  it('protege as respostas de escrita', async () => {
    const created = await expectPrivate(
      ctx.adminA.post(url('/moradores'), { nome: 'Morador Cache', email: 'cache@example.com' }),
      201,
      'criação'
    );
    const path = url(`/moradores/${created.body.data.id}`);
    await expectPrivate(ctx.adminA.patch(path, { nome: 'Morador Cache Alterado' }), 200, 'alteração');
    await expectPrivate(ctx.adminA.delete(path), 200, 'inativação');
    const image = { buffer: await tinyPng(), name: 'foto.png', type: 'image/png' };
    await expectPrivate(
      ctx.adminA.upload(url('/arquivos'), { finalidade: 'noticia' }, image),
      201,
      'envio de imagem'
    );
  });

  it('protege autenticação e sessão do painel', async () => {
    await insertAdmin({ email: 'cache.admin@example.com', condominioIds: [ctx.condoA] });
    await expectPrivate(
      request(app).post('/api/v1/auth/login').send({ email: 'cache.admin@example.com', senha: PASSWORD }),
      200,
      'login'
    );
    await expectPrivate(
      request(app).post('/api/v1/auth/login').send({ email: 'cache.admin@example.com', senha: 'Errada2026' }),
      401,
      'login recusado'
    );
    const session = await login(app, 'cache.admin@example.com');
    await expectPrivate(session.get('/api/v1/auth/me'), 200, 'sessão');
    await expectPrivate(session.agent.post('/api/v1/auth/logout'), 403, 'logout sem CSRF');
    await expectPrivate(session.post('/api/v1/auth/logout'), 204, 'logout');
    await expectPrivate(session.get('/api/v1/auth/me'), 401, 'sessão encerrada');
  });

  it('protege a sessão, o histórico e a demonstração do portal', async () => {
    const agent = request.agent(app);
    const start = await expectPrivate(
      agent.post('/api/v1/demo/portal').send({ slug: 'business-tower' }),
      201,
      'início da demonstração'
    );
    const slug = start.body.data.redirecionar_para.split('/').pop();
    const session = await expectPrivate(agent.get(`/api/v1/portal/${slug}/sessao`), 200, 'sessão do portal');
    await expectPrivate(agent.get(`/api/v1/portal/${slug}/participacoes`), 200, 'histórico');
    await expectPrivate(agent.get(`/api/v1/publico/condominios/${slug}`), 200, 'cópia demonstrativa');
    const csrf = session.body.data.csrfToken;
    await expectPrivate(
      agent.delete('/api/v1/demo/portal').set('X-CSRF-Token', csrf),
      204,
      'fim da demonstração'
    );
    await expectPrivate(agent.get(`/api/v1/portal/${slug}/participacoes`), 401, 'histórico encerrado');
    await expectPrivate(request(app).get('/api/v1/demo/status'), 401, 'situação da demonstração');
  });

  it('protege respostas de limite de tentativas', async () => {
    const limited = createTestApp({ rateLimitMultiplier: 1 });
    let response;
    for (let index = 0; index < 6; index += 1) {
      response = await request(limited)
        .post('/api/v1/auth/login')
        .send({ email: 'limite@example.com', senha: 'Errada2026' });
    }
    assert.equal(response.status, 429);
    assertPrivate(response, 'limite');
  });

  it('protege a pré-visualização e a recusa de portais não publicados', async () => {
    await pool.query('update condominios set portal_publicado = false where id = $1', [ctx.condoB]);
    for (const path of ['', '/sobre', '/noticias', '/eventos', '/enquetes']) {
      const target = `/api/v1/publico/condominios/condominio-beta${path}`;
      const preview = await expectPrivate(ctx.adminB.get(target), 200, `pré-visualização ${path}`);
      assert.equal(preview.headers['cache-control'], 'private, no-store');
      await expectPrivate(request(app).get(target), 404, `recusa ${path}`);
    }
  });

  it('preserva o cache do conteúdo público, inclusive para quem está autenticado', async () => {
    for (const client of [request(app), ctx.adminA.agent]) {
      for (const path of [
        '/api/v1/publico/condominios',
        PUBLIC_PORTAL,
        `${PUBLIC_PORTAL}/sobre`,
        `${PUBLIC_PORTAL}/noticias`,
        `${PUBLIC_PORTAL}/eventos`,
        `${PUBLIC_PORTAL}/enquetes`,
      ]) {
        const response = await client.get(path);
        assert.equal(response.status, 200, path);
        assert.equal(response.headers['cache-control'], PUBLIC_CACHE, path);
      }
    }
  });

  it('preserva documentos públicos, mapa do site, imagens e arquivos estáticos', async () => {
    for (const path of PUBLIC_DOCUMENTS) {
      const response = await request(app).get(`/api/v1${path}`);
      assert.equal(response.status, 200, path);
      assert.equal(response.headers['cache-control'], undefined, path);
      assert.ok(response.headers.etag, path);
    }
    const upload = await ctx.adminA.upload(
      url('/arquivos'),
      { finalidade: 'noticia' },
      { buffer: await tinyPng(), name: 'foto.png', type: 'image/png' }
    );
    assert.equal(upload.status, 201);
    for (const [path, expected] of [
      [`/media/${upload.body.data.id}`, 'public, max-age=86400'],
      ['/sitemap.xml', 'public, max-age=3600'],
      ['/assets/css/tokens.css', 'public, max-age=0'],
      ['/blog/js/portal.js', 'public, max-age=0'],
    ]) {
      const response = await request(app).get(path);
      assert.equal(response.status, 200, path);
      assert.equal(response.headers['cache-control'], expected, path);
    }
  });
});
