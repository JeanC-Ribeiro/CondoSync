import { expect } from '@playwright/test';

export async function startDemo(page) {
  await page.goto('/admin/login');
  await page.locator('#demo-start').click();
  await page.waitForURL(/\/admin(\/)?$/);
  await expect(page.locator('#demo-banner')).toBeVisible();
  await expect(page.locator('#conteudo h1')).toHaveText(/^Olá, /);
  await expect(page).toHaveTitle(/Dashboard/);
}

export async function selectCondominio(page, prefix) {
  const select = page.locator('#condo-select');
  const value = await select.locator('option', { hasText: prefix }).first().getAttribute('value');
  await select.selectOption(value);
  await expect(select).toHaveValue(value);
  await page.waitForLoadState('networkidle');
}

export async function goTo(page, path) {
  await page.evaluate((target) => {
    const link = document.createElement('a');
    link.href = target;
    document.body.append(link);
    link.click();
    link.remove();
  }, path);
  await page.waitForURL(new RegExp(`${path.replace(/\//g, '\\/')}`));
}

export async function endDemo(page) {
  await page.evaluate(async () => {
    const me = await fetch('/api/v1/auth/me').then((response) => response.json());
    await fetch('/api/v1/demo/sessoes', { method: 'DELETE', headers: { 'X-CSRF-Token': me.data.csrfToken } });
  });
}

export async function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  return errors;
}
