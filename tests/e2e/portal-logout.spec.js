import { expect, test } from '@playwright/test';
import { collectErrors, startDemo } from './helpers.js';
import {
  accountOf,
  closeTestDatabase,
  condominioExists,
  createPortalFixtures,
  expirePortalSessions,
  PORTAL_PASSWORD,
  removeDemo,
  removePortalFixtures,
  setPortalPublished,
  trackDemo,
} from './testDatabase.js';

const PERFIS = [
  ['residencial-aurora', 'morador'],
  ['business-tower', 'colaborador'],
  ['urban-life', 'morador'],
  ['urban-life', 'colaborador'],
];
const FALHAS = {
  'erro HTTP 500': (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"message":"Falha"}}' }),
  'falha de rede': (route) => route.abort(),
  'resposta sem confirmação': (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Rede externa</p>' }),
};
const CONTAS = [
  ['e2e-saida-residencial', 'morador'],
  ['e2e-saida-empresarial', 'colaborador'],
  ['e2e-saida-misto', 'morador'],
  ['e2e-saida-misto', 'colaborador'],
];

const sair = (page) => page.getByRole('button', { name: 'Sair', exact: true });
const encerrar = (page) => page.getByRole('button', { name: 'Encerrar demonstração' });
const falhaDeLogout = (page) => page.getByText('Não foi possível confirmar o encerramento da sessão.');
const confirmacao = (page) => page.getByText('Você saiu da sua conta com segurança.');

async function openDemo(page, slug, perfil) {
  await page.goto(`/blog/${slug}`);
  await page.getByRole('button', { name: `Experimentar como ${perfil}` }).click();
  await page.waitForURL(/-demo-[0-9a-f]{8}$/);
  await expect(sair(page)).toBeVisible();
  const demoSlug = new URL(page.url()).pathname.split('/')[2];
  await trackDemo(demoSlug);
  return demoSlug;
}

