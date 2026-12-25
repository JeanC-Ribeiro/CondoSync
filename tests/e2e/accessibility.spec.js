import { expect, test } from '@playwright/test';
import { collectErrors, endDemo, goTo, selectCondominio, startDemo } from './helpers.js';

test.use({ reducedMotion: 'reduce' });

async function auditPage(page) {
  return page.evaluate(() => {
    const issues = [];
    const visible = (element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
    };
    const describe = (element) =>
      `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${
        element.className && typeof element.className === 'string'
          ? `.${element.className.trim().split(/\s+/).slice(0, 2).join('.')}`
          : ''
      }`;
    const accessibleName = (element) => {
      const labelledBy = element.getAttribute('aria-labelledby');
      if (labelledBy) {
        return labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ')
          .trim();
      }
      return (
        element.getAttribute('aria-label') ||
        (element.labels ? [...element.labels].map((label) => label.textContent).join(' ') : '') ||
        element.textContent ||
        element.getAttribute('title') ||
        element.getAttribute('value') ||
        element.querySelector('img[alt]')?.getAttribute('alt') ||
        ''
      ).trim();
    };

    for (const control of document.querySelectorAll('input, select, textarea')) {
      if (control.type === 'hidden' || !visible(control)) {
        continue;
      }
      const named =
        control.getAttribute('aria-label') ||
        control.getAttribute('aria-labelledby') ||
        control.getAttribute('title') ||
        (control.labels && control.labels.length > 0);
      if (!named) {
        issues.push(`campo sem rótulo: ${describe(control)}`);
      }
    }
    for (const element of document.querySelectorAll('button, a[href], [role="button"]')) {
      if (visible(element) && !accessibleName(element)) {
        issues.push(`controle sem nome acessível: ${describe(element)}`);
      }
    }
    for (const image of document.querySelectorAll('img')) {
      if (!image.hasAttribute('alt')) {
        issues.push(`imagem sem alt: ${image.getAttribute('src')}`);
      }
    }
    const ids = new Map();
    for (const element of document.querySelectorAll('[id]')) {
      ids.set(element.id, (ids.get(element.id) ?? 0) + 1);
    }
    for (const [id, count] of ids) {
      if (count > 1) {
        issues.push(`id duplicado: ${id}`);
      }
    }
    if (!document.documentElement.lang) {
      issues.push('documento sem lang');
    }
    if (document.querySelectorAll('h1').length === 0) {
      issues.push('página sem h1');
    }

    const parse = (value) => {
      const match = value.match(/rgba?\(([^)]+)\)/);
      if (!match) {
        return null;
      }
      const [r, g, b, a = '1'] = match[1].split(/[\s,/]+/).filter(Boolean);
      return { r: Number(r), g: Number(g), b: Number(b), a: Number(a) };
    };
    const luminance = ({ r, g, b }) => {
      const channel = (value) => {
        const scaled = value / 255;
        return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const blend = (top, bottom) => ({
      r: top.r * top.a + bottom.r * (1 - top.a),
      g: top.g * top.a + bottom.g * (1 - top.a),
      b: top.b * top.a + bottom.b * (1 - top.a),
      a: 1,
    });
    const backgroundOf = (element) => {
      const layers = [];
      for (let node = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.backgroundImage !== 'none') {
          return null;
        }
        const color = parse(style.backgroundColor);
        if (color && color.a > 0) {
          layers.push(color);
          if (color.a >= 1) {
            break;
          }
        }
      }
      return layers.reduceRight((under, layer) => blend(layer, under), { r: 255, g: 255, b: 255, a: 1 });
    };
    const checked = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent.trim();
      const element = walker.currentNode.parentElement;
      if (!text || !element || checked.has(element) || !visible(element)) {
        continue;
      }
      checked.add(element);
      if (
        element.closest(
          '[disabled], [aria-disabled="true"], .disabled, .visually-hidden, .brand-name, canvas, svg'
        )
      ) {
        continue;
      }
      const style = getComputedStyle(element);
      const foreground = parse(style.color);
      const background = backgroundOf(element);
      if (!foreground || !background) {
        continue;
      }
      const opacity = Number(style.opacity);
      const color = blend({ ...foreground, a: foreground.a * opacity }, background);
      const [light, dark] = [luminance(color), luminance(background)].sort((x, y) => y - x);
      const ratio = (light + 0.05) / (dark + 0.05);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) {
        issues.push(`contraste ${ratio.toFixed(2)}: ${describe(element)} "${text.slice(0, 40)}"`);
      }
    }
    return issues;
  });
}

