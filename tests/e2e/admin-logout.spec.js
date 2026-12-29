import { expect, test } from '@playwright/test';
import { startDemo } from './helpers.js';
import {
  accountOf,
  condominioExists,
  createPanelFixtures,
  expirePanelSessions,
  PANEL_ADMINS,
  PANEL_PASSWORD,
  PORTAL_PASSWORD,
  removeDemo,
  removePanelFixtures,
  trackDemo,
} from './testDatabase.js';

const [ADMIN, OUTRO_ADMIN] = PANEL_ADMINS;
const FALHAS = {
  'erro HTTP 500': (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"message":"Falha"}}' }),
  'falha de rede': (route) => route.abort(),
  'resposta inesperada': (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Rede externa</p>' }),
};

const falhaDeLogout = (page) => page.getByText('Não foi possível confirmar o encerramento da sessão.');
const dialogo = (page) => page.locator('.modal.show');

async function fillLogin(page, admin) {
  await page.locator('#login-form input[type="email"]').fill(admin.email);
  await page.locator('#senha').fill(PANEL_PASSWORD);
  await page.locator('#login-submit').click();
  await page.waitForURL(/\/admin\/?$/);
  await expect(page.locator('#conteudo h1')).toHaveText(/^Olá, /);
}

async function signIn(page, admin = ADMIN) {
  await page.goto('/admin/login');
  await fillLogin(page, admin);
}

async function sair(page) {
  await page.getByRole('button', { name: 'Conta', exact: true }).click();
  await page.locator('#logout-button').click();
}

async function sairDaDemo(page) {
  await sair(page);
  await dialogo(page).getByRole('button', { name: 'Encerrar', exact: true }).click();
}

async function encerrarDemo(page) {
  await page.locator('#demo-banner').getByRole('button', { name: 'Encerrar' }).click();
  await dialogo(page).getByRole('button', { name: 'Encerrar', exact: true }).click();
}

async function openDemo(page) {
  await startDemo(page);
  const session = await activeSession(page);
  const { slug } = session.condominios[0];
  await trackDemo(slug);
  return slug;
}

async function activeSession(page) {
  const response = await page.request.get('/api/v1/auth/me');
  return response.ok() ? (await response.json()).data : null;
}

const CENARIOS = {
  administrador: {
    rota: '**/api/v1/auth/logout',
    abrir: (page) => signIn(page),
    encerrar: sair,
    destino: /\/admin\/login$/,
  },
  demonstração: {
    rota: '**/api/v1/demo/sessoes',
    abrir: openDemo,
    encerrar: encerrarDemo,
    destino: (url) => url.pathname === '/',
  },
};

