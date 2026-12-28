import { expect, test } from '@playwright/test';
import { collectErrors, endDemo, goTo, selectCondominio, startDemo } from './helpers.js';
import { hold, installResponseGate, release, waitUntilHeld } from './responseGate.js';

const HEADING = '#conteudo h1';
const SEARCH_DELAY = 300;

function currentAddress(page) {
  return page.evaluate(() => window.location.pathname + window.location.search);
}

function typeSearchAndLeave(page, term, target) {
  return page.evaluate(
    ([text, href]) => {
      const input = document.querySelector('#busca');
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const link = document.createElement('a');
      link.href = href;
      document.body.append(link);
      link.click();
      link.remove();
    },
    [term, target]
  );
}

test.describe('busca nas listagens ao trocar de página', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install();
    await installResponseGate(page);
    await startDemo(page);
    await selectCondominio(page, 'Residencial Aurora');
    await goTo(page, '/admin/moradores');
    await expect(page.locator(HEADING)).toHaveText('Moradores');
    await expect(page.locator('#conteudo tbody tr').first()).toBeVisible();
  });

  test.afterEach(async ({ page }) => {
    await endDemo(page);
  });

  for (const [target, heading] of [
    ['/admin/funcionarios', 'Funcionários'],
    ['/admin/agenda', 'Agenda de serviços'],
  ]) {
    test(`busca pendente não altera o endereço de ${target}`, async ({ page }) => {
      const errors = await collectErrors(page);
      const searches = [];
      page.on('request', (request) => {
        if (request.url().includes('q=Termo')) searches.push(request.url());
      });
      await typeSearchAndLeave(page, 'Termo pendente', target);
      await expect(page.locator(HEADING)).toHaveText(heading);
      const address = await currentAddress(page);
      expect(address).not.toContain('q=');
      await page.clock.runFor(SEARCH_DELAY);
      expect(await currentAddress(page)).toBe(address);
      expect(searches).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test('salvamento concluído depois da saída não altera o endereço da página nova', async ({ page }) => {
    const errors = await collectErrors(page);
    const record = '/moradores/\\d+$';
    await page.locator('#conteudo tbody tr').first().getByTitle('Editar').click();
    const modal = page.locator('.modal.show');
    await modal.locator('[name=nome]').fill('Morador Renomeado Fictício');
    await hold(page, record, 'PATCH');
    await modal.locator('.modal-footer button[type=submit]').click();
    await waitUntilHeld(page, record, 'PATCH');
    await goTo(page, '/admin/agenda');
    await expect(page.locator(HEADING)).toHaveText('Agenda de serviços');
    const address = await currentAddress(page);
    await release(page, record, 'PATCH');
    await expect(page.locator('#toasts')).toContainText('Alterações salvas');
    expect(await currentAddress(page)).toBe(address);
    expect(errors).toEqual([]);
  });

  test('busca concluída na própria página continua registrada no endereço', async ({ page }) => {
    await page.locator('#busca').fill('Termo sem resultado');
    await page.clock.runFor(SEARCH_DELAY);
    await expect(page).toHaveURL(/\/admin\/moradores\?.*q=Termo\+sem\+resultado/);
    await expect(page.locator('#conteudo .empty-state')).toBeVisible();
  });
});

test.describe('filtros com respostas fora de ordem', () => {
  test.beforeEach(async ({ page }) => {
    await installResponseGate(page);
    await startDemo(page);
    await selectCondominio(page, 'Residencial Aurora');
  });

  test.afterEach(async ({ page }) => {
    await endDemo(page);
  });

  async function openAgenda(page, { failFor } = {}) {
    await page.route(/\/servicos\?/, (route) =>
      route.fulfill({
        json: {
          data: [
            { id: 901, nome: 'Serviço A' },
            { id: 902, nome: 'Serviço B' },
          ],
        },
      })
    );
    await page.route(/\/agendamentos\?/, (route) => {
      const service = new URL(route.request().url()).searchParams.get('servico_id');
      if (failFor && service === failFor) {
        return route.fulfill({
          status: 500,
          json: { error: { code: 'ERRO_INTERNO', message: 'Falha simulada' } },
        });
      }
      const inicio = new Date().toISOString();
      const name = { 901: 'Serviço A', 902: 'Serviço B' }[service] ?? 'Todos';
      return route.fulfill({
        json: {
          data: [{ id: 1, servico_nome: name, inicio, fim: inicio, status: 'agendado', chamado_id: 1 }],
        },
      });
    });
    await goTo(page, '/admin/agenda');
    await expect(page.locator('#agenda-servico option')).toHaveCount(3);
    await expect(page.locator('#conteudo .calendar button.calendar-event')).toContainText(['Todos']);
  }

  async function expectOnlyServiceB(page) {
    const events = await page.locator('#conteudo .calendar button.calendar-event').allTextContents();
    expect(events).toEqual([expect.stringContaining('Serviço B')]);
    expect(await page.locator('#conteudo .list-compact .fw-semibold').allTextContents()).toEqual([
      'Serviço B',
    ]);
    await expect(page.locator('#conteudo .alert-danger')).toHaveCount(0);
    await expect(page.locator('#agenda-servico')).toHaveValue('902');
  }

  for (const [name, options] of [
    ['resposta', {}],
    ['erro', { failFor: '901' }],
  ]) {
    test(`agenda: ${name} do filtro anterior não substitui o filtro atual`, async ({ page }) => {
      const previous = 'servico_id=901';
      await openAgenda(page, options);
      await hold(page, previous);
      await page.locator('#agenda-servico').selectOption('901');
      await waitUntilHeld(page, previous);
      await page.locator('#agenda-servico').selectOption('902');
      await expect(page.locator('#conteudo .calendar button.calendar-event')).toContainText(['Serviço B']);
      await release(page, previous);
      await expectOnlyServiceB(page);
    });
  }

  test('agenda: resposta do mês anterior não substitui o mês exibido', async ({ page }) => {
    const pending = '/agendamentos\\?';
    await openAgenda(page);
    await hold(page, pending);
    await page.getByRole('button', { name: 'Próximo mês' }).click();
    await waitUntilHeld(page, pending);
    await page.getByRole('button', { name: 'Próximo mês' }).click();
    const calendar = page.locator('#conteudo .calendar');
    await expect(calendar).toBeVisible();
    const days = await calendar.textContent();
    const label = await calendar.getAttribute('aria-label');
    await release(page, pending);
    expect(await calendar.getAttribute('aria-label')).toBe(label);
    expect(await calendar.textContent()).toBe(days);
  });

  async function openAuditoria(page, { failFor } = {}) {
    await page.route(/\/auditoria\?/, (route) => {
      const entity = new URL(route.request().url()).searchParams.get('entidade') ?? 'todas';
      if (failFor && entity === failFor) {
        return route.fulfill({
          status: 500,
          json: { error: { code: 'ERRO_INTERNO', message: 'Falha simulada' } },
        });
      }
      return route.fulfill({
        json: {
          data: [
            { id: 1, criado_em: '2026-01-10T12:00:00.000Z', acao: 'criar', entidade: entity, registro_id: 1 },
          ],
          meta: { page: 1, totalPages: 1, total: entity === 'usuarios' ? 11 : 22 },
        },
      });
    });
    await goTo(page, '/admin/auditoria');
    await expect(page.locator('#conteudo td[data-label=Entidade]')).toHaveText('todas');
  }

  for (const [name, options] of [
    ['resposta', {}],
    ['erro', { failFor: 'usuarios' }],
  ]) {
    test(`auditoria: ${name} do filtro anterior não substitui o filtro atual`, async ({ page }) => {
      const previous = 'entidade=usuarios';
      await openAuditoria(page, options);
      await hold(page, previous);
      await page.locator('#aud-entidade').selectOption('usuarios');
      await waitUntilHeld(page, previous);
      await page.locator('#aud-entidade').selectOption('chamados');
      await expect(page.locator('#conteudo td[data-label=Entidade]')).toHaveText('chamados');
      await release(page, previous);
      expect(await page.locator('#conteudo td[data-label=Entidade]').allTextContents()).toEqual(['chamados']);
      await expect(page.locator('#conteudo .table-footer')).toContainText('22 registro(s)');
      await expect(page.locator('#conteudo .alert-danger')).toHaveCount(0);
      await expect(page.locator('#aud-entidade')).toHaveValue('chamados');
    });
  }
});
