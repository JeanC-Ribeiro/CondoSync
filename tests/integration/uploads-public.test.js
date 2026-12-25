import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, pool } from '../../src/config/database.js';
import { buildTwoTenants, createBasics, createTestApp, tenantUrl, tinyPng } from '../helpers/context.js';

const app = createTestApp();

after(closePool);

describe('uploads de imagens', () => {
  let ctx;

  before(async () => {
    ctx = await buildTwoTenants(app);
  });

  const upload = (finalidade, file) =>
    ctx.adminA.upload(tenantUrl(ctx.condoA, '/arquivos'), { finalidade }, file);

  it('converte imagens válidas para WebP e respeita a visibilidade', async () => {
    const png = await tinyPng();
    const publico = await upload('noticia', { buffer: png, name: 'capa.png', type: 'image/png' });
    assert.equal(publico.status, 201);
    assert.equal(publico.body.data.visibilidade, 'publico');
    const media = await request(app).get(publico.body.data.url);
    assert.equal(media.status, 200);
    assert.equal(media.headers['content-type'], 'image/webp');
    assert.equal(media.headers['x-content-type-options'], 'nosniff');
    const privado = await upload('foto', { buffer: png, name: 'foto.png', type: 'image/png' });
    assert.equal(privado.body.data.visibilidade, 'privado');
    assert.equal((await request(app).get(privado.body.data.url)).status, 404);
    assert.equal((await ctx.adminB.get(privado.body.data.url)).status, 404);
    assert.equal((await ctx.adminA.get(privado.body.data.url)).status, 200);
  });

  it('rejeita conteúdo que não é imagem mesmo com extensão e MIME de imagem', async () => {
    const fake = Buffer.from('<?php echo "x"; ?>');
    const response = await upload('noticia', { buffer: fake, name: 'imagem.png', type: 'image/png' });
    assert.equal(response.status, 400);
  });

  it('rejeita tipos e extensões não permitidos', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    assert.equal(
      (await upload('noticia', { buffer: svg, name: 'logo.svg', type: 'image/svg+xml' })).status,
      400
    );
    const gif = Buffer.from('GIF89a');
    assert.equal((await upload('noticia', { buffer: gif, name: 'anim.gif', type: 'image/gif' })).status, 400);
  });

  it('rejeita finalidade inválida e arquivo acima do limite', async () => {
    const png = await tinyPng();
    assert.equal((await upload('executavel', { buffer: png, name: 'x.png', type: 'image/png' })).status, 400);
    const big = Buffer.alloc(3 * 1024 * 1024 + 10, 1);
    const response = await upload('noticia', { buffer: big, name: 'grande.png', type: 'image/png' });
    assert.equal(response.status, 413);
  });

  it('impede usar imagem de outro condomínio em notícias', async () => {
    const png = await tinyPng();
    const alheia = await ctx.adminB.upload(
      tenantUrl(ctx.condoB, '/arquivos'),
      { finalidade: 'noticia' },
      { buffer: png, name: 'b.png', type: 'image/png' }
    );
    const response = await ctx.adminA.post(tenantUrl(ctx.condoA, '/noticias'), {
      titulo: 'Notícia com imagem alheia',
      conteudo: 'Conteúdo da notícia fictícia para validação.',
      categoria: 'comunicado',
      status: 'rascunho',
      imagem_arquivo_id: alheia.body.data.id,
    });
    assert.equal(response.status, 422);
  });
});

describe('portal público', () => {
  let ctx;
  let data;

  before(async () => {
    ctx = await buildTwoTenants(app);
    data = await createBasics(ctx.adminA, ctx.condoA);
    const base = {
      conteudo: 'Conteúdo fictício suficientemente longo para a notícia.',
      categoria: 'comunicado',
    };
    await ctx.adminA.post(tenantUrl(ctx.condoA, '/noticias'), {
      ...base,
      titulo: 'Notícia publicada',
      status: 'publicado',
    });
    await ctx.adminA.post(tenantUrl(ctx.condoA, '/noticias'), {
      ...base,
      titulo: 'Notícia em rascunho',
      status: 'rascunho',
    });
    await ctx.adminA.post(tenantUrl(ctx.condoA, '/eventos'), {
      titulo: 'Evento interno',
      descricao: 'Evento apenas para administração.',
      zona_id: data.zona.id,
      inicio: new Date(Date.now() + 86400000).toISOString(),
      publico: false,
    });
    await pool.query('update condominios set portal_publicado = false where id = $1', [ctx.condoB]);
  });

  it('expõe somente conteúdo publicado e público', async () => {
    const news = await request(app).get('/api/v1/publico/condominios/condominio-alfa/noticias');
    assert.equal(news.status, 200);
    assert.deepEqual(
      news.body.data.map((item) => item.titulo),
      ['Notícia publicada']
    );
    const events = await request(app).get('/api/v1/publico/condominios/condominio-alfa/eventos');
    assert.equal(events.body.data.length, 0);
    const draft = await request(app).get(
      '/api/v1/publico/condominios/condominio-alfa/noticias/noticia-em-rascunho'
    );
    assert.equal(draft.status, 404);
  });

  it('não revela dados pessoais nem identificadores internos sensíveis', async () => {
    const home = await request(app).get('/api/v1/publico/condominios/condominio-alfa');
    const body = JSON.stringify(home.body);
    assert.equal(body.includes(data.morador.documento), false);
    assert.equal(body.includes(data.morador.email), false);
    assert.equal(body.includes('senha'), false);
    assert.equal(body.includes('admin.a@example.com'), false);
  });

  it('oculta portais não publicados', async () => {
    assert.equal((await request(app).get('/api/v1/publico/condominios/condominio-beta')).status, 404);
    const list = await request(app).get('/api/v1/publico/condominios');
    assert.deepEqual(
      list.body.data.map((portal) => portal.slug),
      ['condominio-alfa']
    );
    assert.equal((await request(app).get('/blog/condominio-beta')).status, 404);
  });

  it('renderiza metadados de SEO escapados no servidor', async () => {
    await pool.query(`update condominios set nome = $2 where id = $1`, [
      ctx.condoA,
      'Alfa <script>alert(1)</script>',
    ]);
    const page = await request(app).get('/blog/condominio-alfa');
    assert.equal(page.status, 200);
    assert.match(page.text, /<link rel="canonical" href="[^"]*\/blog\/condominio-alfa"/);
    assert.equal(page.text.includes('<script>alert(1)</script>'), false);
    assert.ok(page.text.includes('&lt;script&gt;'));
  });

  it('é somente leitura', async () => {
    const response = await request(app)
      .post('/api/v1/publico/condominios/condominio-alfa/noticias')
      .send({ titulo: 'x' });
    assert.ok([403, 404, 405].includes(response.status));
  });
});
