import { expect, test } from '@playwright/test';
import { collectErrors, endDemo, goTo, selectCondominio, startDemo } from './helpers.js';

test.describe('painel administrativo', () => {
  test('redireciona visitantes sem sessão para o login', async ({ page }) => {
    await page.goto('/admin/moradores');
    await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin%2Fmoradores/);
  });

  test('mostra erro genérico para credenciais inválidas', async ({ page }) => {
    await page.goto('/admin/login');
    await page.locator('#email').fill('ninguem@example.com');
    await page.locator('#senha').fill('SenhaInvalida2026');
    await page.locator('#login-submit').click();
    await expect(page.locator('#login-alert')).toBeVisible();
    await expect(page.locator('#login-alert')).toContainText(/inválid/i);
  });

  test('fluxo demonstrativo: dashboard, cadastro, chamado, tema e encerramento', async ({
    page,
  }, testInfo) => {
    const errors = await collectErrors(page);
    await startDemo(page);
    await expect(page.locator('.kpi').first()).toBeVisible();
    await expect(page.locator('#conteudo canvas').first()).toBeVisible();

    await selectCondominio(page, 'Residencial Aurora');
    await goTo(page, '/admin/moradores');
    await expect(page.locator('#conteudo h1')).toHaveText('Moradores');
    await page.getByRole('button', { name: 'Novo morador' }).click();
    const modal = page.locator('.modal.show');
    await modal.locator('[name=nome]').fill('Morador E2E Fictício');
    await modal.locator('[name=documento]').fill('529.982.247-25');
    await modal.locator('[name=email]').fill('morador.e2e@example.com');
    await modal.locator('.modal-footer button[type=submit]').click();
    await expect(page.locator('#toasts')).toContainText('cadastrado com sucesso');
    await page.locator('#conteudo input[type=search]').fill('Morador E2E');
    await expect(page.locator('#conteudo tbody tr')).toHaveCount(1);

    await goTo(page, '/admin/chamados');
    await page.locator('#conteudo tbody tr').first().getByTitle('Detalhes').click();
    await expect(page.locator('.modal.show')).toContainText('Histórico');
    await page.locator('.modal.show .btn-close').click();
    await expect(page.locator('.modal.show')).toHaveCount(0);

    if (testInfo.project.name === 'mobile') {
      await page.locator('#sidebar-toggle').click();
      await expect(page.locator('#sidebar')).toBeVisible();
      await page.locator('#sidebar-nav a', { hasText: 'Agenda' }).first().click();
      await expect(page.locator('#conteudo h1')).toHaveText('Agenda de serviços');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow).toBe(false);
    } else {
      await page.getByRole('button', { name: 'Tema' }).click();
      await page.locator('[data-theme-choice=escuro]').click();
      await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'dark');
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-bs-theme', 'dark');
    }

    await page.locator('#demo-banner').getByRole('button', { name: 'Encerrar' }).click();
    await page.locator('.modal.show').getByRole('button', { name: 'Encerrar', exact: true }).click();
    await page.waitForURL((url) => url.pathname === '/');
    const session = await page.request.get('/api/v1/auth/me');
    expect(session.status()).toBe(401);
    expect(errors).toEqual([]);
  });

  test('restaurar dados descarta alterações da sessão demonstrativa', async ({ page }) => {
    await startDemo(page);
    await selectCondominio(page, 'Residencial Aurora');
    const total = async () =>
      page.evaluate(async () => {
        const me = await fetch('/api/v1/auth/me').then((response) => response.json());
        const condo = me.data.condominios.find((item) => item.nome.startsWith('Residencial Aurora'));
        const list = await fetch(`/api/v1/condominios/${condo.id}/funcionarios?pageSize=1`).then((response) =>
          response.json()
        );
        return list.meta.total;
      });
    const before = await total();
    await page.evaluate(async () => {
      const me = await fetch('/api/v1/auth/me').then((response) => response.json());
      const condo = me.data.condominios.find((item) => item.nome.startsWith('Residencial Aurora'));
      await fetch(`/api/v1/condominios/${condo.id}/funcionarios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.data.csrfToken },
        body: JSON.stringify({ nome: 'Funcionário Temporário', cargo: 'Apoio' }),
      });
    });
    expect(await total()).toBe(before + 1);
    await page.locator('#demo-banner').getByRole('button', { name: 'Restaurar dados' }).click();
    await page.locator('.modal.show').getByRole('button', { name: 'Restaurar', exact: true }).click();
    await expect(page.locator('#toasts')).toContainText(/restaurad/i);
    expect(await total()).toBe(before);
    await endDemo(page);
  });
});
