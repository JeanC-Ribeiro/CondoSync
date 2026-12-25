import { expect, test } from '@playwright/test';
import { endDemo, goTo, selectCondominio, startDemo } from './helpers.js';

const VIEWPORTS = [
  [320, 568],
  [360, 780],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
];

const RESIDENTIAL_PAGES = [
  '/admin',
  '/admin/moradores',
  '/admin/funcionarios',
  '/admin/visitas',
  '/admin/zonas',
  '/admin/residencias',
  '/admin/equipes',
  '/admin/chamados',
  '/admin/agenda',
  '/admin/agendamentos',
  '/admin/servicos',
  '/admin/prestadores',
  '/admin/alertas',
  '/admin/noticias',
  '/admin/eventos',
  '/admin/enquetes',
  '/admin/relatorios',
  '/admin/auditoria',
  '/admin/condominio',
  '/admin/perfil',
];

const BUSINESS_PAGES = ['/admin', '/admin/colaboradores', '/admin/salas', '/admin/empresas'];

const PUBLIC_PAGES = [
  '/',
  '/admin/login',
  '/blog',
  '/blog/residencial-aurora',
  '/blog/residencial-aurora/noticias',
  '/blog/residencial-aurora/eventos',
  '/blog/urban-life/enquetes',
  '/blog/business-tower/sobre',
];

const SHOTS = process.env.RESPONSIVE_SHOTS;

async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(650);
}

function inspectLayout() {
  const viewportWidth = document.documentElement.clientWidth;
  const problems = [];
  const describe = (node) => {
    const name = node.tagName.toLowerCase();
    const id = node.id ? `#${node.id}` : '';
    const classes =
      typeof node.className === 'string' && node.className
        ? `.${node.className.trim().split(/\s+/).slice(0, 2).join('.')}`
        : '';
    const text = (node.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${name}${id}${classes} "${text}"`;
  };
  if (document.documentElement.scrollWidth > viewportWidth + 1) {
    problems.push(`rolagem horizontal (${document.documentElement.scrollWidth}px > ${viewportWidth}px)`);
  }
  const ignored =
    '.table-responsive, .modal, .dropdown-menu, .visually-hidden, .visually-hidden-focusable, .toast-container';
  for (const node of document.body.querySelectorAll('*')) {
    if (node.closest(ignored)) continue;
    const style = getComputedStyle(node);
    if (style.visibility === 'hidden' || style.display === 'none' || style.position === 'fixed') continue;
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    if (node.closest('.sidebar') && !node.closest('.sidebar.open') && window.innerWidth < 992) continue;
    let clipped = false;
    for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowX)) {
        clipped = true;
        break;
      }
    }
    if (!clipped && (rect.right > viewportWidth + 1 || rect.left < -1)) {
      problems.push(`fora da tela: ${describe(node)}`);
    }
  }
  const maxLines = window.innerWidth < 576 ? 4 : 3;
  for (const heading of document.querySelectorAll('main h1, main h2, main h3, .page-header h1, .kpi-label')) {
    const style = getComputedStyle(heading);
    const lineHeight = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.2;
    const lines = Math.round(heading.getBoundingClientRect().height / lineHeight);
    if (heading.getBoundingClientRect().width && lines > maxLines) {
      problems.push(`título com ${lines} linhas: ${describe(heading)}`);
    }
  }
  for (const canvas of document.querySelectorAll('.chart-box canvas')) {
    const box = canvas.parentElement.getBoundingClientRect();
    const own = canvas.getBoundingClientRect();
    if (Math.abs(box.width - own.width) > 2) {
      problems.push(`gráfico desajustado (${Math.round(own.width)}px em ${Math.round(box.width)}px)`);
    }
  }
  return [...new Set(problems)].slice(0, 12);
}

async function audit(page, label, report, width) {
  await settle(page);
  const problems = await page.evaluate(inspectLayout);
  for (const problem of problems) report.push(`${width}px ${label}: ${problem}`);
  if (SHOTS) {
    const name = label.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-') || 'inicio';
    await page.screenshot({ path: `${SHOTS}/${width}-${name}.png`, fullPage: true });
  }
}

for (const [width, height] of VIEWPORTS) {
  test(`layout sem cortes nem rolagem horizontal em ${width}x${height}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'as resoluções são definidas pelo próprio teste');
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height });
    if (SHOTS) await page.emulateMedia({ reducedMotion: 'reduce' });
    const report = [];
    for (const path of PUBLIC_PAGES) {
      await page.goto(path);
      await audit(page, path, report, width);
    }
    await startDemo(page);
    await selectCondominio(page, 'Residencial Aurora');
    for (const path of RESIDENTIAL_PAGES) {
      if (path !== '/admin') await goTo(page, path);
      await audit(page, `aurora${path}`, report, width);
    }
    await selectCondominio(page, 'Business Tower');
    for (const path of BUSINESS_PAGES) {
      await goTo(page, path);
      await audit(page, `business${path}`, report, width);
    }
    if (width < 992) {
      await page.locator('#sidebar-toggle').click();
      await expect(page.locator('#sidebar')).toBeVisible();
      const sidebarWidth = await page
        .locator('#sidebar')
        .evaluate((node) => node.getBoundingClientRect().width);
      expect(sidebarWidth).toBeLessThanOrEqual(width * 0.86 + 1);
      await page.keyboard.press('Escape');
      await expect(page.locator('#sidebar')).toBeHidden();
    }
    await endDemo(page);
    expect(report).toEqual([]);
  });
}

test('redimensionamento contínuo sem recarregar a página', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'as resoluções são definidas pelo próprio teste');
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1920, height: 1000 });
  await startDemo(page);
  await selectCondominio(page, 'Business Tower');
  const report = [];
  const widths = [];
  for (let width = 2560; width >= 320; width -= 80) widths.push(width);
  for (const width of [...widths, ...widths.slice().reverse()]) {
    await page.setViewportSize({ width, height: 900 });
    let problems = [];
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await page.waitForTimeout(200);
      problems = await page.evaluate(inspectLayout);
      if (!problems.length) break;
    }
    for (const problem of problems) report.push(`${width}px: ${problem}`);
    const state = await page.evaluate(() => ({
      sidebarOpen: document.getElementById('sidebar').classList.contains('open'),
      mainOffset: document.querySelector('.main-area').getBoundingClientRect().left,
      sidebarWidth: document.getElementById('sidebar').getBoundingClientRect().width,
    }));
    if (width < 992 && state.mainOffset > 1) report.push(`${width}px: conteúdo deslocado pelo menu`);
    if (width >= 992 && Math.abs(state.mainOffset - state.sidebarWidth) > 2) {
      report.push(`${width}px: conteúdo sobreposto ao menu`);
    }
  }
  await page.setViewportSize({ width: 600, height: 900 });
  await page.locator('#sidebar-toggle').click();
  await expect(page.locator('#sidebar')).toBeVisible();
  await page.setViewportSize({ width: 1400, height: 900 });
  await expect(page.locator('#sidebar')).not.toHaveClass(/open/);
  await page.locator('#sidebar-collapse').click();
  await expect(page.locator('html')).toHaveClass(/sidebar-collapsed/);
  await page.waitForTimeout(400);
  const collapsedOffset = await page
    .locator('.main-area')
    .evaluate((node) => node.getBoundingClientRect().left);
  expect(collapsedOffset).toBeLessThan(100);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/sidebar-collapsed/);
  await page.locator('#sidebar-collapse').click();
  await expect(page.locator('html')).not.toHaveClass(/sidebar-collapsed/);
  await endDemo(page);
  expect(report).toEqual([]);
});