function trackBrokenResources(page) {
  const broken = [];
  page.on('response', (response) => {
    if (response.status() >= 400 && !response.url().includes('/api/v1/auth/me')) {
      broken.push(`${response.status()} ${response.url()}`);
    }
  });
  return broken;
}

async function auditBothThemes(page, label, restore = async () => {}) {
  const issues = [];
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await page.reload();
    await page.waitForLoadState('networkidle');
    await restore();
    const theme = await page.evaluate(() => document.documentElement.dataset.bsTheme);
    for (const issue of await auditPage(page)) {
      issues.push(`[${label} ${theme}] ${issue}`);
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await page.waitForLoadState('networkidle');
  return issues;
}

test.describe('acessibilidade básica', () => {
  test('páginas públicas e portal: rótulos, nomes, contraste, teclado, console e links', async ({ page }) => {
    const errors = await collectErrors(page);
    const broken = trackBrokenResources(page);
    const issues = [];
    const pages = [
      ['/', 'landing'],
      ['/admin/login', 'login'],
      ['/blog/residencial-aurora', 'portal'],
      ['/blog/residencial-aurora/noticias', 'notícias'],
      ['/blog/residencial-aurora/enquetes', 'enquetes'],
      ['/blog/residencial-aurora/entrar', 'entrar'],
      ['/blog/business-tower', 'portal empresarial'],
    ];
    for (const [path, label] of pages) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      issues.push(...(await auditBothThemes(page, label)));
    }
    await page.goto('/blog/residencial-aurora/enquetes');
    await page.waitForLoadState('networkidle');
    await page.locator('#conteudo a[href*="/enquetes/"]').first().click();
    await page.waitForLoadState('networkidle');
    issues.push(...(await auditBothThemes(page, 'enquete')));

    expect(issues).toEqual([]);

    await page.goto('/admin/login');
    const focusOrder = [];
    for (let step = 0; step < 6; step += 1) {
      await page.keyboard.press('Tab');
      focusOrder.push(
        await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName)
      );
    }
    expect(focusOrder.indexOf('email')).toBeGreaterThanOrEqual(0);
    expect(focusOrder.indexOf('senha')).toBeGreaterThan(focusOrder.indexOf('email'));

    await page.goto('/blog/residencial-aurora');
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toHaveText('Pular para o conteúdo');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#conteudo$/);

    expect(errors).toEqual([]);
    expect(broken).toEqual([]);
  });

  test('painel administrativo: dashboard, listagem e formulário', async ({ page }) => {
    test.skip(test.info().project.name === 'mobile', 'a auditoria do painel roda no desktop');
    const errors = await collectErrors(page);
    const broken = trackBrokenResources(page);
    await startDemo(page);
    await page.waitForLoadState('networkidle');
    const issues = await auditBothThemes(page, 'dashboard');
    await selectCondominio(page, 'Residencial Aurora');
    await goTo(page, '/admin/moradores');
    await expect(page.locator('#conteudo h1')).toHaveText('Moradores');
    await page.waitForLoadState('networkidle');
    issues.push(...(await auditBothThemes(page, 'moradores')));
    const dialog = page.locator('.modal.show');
    const openForm = async () => {
      await page.getByRole('button', { name: 'Novo morador' }).click();
      await expect(dialog).toBeVisible();
    };
    issues.push(...(await auditBothThemes(page, 'formulário', openForm)));
    await openForm();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await endDemo(page);
    expect(issues).toEqual([]);
    expect(errors).toEqual([]);
    expect(broken).toEqual([]);
  });
});
