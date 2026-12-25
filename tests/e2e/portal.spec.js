import { expect, test } from '@playwright/test';
import { collectErrors } from './helpers.js';

test.describe('site e portal público', () => {
  test('landing apresenta o produto e leva ao login e aos portais', async ({ page }) => {
    const errors = await collectErrors(page);
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Explorar a demonstração' })).toBeVisible();
    await page.goto('/blog');
    await expect(page.locator('.portal-list-card').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('portal do condomínio navega por notícias, eventos e enquetes', async ({ page }) => {
    const errors = await collectErrors(page);
    await page.goto('/blog/residencial-aurora');
    await expect(page).toHaveTitle(/Residencial Aurora/);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /Residencial Aurora/);
    await page.locator('a.news-card').first().click();
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page).toHaveURL(/\/blog\/residencial-aurora\/noticias\/[a-z0-9-]+/);
    await page.locator('#portal-menu a', { hasText: 'Eventos' }).click();
    await expect(page.locator('main h1')).toHaveText('Agenda de eventos');
    await page.locator('#portal-menu a', { hasText: 'Enquetes' }).click();
    await expect(page.locator('main h1')).toHaveText('Enquetes');
    await page.locator('main .poll-card a').first().click();
    await expect(page.locator('main canvas')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('portais e conteúdos inexistentes retornam 404', async ({ page }) => {
    const response = await page.goto('/blog/portal-que-nao-existe');
    expect(response.status()).toBe(404);
    const item = await page.goto('/blog/residencial-aurora/noticias/nao-existe');
    expect(item.status()).toBe(404);
    await expect(page.locator('h1')).toHaveText('Página não encontrada');
  });
});
