import { expect, test } from '@playwright/test';
import {
  accountOf,
  closeTestDatabase,
  createPanelFixtures,
  PANEL_ADMINS,
  PANEL_PASSWORD,
  PORTAL_PASSWORD,
  removePanelFixtures,
} from './testDatabase.js';

const [ADMIN] = PANEL_ADMINS;
const SLUG = 'e2e-saida-misto';

test.use({ launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] } });

async function recordRestorations(page) {
  await page.addInitScript(() => {
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      const records = JSON.parse(sessionStorage.getItem('restauracoes') ?? '[]');
      records.push({
        path: window.location.pathname,
        visible: document.documentElement.checkVisibility(),
        renderedElements: [...document.querySelectorAll('body, body *')].filter(
          (element) => element.getClientRects().length > 0
        ).length,
      });
      sessionStorage.setItem('restauracoes', JSON.stringify(records));
    });
  });
}

function restorations(page) {
  return page.evaluate(() => JSON.parse(sessionStorage.getItem('restauracoes') ?? '[]'));
}

async function allowRestoration(page) {
  await page.route(/\/admin\/moradores$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'cache-control': 'no-cache' } });
  });
}

async function openPanel(page) {
  await page.goto('/admin/login');
  await page.locator('#login-form input[type="email"]').fill(ADMIN.email);
  await page.locator('#senha').fill(PANEL_PASSWORD);
  await page.locator('#login-submit').click();
  await page.waitForURL(/\/admin\/?$/);
  await page.goto('/admin/moradores');
  await expect(privatePerson(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
}

async function openAccount(page) {
  await page.goto(`/blog/${SLUG}`);
  await page.getByRole('link', { name: 'Entrar', exact: true }).click();
  await page.locator('#portal-email').fill(accountOf(SLUG, 'morador').email);
  await page.locator('#portal-senha').fill(PORTAL_PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(privatePerson(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
}

const privatePerson = (page) => page.getByText(accountOf(SLUG, 'morador').nome).first();

async function leave(page, path) {
  await page.evaluate((target) => window.location.assign(target), path);
  await page.waitForURL((url) => url.pathname === path);
  await page.waitForLoadState('networkidle');
}

async function traverse(page, direction) {
  await page.evaluate((step) => {
    setTimeout(() => window.history.go(step), 0);
  }, direction);
  await page.waitForTimeout(1500);
}

async function endInAnotherTab(page, sessionPath, logoutPath) {
  const session = await page.request.get(sessionPath).then((response) => response.json());
  const response = await page.request.post(logoutPath, {
    headers: { 'X-CSRF-Token': session.data.csrfToken },
  });
  expect(response.status()).toBe(204);
}

const endPanel = (page) => endInAnotherTab(page, '/api/v1/auth/me', '/api/v1/auth/logout');
const endPortal = (page) =>
  endInAnotherTab(page, `/api/v1/portal/${SLUG}/sessao`, `/api/v1/portal/${SLUG}/logout`);

async function expectHiddenRestoration(page) {
  const records = await restorations(page);
  expect(records.length).toBeGreaterThan(0);
  for (const record of records) {
    expect(record.visible).toBe(false);
    expect(record.renderedElements).toBe(0);
  }
}

test.describe('páginas privadas restauradas pelo navegador', () => {
  test.beforeAll(createPanelFixtures);

  test.beforeEach(async ({ page }) => {
    await recordRestorations(page);
  });

  test.afterAll(async () => {
    await removePanelFixtures();
    await closeTestDatabase();
  });

  test('painel: Voltar e Avançar após Sair levam ao login, sem dados privados', async ({ page }) => {
    await openPanel(page);
    await page.getByRole('button', { name: 'Conta', exact: true }).click();
    await page.locator('#logout-button').click();
    await page.waitForURL(/\/admin\/login$/);
    for (const direction of [-1, 1]) {
      await traverse(page, direction);
      await expect(page.locator('#login-form')).toBeVisible();
      await expect(privatePerson(page)).toHaveCount(0);
    }
  });

  test('painel restaurado do cache permanece oculto e é revalidado', async ({ page }) => {
    await allowRestoration(page);
    await openPanel(page);
    await leave(page, '/blog');
    await endPanel(page);
    await traverse(page, -1);
    await page.waitForURL(/\/admin\/login\?next=/);
    await expectHiddenRestoration(page);
    await expect(privatePerson(page)).toHaveCount(0);
  });

  test('painel restaurado sem rede não mostra dados privados', async ({ page, context }) => {
    await allowRestoration(page);
    await openPanel(page);
    await leave(page, '/blog');
    await endPanel(page);
    await context.setOffline(true);
    await traverse(page, -1);
    await expect(privatePerson(page)).toHaveCount(0);
    await context.setOffline(false);
    await page.goto('/blog');
    await expectHiddenRestoration(page);
  });

  test('painel restaurado com a sessão válida volta a funcionar', async ({ page }) => {
    await allowRestoration(page);
    await openPanel(page);
    await leave(page, '/blog');
    await traverse(page, -1);
    await expect(page).toHaveURL(/\/admin\/moradores/);
    await expect(privatePerson(page)).toBeVisible();
    await expectHiddenRestoration(page);
  });

  test('portal restaurado após o logout permanece oculto e é revalidado', async ({ page }) => {
    await openAccount(page);
    await leave(page, '/blog');
    await endPortal(page);
    await traverse(page, -1);
    await page.waitForURL(/\/entrar\?voltar=/);
    await expect(page.locator('main h1')).toContainText('Entrar no portal');
    await expectHiddenRestoration(page);
    await traverse(page, 1);
    await expect(privatePerson(page)).toHaveCount(0);
  });

  test('portal restaurado sem rede não mostra dados privados', async ({ page, context }) => {
    await openAccount(page);
    await leave(page, '/blog');
    await endPortal(page);
    await context.setOffline(true);
    await traverse(page, -1);
    await expect(privatePerson(page)).toHaveCount(0);
    await context.setOffline(false);
    await page.goto('/blog');
    await expectHiddenRestoration(page);
  });

  test('portal restaurado com a sessão válida volta a funcionar', async ({ page }) => {
    await openAccount(page);
    await leave(page, '/blog');
    await traverse(page, -1);
    await expect(page.locator('main h1')).toHaveText('Minha conta');
    await expect(privatePerson(page)).toBeVisible();
    await expectHiddenRestoration(page);
  });

  test('portal público de visitante continua sendo restaurado imediatamente', async ({ page }) => {
    await page.goto(`/blog/${SLUG}`);
    await expect(page.locator('.portal-hero')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await leave(page, '/blog');
    await traverse(page, -1);
    const records = await restorations(page);
    expect(records).toHaveLength(1);
    expect(records[0].visible).toBe(true);
    expect(records[0].renderedElements).toBeGreaterThan(0);
    await expect(page.locator('.portal-hero')).toBeVisible();
  });
});
