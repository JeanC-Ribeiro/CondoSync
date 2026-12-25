import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool } from '../../src/config/database.js';
import { REPORTS } from '../../src/services/reportService.js';
import { buildTwoTenants, createBasics, createTestApp, tenantUrl } from '../helpers/context.js';

const app = createTestApp();

after(closePool);

function binary(req) {
  return req.buffer(true).parse((res, callback) => {
    const chunks = [];
    res.on('data', (chunk) => chunks.push(chunk));
    res.on('end', () => callback(null, Buffer.concat(chunks)));
  });
}

describe('sistema, cabeçalhos e documentação', () => {
  it('responde ao health check verificando o banco', async () => {
    const response = await request(app).get('/api/v1/health');
    assert.equal(response.status, 200);
    assert.equal(response.body.banco, 'ok');
  });

  it('envia cabeçalhos de segurança e CSP estrita', async () => {
    const response = await request(app).get('/');
    const csp = response.headers['content-security-policy'];
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(response.headers['x-content-type-options'], 'nosniff');
    assert.ok(response.headers['referrer-policy']);
    assert.ok(response.headers['permissions-policy']);
    assert.equal(response.headers['x-powered-by'], undefined);
  });

  it('retorna 404 em JSON para a API e em HTML para páginas', async () => {
    const api = await request(app).get('/api/v1/inexistente');
    assert.equal(api.status, 404);
    assert.equal(api.body.error.code, 'rota_inexistente');
    const page = await request(app).get('/pagina-inexistente');
    assert.equal(page.status, 404);
    assert.match(page.headers['content-type'], /text\/html/);
  });

  it('não expõe arquivos sensíveis do projeto', async () => {
    for (const path of [
      '/.env',
      '/package.json',
      '/src/app.js',
      '/assets/../.env',
      '/vendor/bootstrap/../../package.json',
    ]) {
      const response = await request(app).get(path);
      assert.notEqual(response.status, 200, path);
    }
  });

  it('publica especificação OpenAPI 3.1 coerente com os recursos', async () => {
    const response = await request(app).get('/api/v1/openapi.json');
    assert.equal(response.status, 200);
    assert.equal(response.body.openapi, '3.1.0');
    const paths = Object.keys(response.body.paths);
    for (const expected of [
      '/auth/login',
      '/condominios/{condominioId}/moradores',
      '/condominios/{condominioId}/chamados/{id}/status',
      '/demo/sessoes',
      '/portal/{slug}/enquetes/{enqueteId}/votos',
      '/condominios/{condominioId}/moradores/{id}/portal',
    ]) {
      assert.ok(paths.includes(expected), expected);
    }
    assert.equal(JSON.stringify(response.body).includes('senha_hash'), false);
    const undeclared = Object.entries(response.body.paths).flatMap(([path, operations]) =>
      Object.values(operations).flatMap((operation) => {
        const declared = (operation.parameters ?? []).map((parameter) => parameter.name);
        return [...path.matchAll(/\{(\w+)\}/g)]
          .map((match) => match[1])
          .filter((name) => !declared.includes(name))
          .map((name) => `${path} → ${name}`);
      })
    );
    assert.deepEqual(undeclared, []);
  });
});

describe('gráficos e relatórios', () => {
  let ctx;

  before(async () => {
    ctx = await buildTwoTenants(app);
    await createBasics(ctx.adminA, ctx.condoA);
  });

  it('gera séries dos gráficos a partir dos dados do condomínio', async () => {
    for (const nome of [
      'visitas-semana',
      'chamados-status',
      'servicos-agendados',
      'atividades-setor',
      'ocupacao',
    ]) {
      const response = await ctx.adminA.get(tenantUrl(ctx.condoA, `/graficos/${nome}`));
      assert.equal(response.status, 200, nome);
      assert.ok(Array.isArray(response.body.data), nome);
    }
    const semanas = await ctx.adminA.get(tenantUrl(ctx.condoA, '/graficos/visitas-semana'));
    assert.ok(semanas.body.data.length >= 4);
    assert.ok(
      semanas.body.data.every(
        (item) => /^\d{4}-\d{2}-\d{2}$/.test(item.semana) && Number.isInteger(item.total)
      )
    );
    assert.equal((await ctx.adminA.get(tenantUrl(ctx.condoA, '/graficos/inexistente'))).status, 404);
    assert.equal(
      (await ctx.adminA.get(tenantUrl(ctx.condoA, '/graficos/visitas-semana?periodo_de=2026-99-01'))).status,
      400
    );
  });

  it('gera PDFs válidos para todos os relatórios sem parâmetros obrigatórios', async () => {
    for (const nome of Object.keys(REPORTS).filter((item) => item !== 'enquete-resultados')) {
      const response = await binary(ctx.adminA.get(tenantUrl(ctx.condoA, `/relatorios/${nome}.pdf`)));
      assert.equal(response.status, 200, nome);
      assert.equal(response.headers['content-type'], 'application/pdf');
      assert.match(response.headers['content-disposition'], /attachment; filename="[a-z0-9-]+\.pdf"/);
      assert.equal(response.body.subarray(0, 5).toString(), '%PDF-');
    }
    assert.equal((await ctx.adminA.get(tenantUrl(ctx.condoA, '/relatorios/inexistente.pdf'))).status, 404);
  });

  it('exige enquete do próprio condomínio no relatório de resultado', async () => {
    const response = await ctx.adminA.get(
      tenantUrl(ctx.condoA, '/relatorios/enquete-resultados.pdf?enquete_id=999')
    );
    assert.ok([400, 404].includes(response.status));
  });

  it('calcula o dashboard apenas com dados do condomínio', async () => {
    const response = await ctx.adminA.get(tenantUrl(ctx.condoA, '/dashboard'));
    assert.equal(response.status, 200);
    const other = await ctx.adminB.get(tenantUrl(ctx.condoB, '/dashboard'));
    assert.equal(other.status, 200);
    assert.notDeepEqual(response.body.data, other.body.data);
  });
});