test.describe('encerramento de sessão do painel', () => {
  test.beforeAll(createPanelFixtures);

  test.afterAll(removePanelFixtures);

  test('administrador sai, perde o acesso e não reabre o painel', async ({ page }) => {
    await signIn(page);
    await sair(page);
    await page.waitForURL(/\/admin\/login$/);
    expect(await activeSession(page)).toBeNull();
    await page.goto('/admin/moradores');
    await page.waitForURL(/\/admin\/login\?next=/);
  });

  for (const [nome, encerrar] of [
    ['Sair', sairDaDemo],
    ['Encerrar', encerrarDemo],
  ]) {
    test(`${nome} encerra a demonstração, remove a cópia e volta ao início`, async ({ page }) => {
      const slug = await openDemo(page);
      await encerrar(page);
      await page.waitForURL((url) => url.pathname === '/');
      expect(await activeSession(page)).toBeNull();
      expect(await condominioExists(slug)).toBe(false);
    });
  }

  test('cancelar a confirmação mantém a demonstração e permite encerrar depois', async ({ page }) => {
    const slug = await openDemo(page);
    await sair(page);
    await dialogo(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialogo(page)).toHaveCount(0);
    expect(await condominioExists(slug)).toBe(true);
    await encerrarDemo(page);
    await page.waitForURL((url) => url.pathname === '/');
  });

  for (const [tipo, { rota, abrir, encerrar, destino }] of Object.entries(CENARIOS)) {
    for (const [nome, falhar] of Object.entries(FALHAS)) {
      test(`${tipo}: ${nome} avisa, mantém a sessão e permite repetir`, async ({ page }) => {
        await abrir(page);
        const before = await activeSession(page);
        await page.route(rota, falhar);
        await encerrar(page);
        await expect(falhaDeLogout(page)).toBeVisible();
        await expect(page).toHaveURL(/\/admin\/?$/);
        expect((await activeSession(page)).admin.email).toBe(before.admin.email);
        await page.unroute(rota);
        await encerrar(page);
        await page.waitForURL(destino);
        expect(await activeSession(page)).toBeNull();
      });
    }

    test(`${tipo}: resposta perdida após o encerramento é confirmada no servidor`, async ({ page }) => {
      await abrir(page);
      await page.route(rota, async (route) => {
        await route.fetch();
        await route.abort();
      });
      await encerrar(page);
      await page.waitForURL(destino);
      expect(await activeSession(page)).toBeNull();
    });

    test(`${tipo}: sem comunicação após o encerramento, só redireciona quando a rede volta`, async ({
      page,
    }) => {
      await abrir(page);
      await page.route(rota, async (route) => {
        await route.fetch();
        await route.abort();
      });
      await page.route('**/api/v1/auth/me', (route) => route.abort());
      await encerrar(page);
      await expect(falhaDeLogout(page)).toBeVisible();
      await expect(page).toHaveURL(/\/admin\/?$/);
      await page.unroute(rota);
      await page.unroute('**/api/v1/auth/me');
      await encerrar(page);
      await page.waitForURL(destino);
    });
  }

  test('sessão administrativa expirada conclui a saída', async ({ page }) => {
    await signIn(page);
    await page.waitForLoadState('networkidle');
    await expirePanelSessions(ADMIN.email);
    await sair(page);
    await page.waitForURL(/\/admin\/login$/);
  });

  test('demonstração já removida conclui o encerramento', async ({ page }) => {
    const slug = await openDemo(page);
    await page.waitForLoadState('networkidle');
    await removeDemo(slug);
    await encerrarDemo(page);
    await page.waitForURL((url) => url.pathname === '/');
  });

  for (const [nome, outro] of [
    ['mesma conta', ADMIN],
    ['outra conta', OUTRO_ADMIN],
  ]) {
    test(`nova sessão de ${nome} em outra aba só é encerrada com um novo pedido`, async ({ page }) => {
      const other = await page.context().newPage();
      await other.goto('/admin/login');
      await signIn(page);
      await fillLogin(other, outro);
      const attempts = [];
      page.on('response', (response) => {
        if (response.url().endsWith('/auth/logout')) attempts.push(response.status());
      });
      await sair(page);
      await expect(page.getByText('Há outra sessão ativa neste navegador')).toContainText(outro.nome);
      expect(attempts).toEqual([403]);
      expect((await activeSession(page)).admin.email).toBe(outro.email);
      await expect(page.locator('#user-name')).toHaveText(outro.nome);
      await sair(page);
      await page.waitForURL(/\/admin\/login$/);
      expect(attempts).toEqual([403, 204]);
      expect(await activeSession(page)).toBeNull();
    });
  }

  test('demonstração antiga não encerra a conta que entrou em outra aba', async ({ page }) => {
    const other = await page.context().newPage();
    await other.goto('/admin/login');
    await openDemo(page);
    await fillLogin(other, ADMIN);
    await encerrarDemo(page);
    await expect(page.getByText('Há outra sessão ativa neste navegador')).toContainText(ADMIN.nome);
    await expect(page.locator('#demo-banner')).toBeHidden();
    expect((await activeSession(page)).admin.email).toBe(ADMIN.email);
  });

  test('sair do painel preserva a sessão do portal no mesmo navegador', async ({ page }) => {
    const slug = 'e2e-saida-misto';
    const conta = accountOf(slug, 'morador');
    const portal = await page.context().newPage();
    await portal.goto(`/blog/${slug}/entrar`);
    await portal.locator('#portal-email').fill(conta.email);
    await portal.locator('#portal-senha').fill(PORTAL_PASSWORD);
    await portal.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(portal.locator('main h1')).toHaveText('Minha conta');
    await signIn(page);
    await sair(page);
    await page.waitForURL(/\/admin\/login$/);
    await portal.reload();
    await expect(portal.locator('.portal-account-header')).toContainText(conta.nome);
  });

  test('cliques repetidos enviam uma única requisição com os botões desabilitados', async ({ page }) => {
    await signIn(page);
    let requests = 0;
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await page.route('**/api/v1/auth/logout', async (route) => {
      requests += 1;
      await gate;
      await route.continue();
    });
    await page.getByRole('button', { name: 'Conta', exact: true }).click();
    await page.locator('#logout-button').dblclick();
    await expect(page.locator('#logout-button')).toBeDisabled();
    await page.evaluate(() => {
      const button = document.getElementById('logout-button');
      button.disabled = false;
      button.click();
    });
    release();
    await page.waitForURL(/\/admin\/login$/);
    expect(requests).toBe(1);
  });

  test('Sair funciona quando o painel não conseguiu carregar a sessão', async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/auth/me', (route) => route.abort());
    await page.reload();
    await sair(page);
    await expect(falhaDeLogout(page)).toBeVisible();
    await page.unroute('**/api/v1/auth/me');
    await sair(page);
    await page.waitForURL(/\/admin\/login$/);
    expect(await activeSession(page)).toBeNull();
  });
});
