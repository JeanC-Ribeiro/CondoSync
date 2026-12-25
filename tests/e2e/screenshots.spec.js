import { test } from '@playwright/test';
import { endDemo, goTo, selectCondominio, startDemo } from './helpers.js';

const OUTPUT = 'docs/screenshots';
const DESKTOP = { width: 1440, height: 900 };
const TABLET = { width: 768, height: 1024 };
const PHONE = { width: 390, height: 844 };

async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(700);
}

async function capture(page, name) {
  await settle(page);
  await page.screenshot({ path: `${OUTPUT}/${name}.png` });
}

async function setTheme(page, theme) {
  await page.evaluate((value) => window.CondoSyncTheme.setPreference(value), theme);
}

test('capturas de tela para a documentação', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'as resoluções são definidas pelo próprio teste');
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(DESKTOP);
  await page.goto('/');
  await capture(page, 'landing');
  await page.goto('/admin/login');
  await capture(page, 'login');

  await startDemo(page);
  await selectCondominio(page, 'Residencial Aurora');
  await capture(page, 'dashboard-claro');
  for (const [path, name] of [
    ['/admin/moradores', 'moradores'],
    ['/admin/chamados', 'chamados'],
    ['/admin/agenda', 'agenda'],
    ['/admin/relatorios', 'relatorios'],
  ]) {
    await goTo(page, path);
    await capture(page, name);
  }
  await selectCondominio(page, 'Business Tower');
  await goTo(page, '/admin/empresas');
  await capture(page, 'empresas');
  await goTo(page, '/admin');
  await setTheme(page, 'escuro');
  await capture(page, 'dashboard-escuro');
  await page.locator('#sidebar-collapse').click();
  await capture(page, 'dashboard-menu-recolhido');
  await page.locator('#sidebar-collapse').click();

  await page.setViewportSize(TABLET);
  await setTheme(page, 'claro');
  await capture(page, 'dashboard-tablet');
  await goTo(page, '/admin/visitas');
  await setTheme(page, 'escuro');
  await capture(page, 'visitas-tablet-escuro');

  await page.setViewportSize(PHONE);
  await goTo(page, '/admin');
  await capture(page, 'dashboard-mobile');
  await page.locator('#sidebar-toggle').click();
  await capture(page, 'menu-mobile');
  await page.keyboard.press('Escape');
  await setTheme(page, 'claro');
  await goTo(page, '/admin/visitas');
  await page.locator('.filter-toggle').click();
  await capture(page, 'visitas-mobile-filtros');
  await endDemo(page);

  await page.goto('/admin/login');
  await capture(page, 'login-mobile');
  await page.goto('/blog/business-tower');
  await capture(page, 'portal-mobile');
  await setTheme(page, 'escuro');
  await page.goto('/blog/residencial-aurora');
  await capture(page, 'portal-mobile-escuro');
  await page.setViewportSize(TABLET);
  await setTheme(page, 'claro');
  await page.goto('/blog/residencial-aurora/eventos');
  await capture(page, 'portal-tablet');

  await page.setViewportSize(DESKTOP);
  await page.goto('/blog/residencial-aurora');
  await capture(page, 'portal');
  await page.goto('/blog/urban-life/enquetes');
  await settle(page);
  await page.locator('main .poll-card a').first().click();
  await capture(page, 'portal-enquete');
});
