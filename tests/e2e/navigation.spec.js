import { expect, test } from '@playwright/test';
import { collectErrors, endDemo, goTo, selectCondominio, startDemo } from './helpers.js';

const HEADING = '#conteudo h1';
const DASHBOARD = '/dashboard$';
const RELATORIOS = '/relatorios$';
const CONFIGURACOES = '/condominios/\\d+$';

async function installResponseGate(page) {
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    const held = [];
    const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));
    let rules = [];

    window.fetch = async (input, init = {}) => {
      const url = new URL(input instanceof Request ? input.url : input, window.location.origin);
      const method = init.method ?? 'GET';
      const rule = rules.find((item) => item.method === method && new RegExp(item.path).test(url.pathname));
      const response = await originalFetch(input, init);
      if (!rule) {
        return response;
      }
      rules = rules.filter((item) => item !== rule);
      const readJson = response.json.bind(response);
      let open;
      let finish;
      const opened = new Promise((resolve) => {
        open = resolve;
      });
      const consumed = new Promise((resolve) => {
        finish = resolve;
      });
      response.json = async () => {
        try {
          return await readJson();
        } finally {
          nextTask().then(finish);
        }
      };
      held.push({ key: rule.path, method, open, consumed });
      await opened;
      return response;
    };

    window.responseGate = {
      hold: (path, method) => rules.push({ path, method }),
      isHeld: (path, method) => held.some((item) => item.key === path && item.method === method),
      release: async (path, method) => {
        const index = held.findIndex((item) => item.key === path && item.method === method);
        const [entry] = held.splice(index, 1);
        entry.open();
        await entry.consumed;
      },
    };
  });
}

function hold(page, path, method = 'GET') {
  return page.evaluate(([target, verb]) => window.responseGate.hold(target, verb), [path, method]);
}

async function waitUntilHeld(page, path, method = 'GET') {
  await page.waitForFunction(([target, verb]) => window.responseGate.isHeld(target, verb), [path, method]);
}

function release(page, path, method = 'GET') {
  return page.evaluate(([target, verb]) => window.responseGate.release(target, verb), [path, method]);
}

async function expectMoradores(page) {
  expect(await page.locator(HEADING).allTextContents()).toEqual(['Moradores']);
  await expect(page).toHaveURL(/\/admin\/moradores/);
  await expect(page).toHaveTitle(/Moradores/);
  await expect(page.locator('#conteudo tbody tr').first()).toBeVisible();
  await expect(page.locator('#conteudo canvas')).toHaveCount(0);
}

test.describe('navegação do painel com respostas atrasadas', () => {
  test.beforeEach(async ({ page }) => {
    await installResponseGate(page);
    await startDemo(page);
    await selectCondominio(page, 'Residencial Aurora');
  });

  test.afterEach(async ({ page }) => {
    await endDemo(page);
  });

  for (const [name, path, response] of [
    ['dashboard', '/admin', DASHBOARD],
    ['relatórios', '/admin/relatorios', RELATORIOS],
    ['condomínio e portal', '/admin/condominio', CONFIGURACOES],
  ]) {
    test(`${name}: resposta atrasada não substitui a página aberta depois`, async ({ page }) => {
      const errors = await collectErrors(page);
      await hold(page, response);
      await goTo(page, path);
      await waitUntilHeld(page, response);
      await goTo(page, '/admin/moradores');
      await expect(page.locator(HEADING)).toHaveText('Moradores');
      await release(page, response);
      await expectMoradores(page);
      expect(errors).toEqual([]);
    });
  }

  test('erro atrasado do dashboard não substitui a página aberta depois', async ({ page }) => {
    await page.route(/\/dashboard$/, (route) =>
      route.fulfill({ status: 500, json: { error: { code: 'ERRO_INTERNO', message: 'Falha simulada' } } })
    );
    await hold(page, DASHBOARD);
    await goTo(page, '/admin');
    await waitUntilHeld(page, DASHBOARD);
    await goTo(page, '/admin/moradores');
    await expect(page.locator(HEADING)).toHaveText('Moradores');
    await release(page, DASHBOARD);
    await expectMoradores(page);
    await expect(page.locator('#conteudo .alert-danger')).toHaveCount(0);
  });

  test('navegação rápida mantém a última página com respostas fora de ordem', async ({ page }) => {
    const errors = await collectErrors(page);
    for (const [path, response] of [
      ['/admin', DASHBOARD],
      ['/admin/relatorios', RELATORIOS],
      ['/admin/condominio', CONFIGURACOES],
    ]) {
      await hold(page, response);
      await goTo(page, path);
      await waitUntilHeld(page, response);
    }
    await goTo(page, '/admin/moradores');
    await expect(page.locator(HEADING)).toHaveText('Moradores');
    for (const response of [CONFIGURACOES, DASHBOARD, RELATORIOS]) {
      await release(page, response);
      await expectMoradores(page);
    }
    expect(errors).toEqual([]);
  });

  test('troca de condomínio durante o carregamento mantém os dados do condomínio selecionado', async ({
    page,
  }) => {
    const errors = await collectErrors(page);
    const subtitle = page.locator('#conteudo .page-header p');
    await hold(page, DASHBOARD);
    await goTo(page, '/admin');
    await waitUntilHeld(page, DASHBOARD);
    await selectCondominio(page, 'Business Tower');
    await expect(subtitle).toContainText('Business Tower');
    await release(page, DASHBOARD);
    expect(await subtitle.allTextContents()).toEqual([expect.stringContaining('Business Tower')]);
    await expect(page.locator('#conteudo canvas').first()).toBeVisible();
    await expect(page.locator('#condo-select option:checked')).toContainText('Business Tower');
    expect(errors).toEqual([]);
  });

  test('salvamento atrasado do condomínio não substitui a página aberta depois', async ({ page }) => {
    const errors = await collectErrors(page);
    await goTo(page, '/admin/condominio');
    await expect(page.locator(HEADING)).toHaveText('Condomínio e portal');
    await page.locator('#conteudo').getByRole('button', { name: 'Editar' }).click();
    const modal = page.locator('.modal.show');
    await modal.locator('[name=portal_slogan]').fill('Slogan alterado no teste');
    await hold(page, CONFIGURACOES, 'PATCH');
    await modal.locator('.modal-footer button[type=submit]').click();
    await waitUntilHeld(page, CONFIGURACOES, 'PATCH');
    await goTo(page, '/admin/moradores');
    await expect(page.locator(HEADING)).toHaveText('Moradores');
    await release(page, CONFIGURACOES, 'PATCH');
    await expect(page.locator('#toasts')).toContainText('Dados do condomínio salvos');
    await expectMoradores(page);
    expect(errors).toEqual([]);
  });
});
