import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { closePool, pool } from '../../src/config/database.js';
import { seedShowcase } from '../../db/seeds/index.js';
import { crudServices } from '../../src/routes/tenantRoutes.js';
import { CHARTS } from '../../src/services/chartService.js';
import { REPORTS } from '../../src/services/reportService.js';
import { createTestApp, insertAdmin, login, resetDatabase, tenantUrl } from '../helpers/context.js';

const app = createTestApp({ rateLimitMultiplier: 1000 });
const SEARCHES = ['a', 'Ã', "o'", '%', '_', 'zzzz-sem-resultado'];

after(closePool);

function sortKey(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return value;
  return String(value);
}

describe('catálogo completo sobre os dados demonstrativos', () => {
  let admin;
  let condominios;

  before(async () => {
    await resetDatabase();
    await seedShowcase(pool);
    await insertAdmin({ email: 'catalogo@example.com', papel: 'plataforma' });
    admin = await login(app, 'catalogo@example.com');
    const { rows } = await pool.query('select id, tipo, slug from condominios order by id');
    condominios = rows;
  });

  it('popula os três tipos de condomínio', () => {
    assert.deepEqual(condominios.map((row) => row.tipo).sort(), ['empresarial', 'misto', 'residencial']);
  });

  it('lista, busca, ordena e pagina todos os recursos sem erros', async () => {
    for (const condominio of condominios) {
      for (const [name, service] of Object.entries(crudServices)) {
        const base = tenantUrl(condominio.id, `/${name}`);
        const all = await admin.get(`${base}?ativo=todos&pageSize=100`);
        assert.equal(all.status, 200, `${name}: ${JSON.stringify(all.body)}`);
        const total = all.body.meta.total;

        for (const sort of Object.keys(service.def.sortColumns)) {
          for (const order of ['asc', 'desc']) {
            const response = await admin.get(`${base}?sort=${sort}&order=${order}&pageSize=100`);
            assert.equal(response.status, 200, `${condominio.slug}/${name} sort=${sort} ${order}`);
          }
        }

        for (const term of SEARCHES) {
          const response = await admin.get(`${base}?q=${encodeURIComponent(term)}`);
          assert.equal(response.status, 200, `${name} q=${term}`);
          assert.ok(response.body.meta.total <= total);
        }

        const empty = await admin.get(`${base}?q=zzzz-sem-resultado`);
        assert.equal(empty.body.data.length, 0);

        const first = await admin.get(`${base}?ativo=todos&pageSize=2&page=1`);
        const second = await admin.get(`${base}?ativo=todos&pageSize=2&page=2`);
        assert.equal(first.body.meta.total, total);
        assert.equal(first.body.meta.totalPages, Math.max(1, Math.ceil(total / 2)));
        const firstIds = new Set(first.body.data.map((row) => row.id));
        assert.ok(
          second.body.data.every((row) => !firstIds.has(row.id)),
          `${name}: páginas sobrepostas`
        );

        const beyond = await admin.get(`${base}?page=99999`);
        assert.equal(beyond.status, 200);
        assert.equal(beyond.body.data.length, 0);

        const ativos = await admin.get(`${base}?ativo=ativos&pageSize=100`);
        const inativos = await admin.get(`${base}?ativo=inativos&pageSize=100`);
        assert.equal(ativos.body.meta.total + inativos.body.meta.total, total, name);
        assert.ok(ativos.body.data.every((row) => row.ativo !== false));
        assert.ok(inativos.body.data.every((row) => row.ativo === false));

        if (all.body.data.length > 0) {
          const item = all.body.data[0];
          const detail = await admin.get(`${base}/${item.id}`);
          assert.equal(detail.status, item.ativo === false ? 404 : 200, `${name}/${item.id}`);
        }
      }
    }
  });

  it('ordena de forma estável e inverte a ordem com desc', async () => {
    const condominio = condominios.find((row) => row.tipo === 'misto');
    const base = tenantUrl(condominio.id, '/moradores');
    const asc = await admin.get(`${base}?sort=nome&order=asc&pageSize=100`);
    const desc = await admin.get(`${base}?sort=nome&order=desc&pageSize=100`);
    const ascNames = asc.body.data.map((row) => sortKey(row.nome));
    const descNames = desc.body.data.map((row) => sortKey(row.nome));
    assert.ok(ascNames.length > 1);
    const collator = new Intl.Collator('pt-BR', { sensitivity: 'base' });
    for (let index = 1; index < ascNames.length; index += 1) {
      assert.ok(
        collator.compare(ascNames[index - 1], ascNames[index]) <= 0,
        ascNames.slice(index - 1, index + 1)
      );
    }
    assert.equal(ascNames[0], descNames.at(-1));
  });

  it('gera dashboard, gráficos e relatórios dos três tipos', async () => {
    for (const condominio of condominios) {
      const dashboard = await admin.get(tenantUrl(condominio.id, '/dashboard'));
      assert.equal(dashboard.status, 200, condominio.slug);
      const enquetes = await admin.get(tenantUrl(condominio.id, '/enquetes?pageSize=1'));
      const enqueteId = enquetes.body.data[0].id;
      for (const chart of Object.keys(CHARTS)) {
        const query = chart === 'enquete' ? `?enquete_id=${enqueteId}` : '';
        const response = await admin.get(tenantUrl(condominio.id, `/graficos/${chart}${query}`));
        assert.equal(response.status, 200, `${condominio.slug} gráfico ${chart}`);
      }
      for (const report of Object.keys(REPORTS)) {
        const response = await admin
          .get(
            tenantUrl(
              condominio.id,
              `/relatorios/${report}.pdf${report.startsWith('enquete') ? `?enquete_id=${enqueteId}` : ''}`
            )
          )
          .buffer(true)
          .parse((res, callback) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => callback(null, Buffer.concat(chunks)));
          });
        assert.equal(response.status, 200, `${condominio.slug} relatório ${report}`);
        assert.equal(response.body.subarray(0, 5).toString(), '%PDF-');
      }
      const auditoria = await admin.get(tenantUrl(condominio.id, '/auditoria?pageSize=5'));
      assert.equal(auditoria.status, 200);
    }
  });

  it('mantém os indicadores do dashboard coerentes com as listagens', async () => {
    const totalOf = async (condominioId, path) =>
      (await admin.get(tenantUrl(condominioId, `${path}${path.includes('?') ? '&' : '?'}pageSize=1`))).body
        .meta.total;
    for (const condominio of condominios) {
      const kpis = (await admin.get(tenantUrl(condominio.id, '/dashboard'))).body.data.indicadores;
      assert.equal(
        kpis.moradores,
        await totalOf(condominio.id, '/moradores'),
        `${condominio.slug} moradores`
      );
      assert.equal(
        kpis.funcionarios,
        await totalOf(condominio.id, '/funcionarios'),
        `${condominio.slug} funcionários`
      );
      assert.equal(kpis.empresas, await totalOf(condominio.id, '/empresas'), `${condominio.slug} empresas`);
      assert.equal(kpis.equipes, await totalOf(condominio.id, '/equipes'), `${condominio.slug} equipes`);
      assert.equal(kpis.unidades, await totalOf(condominio.id, '/unidades'), `${condominio.slug} unidades`);
    }
  });

  it('atualiza os indicadores após cadastro e inativação', async () => {
    const condominio = condominios.find((row) => row.tipo === 'residencial');
    const url = (path) => tenantUrl(condominio.id, path);
    const before = (await admin.get(url('/dashboard'))).body.data.indicadores.moradores;
    const created = await admin.post(url('/moradores'), { nome: 'Morador Fictício do Catálogo' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal((await admin.get(url('/dashboard'))).body.data.indicadores.moradores, before + 1);
    const removed = await admin.delete(url(`/moradores/${created.body.data.id}`));
    assert.equal(removed.status, 200);
    assert.equal((await admin.get(url('/dashboard'))).body.data.indicadores.moradores, before);
    const restored = await admin.post(url(`/moradores/${created.body.data.id}/reativar`));
    assert.equal(restored.status, 200);
    assert.equal((await admin.get(url('/dashboard'))).body.data.indicadores.moradores, before + 1);
  });
});