async function fillLogin(page, email) {
  await page.locator('#portal-email').fill(email);
  await page.locator('#portal-senha').fill(PORTAL_PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main h1')).toHaveText('Minha conta');
}

async function signIn(page, slug, email) {
  await page.goto(`/blog/${slug}/entrar`);
  await fillLogin(page, email);
}

async function trackPanelDemo(page) {
  const response = await page.request.get('/api/v1/auth/me');
  if (response.ok()) await trackDemo((await response.json()).data.condominios[0].slug);
}

function activeSession(page, slug) {
  return page.request
    .get(`/api/v1/portal/${slug}/sessao`)
    .then((response) => response.json())
    .then((body) => body.data);
}

async function expectPublicPortals(page) {
  await page.waitForURL(/\/blog$/);
  await expect(page.locator('h1')).toHaveText('Portais dos condomínios');
}

async function expectDemoEnded(page) {
  await expect(page.locator('main h1')).toHaveText('Demonstração encerrada');
  await expect(page.getByText('Conteúdo não encontrado')).toHaveCount(0);
  await expect(sair(page)).toHaveCount(0);
  await page.getByRole('link', { name: 'Ver portais públicos' }).click();
  await expectPublicPortals(page);
}

test.describe('encerramento de sessão do portal', () => {
  test.beforeAll(createPortalFixtures);

  test.afterAll(async () => {
    await removePortalFixtures();
    await closeTestDatabase();
  });

  for (const [slug, perfil] of PERFIS) {
    test(`Sair e Encerrar têm o mesmo destino na demonstração ${slug} como ${perfil}`, async ({ page }) => {
      const errors = await collectErrors(page);
      for (const button of [sair, encerrar]) {
        const demoSlug = await openDemo(page, slug, perfil);
        await button(page).click();
        await expectPublicPortals(page);
        expect(await condominioExists(demoSlug)).toBe(false);
      }
      expect(await condominioExists(slug)).toBe(true);
      expect(errors).toEqual([]);
    });
  }

  for (const [slug, perfil] of CONTAS) {
    test(`conta não demonstrativa sai de ${slug} como ${perfil} e perde o acesso`, async ({ page }) => {
      const conta = accountOf(slug, perfil);
      await signIn(page, slug, conta.email);
      await sair(page).click();
      await page.waitForURL(new RegExp(`/blog/${slug}/entrar\\?saiu=1$`));
      await expect(confirmacao(page)).toBeVisible();
      expect(await activeSession(page, slug)).toBeNull();
      await page.goBack();
      await expect(page.locator('main h1')).toContainText('Entrar no portal');
      await page.goto(`/blog/${slug}/minha-conta`);
      await page.waitForURL(/\/entrar\?voltar=/);
      const history = await page.request.get(`/api/v1/portal/${slug}/participacoes`);
      expect(history.status()).toBe(401);
    });
  }

  for (const [nome, falhar] of Object.entries(FALHAS)) {
    test(`conta não demonstrativa: ${nome} não confirma a saída e permite repetir`, async ({ page }) => {
      const slug = 'e2e-saida-empresarial';
      const conta = accountOf(slug, 'colaborador');
      await signIn(page, slug, conta.email);
      await page.route('**/logout', falhar);
      await sair(page).click();
      await expect(falhaDeLogout(page)).toBeVisible();
      await expect(confirmacao(page)).toHaveCount(0);
      await expect(page).toHaveURL(/\/minha-conta$/);
      expect((await activeSession(page, slug)).conta.email).toBe(conta.email);
      await page.unroute('**/logout');
      await expect(sair(page)).toBeEnabled();
      await sair(page).click();
      await expect(confirmacao(page)).toBeVisible();
      await expect(falhaDeLogout(page)).toHaveCount(0);
      expect(await activeSession(page, slug)).toBeNull();
    });

    test(`demonstração: ${nome} mantém a cópia e permite repetir`, async ({ page }) => {
      const demoSlug = await openDemo(page, 'business-tower', 'colaborador');
      await page.route('**/api/v1/demo/portal', falhar);
      for (const button of [sair, encerrar]) {
        await button(page).click();
        await expect(falhaDeLogout(page)).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`${demoSlug}$`));
        await expect(button(page)).toBeEnabled();
      }
      expect(await condominioExists(demoSlug)).toBe(true);
      await page.unroute('**/api/v1/demo/portal');
      await sair(page).click();
      await expectPublicPortals(page);
      expect(await condominioExists(demoSlug)).toBe(false);
    });
  }

  for (const [nome, abrir, rota, destino] of [
    [
      'demonstração',
      (page) => openDemo(page, 'business-tower', 'colaborador'),
      '**/api/v1/demo/portal',
      expectPublicPortals,
    ],
    [
      'conta não demonstrativa',
      async (page) => {
        const slug = 'e2e-saida-empresarial';
        await signIn(page, slug, accountOf(slug, 'colaborador').email);
        return slug;
      },
      '**/logout',
      (page) => expect(confirmacao(page)).toBeVisible(),
    ],
  ]) {
    test(`${nome}: resposta perdida após o encerramento é confirmada consultando o servidor`, async ({
      page,
    }) => {
      const slug = await abrir(page);
      await page.route(rota, async (route) => {
        await route.fetch();
        await route.abort();
      });
      await sair(page).click();
      await destino(page);
      await expect(falhaDeLogout(page)).toHaveCount(0);
      expect(await activeSession(page, slug)).toBeNull();
    });

    test(`${nome}: sem comunicação após o encerramento, só confirma quando a rede volta`, async ({
      page,
    }) => {
      const slug = await abrir(page);
      await page.route(rota, async (route) => {
        await route.fetch();
        await route.abort();
      });
      await page.route('**/sessao', (route) => route.abort());
      await sair(page).click();
      await expect(falhaDeLogout(page)).toBeVisible();
      await expect(confirmacao(page)).toHaveCount(0);
      expect(await activeSession(page, slug)).toBeNull();
      await page.unroute(rota);
      await page.unroute('**/sessao');
      await sair(page).click();
      await destino(page);
    });
  }

  test('nova sessão da mesma conta em outra aba só é encerrada com um novo pedido', async ({ page }) => {
    const slug = 'e2e-saida-empresarial';
    const conta = accountOf(slug, 'colaborador');
    const other = await page.context().newPage();
    await other.goto(`/blog/${slug}/entrar`);
    await expect(other.locator('#portal-email')).toBeVisible();
    await signIn(page, slug, conta.email);
    await fillLogin(other, conta.email);
    const attempts = [];
    page.on('response', (response) => {
      if (response.url().endsWith('/logout')) attempts.push(response.status());
    });
    await sair(page).click();
    await expect(page.getByText('Você entrou novamente com esta conta em outra aba')).toBeVisible();
    await expect(confirmacao(page)).toHaveCount(0);
    expect(attempts).toEqual([403]);
    expect((await activeSession(page, slug)).conta.email).toBe(conta.email);
    await other.reload();
    await expect(other.locator('main h1')).toHaveText('Minha conta');
    await sair(page).click();
    await expect(confirmacao(page)).toBeVisible();
    expect(attempts).toEqual([403, 204]);
    expect(await activeSession(page, slug)).toBeNull();
  });

  test('recusa do servidor com a mesma sessão não gera repetição automática', async ({ page }) => {
    const slug = 'e2e-saida-empresarial';
    await signIn(page, slug, accountOf(slug, 'colaborador').email);
    let attempts = 0;
    await page.route('**/logout', (route) => {
      attempts += 1;
      return route.fulfill({ status: 403, contentType: 'application/json', body: '{}' });
    });
    await sair(page).click();
    await expect(falhaDeLogout(page)).toBeVisible();
    expect(attempts).toBe(1);
    expect(await activeSession(page, slug)).not.toBeNull();
  });

  test('outra conta conectada no mesmo portal em outra aba é preservada', async ({ page }) => {
    const slug = 'e2e-saida-misto';
    const first = accountOf(slug, 'morador');
    const second = accountOf(slug, 'morador', 1);
    const other = await page.context().newPage();
    await other.goto(`/blog/${slug}/entrar`);
    await expect(other.locator('#portal-email')).toBeVisible();
    await signIn(page, slug, first.email);
    await fillLogin(other, second.email);
    await sair(page).click();
    await expect(page.getByText('Outra conta entrou neste portal em outra aba')).toContainText(second.nome);
    await expect(confirmacao(page)).toHaveCount(0);
    await expect(page.locator('.portal-account-header')).toContainText(second.nome);
    expect((await activeSession(page, slug)).conta.email).toBe(second.email);
  });

  test('sair de uma aba antiga preserva a sessão iniciada em outro portal', async ({ page }) => {
    const slug = 'e2e-saida-empresarial';
    const conta = accountOf(slug, 'colaborador');
    await signIn(page, slug, conta.email);
    const other = await page.context().newPage();
    const firstDemo = await openDemo(other, 'residencial-aurora', 'morador');
    await sair(page).click();
    await expect(confirmacao(page)).toBeVisible();
    expect(await activeSession(page, firstDemo)).not.toBeNull();
    const secondDemo = await openDemo(page, 'business-tower', 'colaborador');
    await sair(other).click();
    await expectPublicPortals(other);
    expect(await activeSession(page, secondDemo)).not.toBeNull();
    expect(await condominioExists(secondDemo)).toBe(true);
  });

  test('duplo clique envia uma única requisição e desabilita os dois botões', async ({ page }) => {
    await openDemo(page, 'business-tower', 'colaborador');
    let requests = 0;
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await page.route('**/api/v1/demo/portal', async (route) => {
      requests += 1;
      await gate;
      await route.continue();
    });
    await sair(page).dblclick();
    await expect(sair(page)).toBeDisabled();
    await expect(encerrar(page)).toBeDisabled();
    release();
    await expectPublicPortals(page);
    expect(requests).toBe(1);
  });

  test('sessão demonstrativa expirada leva aos portais públicos', async ({ page }) => {
    const demoSlug = await openDemo(page, 'business-tower', 'colaborador');
    await expirePortalSessions(demoSlug);
    await sair(page).click();
    await expectPublicPortals(page);
  });

  for (const [nome, destino] of [
    ['notícias', (page) => page.locator('#portal-menu a', { hasText: 'Notícias' })],
    ['minha conta', (page) => page.locator('.portal-user-chip')],
  ]) {
    test(`demonstração expirada ao abrir ${nome} informa o encerramento`, async ({ page }) => {
      const demoSlug = await openDemo(page, 'business-tower', 'colaborador');
      await expirePortalSessions(demoSlug);
      await destino(page).click();
      await expectDemoEnded(page);
    });
  }

  test('demonstração removida com a página aberta informa o encerramento', async ({ page }) => {
    const demoSlug = await openDemo(page, 'residencial-aurora', 'morador');
    await removeDemo(demoSlug);
    await page.locator('#portal-menu a', { hasText: 'Enquetes' }).click();
    await expectDemoEnded(page);
  });

  test('conteúdo inexistente não é confundido com demonstração encerrada', async ({ page }) => {
    const demoSlug = await openDemo(page, 'business-tower', 'colaborador');
    for (const path of ['/noticias/noticia-que-nao-existe', '/enquetes/999999999', '/secao-inexistente']) {
      await page.evaluate((target) => {
        const link = document.createElement('a');
        link.href = target;
        link.dataset.portalLink = '';
        document.body.append(link);
        link.click();
        link.remove();
      }, `/blog/${demoSlug}${path}`);
      await expect(page.locator('main h1')).toHaveText('Conteúdo não encontrado');
      await expect(page.getByText('Demonstração encerrada')).toHaveCount(0);
      await expect(sair(page)).toBeVisible();
      await page.getByRole('link', { name: 'Voltar ao início' }).click();
      await expect(page.locator('.portal-hero')).toBeVisible();
    }
    await sair(page).click();
    await expectPublicPortals(page);
  });

  test('conta não demonstrativa com sessão expirada sai normalmente', async ({ page }) => {
    const slug = 'e2e-saida-residencial';
    const conta = accountOf(slug, 'morador');
    await signIn(page, slug, conta.email);
    await expirePortalSessions(slug);
    await sair(page).click();
    await expect(confirmacao(page)).toBeVisible();
    expect(await activeSession(page, slug)).toBeNull();
  });

  test('voltar pelo navegador após encerrar não reabre a demonstração', async ({ page }) => {
    const demoSlug = await openDemo(page, 'business-tower', 'colaborador');
    await page.locator('.portal-user-chip').click();
    await expect(page.locator('main h1')).toHaveText('Minha conta');
    await sair(page).click();
    await expectPublicPortals(page);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${demoSlug}$`));
    await expect(page.locator('h1')).toHaveText('Página não encontrada');
    await page.getByRole('link', { name: 'Portais públicos' }).click();
    await expectPublicPortals(page);
  });

  test('painel demonstrativo simultâneo continua ativo e com a cópia preservada', async ({ page }) => {
    await startDemo(page);
    for (const button of [sair, encerrar]) {
      const demoSlug = await openDemo(page, 'business-tower', 'colaborador');
      await button(page).click();
      await expectPublicPortals(page);
      expect(await condominioExists(demoSlug)).toBe(true);
      expect(await activeSession(page, demoSlug)).toBeNull();
      expect((await page.request.get('/api/v1/auth/me')).status()).toBe(200);
    }
  });

  for (const [nome, method, path] of [
    ['encerra', 'DELETE', '/api/v1/demo/sessoes'],
    ['restaura', 'POST', '/api/v1/demo/restaurar'],
  ]) {
    test(`Sair conclui quando o painel ${nome} a demonstração antes`, async ({ page }) => {
      await startDemo(page);
      const portal = await page.context().newPage();
      await openDemo(portal, 'business-tower', 'colaborador');
      const status = await page.evaluate(
        async ([verb, url]) => {
          const me = await fetch('/api/v1/auth/me').then((response) => response.json());
          const response = await fetch(url, {
            method: verb,
            headers: { 'X-CSRF-Token': me.data.csrfToken },
          });
          return response.status;
        },
        [method, path]
      );
      expect(status).toBe(204);
      await trackPanelDemo(page);
      await sair(portal).click();
      await expectPublicPortals(portal);
    });
  }

  test('portal despublicado continua restrito depois da saída', async ({ page }) => {
    const slug = 'e2e-saida-misto';
    const conta = accountOf(slug, 'morador');
    await signIn(page, slug, conta.email);
    await setPortalPublished(slug, false);
    try {
      await sair(page).click();
      await expect(confirmacao(page)).toBeVisible();
      expect((await page.request.get(`/api/v1/publico/condominios/${slug}`)).status()).toBe(404);
      expect((await page.request.get(`/blog/${slug}`)).status()).toBe(404);
    } finally {
      await setPortalPublished(slug, true);
    }
  });
});
