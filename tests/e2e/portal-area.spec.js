import { expect, test } from '@playwright/test';
import { collectErrors, endDemo, goTo, selectCondominio, startDemo } from './helpers.js';

async function expectNoHorizontalScroll(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe('área exclusiva do portal', () => {
  test('página de entrada não oferece cadastro público e valida campos', async ({ page }) => {
    const errors = await collectErrors(page);
    const response = await page.goto('/blog/residencial-aurora/entrar');
    expect(response.headers()['x-robots-tag']).toContain('noindex');
    await expect(page.locator('main h1')).toContainText('Entrar no portal');
    await expect(page.getByText('Não há cadastro público')).toBeVisible();
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.locator('#portal-email-erro')).toHaveText('Informe seu e-mail.');
    await page.locator('#portal-email').fill('ninguem@example.com');
    await page.locator('#portal-senha').fill('SenhaErrada2026');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.locator('.portal-alert-danger')).toContainText('E-mail ou senha inválidos');
    await expectNoHorizontalScroll(page);
    expect(errors.filter((message) => !message.includes('401'))).toEqual([]);
  });

  test('morador fictício vota uma única vez e vê apenas a participação no histórico', async ({ page }) => {
    const errors = await collectErrors(page);
    await page.goto('/blog/residencial-aurora');
    await page.getByRole('button', { name: 'Experimentar como morador' }).click();
    await page.waitForURL(/\/blog\/residencial-aurora-demo-[a-z0-9]+$/);
    await expect(page.locator('#portal-demo-banner')).toContainText('Demonstração isolada');
    await expect(page.locator('.portal-user-chip')).toBeVisible();
    await page.locator('#portal-menu a', { hasText: 'Enquetes' }).click();
    await page.locator('.poll-card a.btn', { hasText: 'Participar' }).first().click();
    const pergunta = await page.locator('main h1').textContent();
    await page.locator('.portal-option').first().click();
    await page.getByRole('button', { name: 'Votar' }).click();
    const dialog = page.locator('dialog.portal-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Confirmar voto' }).click();
    await expect(page.getByText('Voto registrado com sucesso!')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Votar' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('Você já participou desta enquete')).toBeVisible();
    await expectNoHorizontalScroll(page);
    await page.locator('.portal-user-chip').click();
    await expect(page.locator('main h1')).toHaveText('Minha conta');
    const item = page.locator('.portal-history li', { hasText: pergunta.trim() });
    await expect(item).toContainText('Votou pelo portal');
    await expectNoHorizontalScroll(page);
    await page.getByRole('button', { name: 'Encerrar demonstração' }).click();
    await page.waitForURL(/\/blog$/);
    expect(errors).toEqual([]);
  });

  test('colaborador fictício acessa o portal empresarial em tela de tablet', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    const errors = await collectErrors(page);
    await page.goto('/blog/business-tower');
    await page.getByRole('button', { name: 'Experimentar como colaborador' }).click();
    await page.waitForURL(/\/blog\/business-tower-demo-[a-z0-9]+$/);
    await page.locator('.portal-user-chip').click();
    await expect(page.locator('.portal-account-header')).toContainText('Colaborador');
    await expectNoHorizontalScroll(page);
    const adminApi = await page.request.get('/api/v1/auth/me');
    expect(adminApi.status()).toBe(401);
    await page.getByRole('button', { name: 'Encerrar demonstração' }).click();
    await page.waitForURL(/\/blog$/);
    expect(errors).toEqual([]);
  });

  test('administração habilita o acesso, o morador troca a senha, vota e o voto aparece como secreto', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'desktop', 'Fluxo administrativo validado no desktop.');
    const errors = await collectErrors(page);
    await startDemo(page);
    await selectCondominio(page, 'Residencial Aurora');
    await goTo(page, '/admin/moradores');
    const linha = page.locator('#conteudo tbody tr').first();
    const email = (await linha.locator('.cell-sub').first().textContent()).trim();
    await linha.getByTitle('Detalhes').click();
    const modal = page.locator('.modal.show');
    await modal
      .getByRole('button', { name: /Habilitar acesso ao portal|Gerar nova senha temporária/ })
      .click();
    const confirmar = page.locator('.modal.show').getByRole('button', { name: 'Gerar senha' });
    if (await confirmar.count()) await confirmar.click();
    const senha = (await page.locator('.modal.show code').textContent()).trim();
    expect(senha).toMatch(/^[a-z]{4}-\d{4}-[a-z\d]{4}$/);
    const pergunta = 'Enquete E2E: qual cor para o hall de entrada?';
    const { slug, enqueteId } = await page.evaluate(async (texto) => {
      const me = await fetch('/api/v1/auth/me').then((response) => response.json());
      const condominio = me.data.condominios.find((item) => item.slug.startsWith('residencial-aurora-demo-'));
      const created = await fetch(`/api/v1/condominios/${condominio.id}/enquetes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.data.csrfToken },
        body: JSON.stringify({
          pergunta: texto,
          inicio: new Date(Date.now() - 3600000).toISOString(),
          fim: new Date(Date.now() + 86400000).toISOString(),
          status: 'publicada',
          resultados_publicos: true,
          opcoes: ['Azul', 'Verde'],
        }),
      }).then((response) => response.json());
      return { slug: condominio.slug, enqueteId: created.data.id };
    }, pergunta);

    const portal = await page.context().newPage();
    await portal.goto(`/blog/${slug}/entrar`);
    await portal.locator('#portal-email').fill(email);
    await portal.locator('#portal-senha').fill(senha);
    await portal.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(portal.locator('main h1')).toContainText('Defina sua senha');
    await portal.locator('#senha-atual').fill(senha);
    await portal.locator('#nova-senha').fill('PortalMorador2026');
    await portal.locator('#confirmar-senha').fill('PortalMorador2026');
    await portal.getByRole('button', { name: 'Salvar nova senha' }).click();
    await expect(portal.locator('main h1')).toHaveText('Minha conta');
    await portal.goto(`/blog/${slug}/enquetes/${enqueteId}`);
    await expect(portal.locator('main h1')).toHaveText(pergunta);
    await portal.locator('.portal-option').first().click();
    await portal.getByRole('button', { name: 'Votar' }).click();
    await portal.locator('dialog.portal-dialog').getByRole('button', { name: 'Confirmar voto' }).click();
    await expect(portal.getByText('Voto registrado com sucesso!')).toBeVisible();
    await portal.close();

    await page.locator('.modal.show .btn-close').click();
    await goTo(page, '/admin/enquetes');
    await page.locator('#conteudo tbody tr', { hasText: pergunta }).getByTitle('Detalhes').click();
    const votos = page.locator('.modal.show');
    await expect(votos).toContainText('Voto secreto');
    await expect(votos).toContainText('Definitivo');
    await endDemo(page);
    expect(errors).toEqual([]);
  });
});
