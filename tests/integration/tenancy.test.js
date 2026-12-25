import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, pool } from '../../src/config/database.js';
import { buildTwoTenants, createBasics, createTestApp, tenantUrl, tinyPng } from '../helpers/context.js';

const app = createTestApp();

after(closePool);

describe('isolamento multicondomínios', () => {
  let ctx;
  let dataA;
  let dataB;

  before(async () => {
    ctx = await buildTwoTenants(app);
    dataA = await createBasics(ctx.adminA, ctx.condoA);
    dataB = await createBasics(ctx.adminB, ctx.condoB);
  });

  it('permite ao administrador acessar o próprio condomínio', async () => {
    const response = await ctx.adminA.get(tenantUrl(ctx.condoA, '/moradores'));
    assert.equal(response.status, 200);
    assert.equal(response.body.data.length, 1);
  });

  it('bloqueia acesso ao condomínio sem vínculo (403)', async () => {
    const response = await ctx.adminA.get(tenantUrl(ctx.condoB, '/moradores'));
    assert.equal(response.status, 403);
  });

  it('impede leitura por manipulação de IDs entre condomínios (IDOR/BOLA)', async () => {
    const response = await ctx.adminA.get(tenantUrl(ctx.condoA, `/moradores/${dataB.morador.id}`));
    assert.equal(response.status, 404);
  });

  it('impede alteração e inativação cruzadas', async () => {
    const patch = await ctx.adminA.patch(tenantUrl(ctx.condoA, `/moradores/${dataB.morador.id}`), {
      nome: 'Invasor Fictício',
    });
    assert.equal(patch.status, 404);
    const del = await ctx.adminA.delete(tenantUrl(ctx.condoA, `/moradores/${dataB.morador.id}`));
    assert.equal(del.status, 404);
    const crossPatch = await ctx.adminA.patch(tenantUrl(ctx.condoB, `/moradores/${dataB.morador.id}`), {
      nome: 'Invasor Fictício',
    });
    assert.equal(crossPatch.status, 403);
    const { rows } = await pool.query('select nome, ativo from usuarios where id = $1', [dataB.morador.id]);
    assert.equal(rows[0].ativo, true);
    assert.notEqual(rows[0].nome, 'Invasor Fictício');
  });

  it('rejeita relacionamentos com registros de outro condomínio', async () => {
    const unidade = await ctx.adminA.post(tenantUrl(ctx.condoA, '/unidades'), {
      tipo: 'residencial',
      zona_id: dataB.zona.id,
      identificador: 'Apto Invasor',
    });
    assert.equal(unidade.status, 422);
    const chamado = await ctx.adminA.post(tenantUrl(ctx.condoA, '/chamados'), {
      usuario_id: dataB.morador.id,
      servico_id: dataA.servico.id,
      titulo: 'Chamado cruzado',
      descricao: 'Tentativa de relacionar morador de outro condomínio.',
    });
    assert.equal(chamado.status, 422);
    const vinculo = await ctx.adminA.post(tenantUrl(ctx.condoA, `/unidades/${dataA.unidade.id}/usuarios`), {
      usuario_id: dataB.morador.id,
    });
    assert.equal(vinculo.status, 422);
  });

  it('bloqueia no banco relacionamentos cruzados mesmo sem a camada de aplicação', async () => {
    await assert.rejects(
      pool.query(
        'insert into unidades (condominio_id, zona_id, tipo, identificador) values ($1, $2, $3, $4)',
        [ctx.condoA, dataB.zona.id, 'residencial', 'Apto Direto']
      ),
      (error) => error.code === '23503'
    );
  });

  it('ignora tentativa de trocar o condomínio pelo corpo da requisição', async () => {
    const response = await ctx.adminA.post(tenantUrl(ctx.condoA, '/zonas'), {
      tipo_zona_id: 4,
      nome: 'Piscina',
      condominio_id: ctx.condoB,
    });
    assert.equal(response.status, 400);
  });

  it('não vaza registros em buscas', async () => {
    const response = await ctx.adminA.get(
      tenantUrl(ctx.condoA, `/moradores?q=${encodeURIComponent('Fictício')}`)
    );
    assert.equal(response.status, 200);
    assert.ok(response.body.data.every((item) => item.id !== dataB.morador.id));
    const usuarios = await ctx.adminA.get(tenantUrl(ctx.condoA, '/usuarios?pageSize=100'));
    assert.ok(
      usuarios.body.data.every((item) => ![dataB.morador.id, dataB.funcionario.id].includes(item.id))
    );
  });

  it('não vaza dados em gráficos, dashboard e relatórios', async () => {
    await ctx.adminB.post(tenantUrl(ctx.condoB, '/chamados'), {
      usuario_id: dataB.morador.id,
      servico_id: dataB.servico.id,
      titulo: 'Chamado exclusivo do Beta',
      descricao: 'Este chamado pertence apenas ao condomínio Beta.',
    });
    const chart = await ctx.adminA.get(tenantUrl(ctx.condoA, '/graficos/chamados-status'));
    assert.equal(chart.status, 200);
    assert.equal(
      chart.body.data.reduce((sum, item) => sum + item.total, 0),
      0
    );
    const dashboard = await ctx.adminA.get(tenantUrl(ctx.condoA, '/dashboard'));
    assert.equal(dashboard.body.data.indicadores.chamados_abertos, 0);
    const crossChart = await ctx.adminA.get(tenantUrl(ctx.condoB, '/graficos/chamados-status'));
    assert.equal(crossChart.status, 403);
    const crossReport = await ctx.adminA.get(tenantUrl(ctx.condoB, '/relatorios/chamados-periodo.pdf'));
    assert.equal(crossReport.status, 403);
  });

  it('protege arquivos privados de outros condomínios e de visitantes anônimos', async () => {
    const upload = await ctx.adminB.upload(
      tenantUrl(ctx.condoB, '/arquivos'),
      { finalidade: 'foto' },
      {
        buffer: await tinyPng(),
        name: 'foto.png',
        type: 'image/png',
      }
    );
    assert.equal(upload.status, 201);
    assert.equal(upload.body.data.visibilidade, 'privado');
    const url = upload.body.data.url;
    assert.equal((await ctx.adminB.get(url)).status, 200);
    assert.equal((await ctx.adminA.get(url)).status, 404);
    assert.equal((await request(app).get(url)).status, 404);
    const meta = await ctx.adminA.get(tenantUrl(ctx.condoA, `/arquivos/${upload.body.data.id}`));
    assert.equal(meta.status, 404);
    const attach = await ctx.adminA.patch(tenantUrl(ctx.condoA, `/moradores/${dataA.morador.id}`), {
      foto_arquivo_id: upload.body.data.id,
    });
    assert.equal(attach.status, 422);
  });

  it('permite ao administrador geral acessar todos os condomínios não demonstrativos', async () => {
    assert.equal((await ctx.platform.get(tenantUrl(ctx.condoA, '/zonas'))).status, 200);
    assert.equal((await ctx.platform.get(tenantUrl(ctx.condoB, '/zonas'))).status, 200);
    assert.equal((await ctx.platform.get(tenantUrl(999999, '/zonas'))).status, 404);
  });

  it('impede administrador de condomínio de gerenciar plataforma e criar condomínios', async () => {
    assert.equal((await ctx.adminA.get('/api/v1/administradores')).status, 403);
    const create = await ctx.adminA.post('/api/v1/condominios', {
      nome: 'Novo Condomínio',
      tipo: 'residencial',
    });
    assert.equal(create.status, 403);
    const escalate = await ctx.adminA.patch(`/api/v1/condominios/${ctx.condoA}`, { slug: 'novo-slug' });
    assert.equal(escalate.status, 400);
    const own = await ctx.adminA.patch(`/api/v1/condominios/${ctx.condoA}`, {
      portal_slogan: 'Slogan atualizado',
    });
    assert.equal(own.status, 200);
  });

  it('bloqueia escrita em condomínio inativo e oculta-o do administrador', async () => {
    const inactivate = await ctx.platform.delete(`/api/v1/condominios/${ctx.condoB}`);
    assert.equal(inactivate.status, 200);
    const write = await ctx.adminB.post(tenantUrl(ctx.condoB, '/zonas'), { tipo_zona_id: 4, nome: 'Quadra' });
    assert.equal(write.status, 403);
    const me = await ctx.adminB.get('/api/v1/auth/me');
    assert.equal(me.body.data.condominios.length, 0);
    const reactivate = await ctx.platform.post(`/api/v1/condominios/${ctx.condoB}/reativar`);
    assert.equal(reactivate.status, 200);
  });
});
