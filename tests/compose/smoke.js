import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.SMOKE_BASE_URL ?? 'http://localhost:3001';
const STATE_FILE = process.env.SMOKE_STATE_FILE;
const ADMIN = { email: process.env.SMOKE_ADMIN_EMAIL, senha: process.env.SMOKE_ADMIN_PASSWORD };
const PORTAIS = ['business-tower', 'residencial-aurora', 'urban-life'];
const PORTAL_SLUG = 'residencial-aurora';
const PUBLIC_API = `/api/v1/publico/condominios/${PORTAL_SLUG}`;
const PORTAL_API = `/api/v1/portal/${PORTAL_SLUG}`;
const SEED_DIR = path.resolve(import.meta.dirname, '..', '..', 'public', 'assets', 'seed');
const FOTOS = fs.readdirSync(SEED_DIR).filter((file) => file.startsWith('foto-'));

const sha256 = (content) => crypto.createHash('sha256').update(content).digest('hex');

function createClient() {
  const cookies = new Map();
  let csrfToken = null;

  async function send(method, url, { json, form } = {}) {
    const headers = { Origin: BASE_URL };
    if (cookies.size > 0) {
      headers.Cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    if (csrfToken && method !== 'GET') headers['X-CSRF-Token'] = csrfToken;
    if (json) headers['Content-Type'] = 'application/json';
    const response = await fetch(new URL(url, BASE_URL), {
      method,
      headers,
      body: form ?? (json ? JSON.stringify(json) : undefined),
      redirect: 'manual',
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const separator = pair.indexOf('=');
      cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return response;
  }

  async function expectStatus(method, url, status, options) {
    const response = await send(method, url, options);
    if (response.status !== status) {
      throw new Error(
        `${method} ${url}: esperado ${status}, recebido ${response.status} ${(await response.text()).slice(0, 300)}`
      );
    }
    return response;
  }

  return {
    status: expectStatus,
    data: async (method, url, status = 200, options = {}) =>
      (await (await expectStatus(method, url, status, options)).json()).data,
    bytes: async (url) => Buffer.from(await (await expectStatus('GET', url, 200)).arrayBuffer()),
    loadPortalSession: async (slug) => {
      const { data } = await (await expectStatus('GET', `/api/v1/portal/${slug}/sessao`, 200)).json();
      csrfToken = data?.csrfToken ?? null;
      return data;
    },
    loadSession: async () => {
      const { data } = await (await expectStatus('GET', '/api/v1/auth/me', 200)).json();
      csrfToken = data.csrfToken;
      return data;
    },
  };
}

function readState() {
  return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
}

function mergeState(values) {
  const current = fs.existsSync(STATE_FILE) ? readState() : {};
  fs.writeFileSync(STATE_FILE, JSON.stringify({ ...current, ...values }), { mode: 0o600 });
}

async function loginAdmin() {
  const client = createClient();
  await client.status('POST', '/api/v1/auth/login', 200, { json: ADMIN });
  const session = await client.loadSession();
  const { id } = session.condominios.find((item) => item.slug === PORTAL_SLUG);
  return { client, tenant: `/api/v1/condominios/${id}` };
}

async function step(name, action) {
  await action();
  console.log(`OK    ${name}`);
}

async function checkApplication() {
  const client = createClient();
  const health = await (await client.status('GET', '/healthz', 200)).json();
  assert.equal(health.banco, 'ok');
  for (const page of ['/', '/admin/login', '/blog', '/api/docs/']) {
    await client.status('GET', page, 200);
  }
  await client.status('GET', '/api/v1/auth/me', 401);
}

async function checkPortals() {
  const client = createClient();
  const condominios = await client.data('GET', '/api/v1/publico/condominios');
  assert.deepEqual(condominios.map((item) => item.slug).sort(), PORTAIS);
  const imageUrls = new Set();
  for (const slug of PORTAIS) {
    const html = await (await client.status('GET', `/blog/${slug}`, 200)).text();
    const { nome } = condominios.find((item) => item.slug === slug);
    assert.ok(html.includes(nome), `página do portal ${slug} sem o nome do condomínio`);
    const api = `/api/v1/publico/condominios/${slug}`;
    for (const list of [
      'noticias?pageSize=24',
      'eventos?quando=futuros&pageSize=24',
      'eventos?quando=passados&pageSize=24',
    ]) {
      for (const item of await client.data('GET', `${api}/${list}`)) {
        if (item.imagem_url) imageUrls.add(item.imagem_url);
      }
    }
  }
  const served = new Set();
  for (const url of imageUrls) {
    served.add(sha256(await client.bytes(url)));
  }
  const missing = FOTOS.filter((file) => !served.has(sha256(fs.readFileSync(path.join(SEED_DIR, file)))));
  assert.deepEqual(missing, [], 'fotografias não servidas pelos portais');
}

function imageForm(finalidade) {
  const form = new FormData();
  const content = fs.readFileSync(path.join(SEED_DIR, FOTOS[0]));
  form.set('finalidade', finalidade);
  form.set('arquivo', new Blob([content], { type: 'image/webp' }), 'imagem.webp');
  return form;
}

async function checkDemo() {
  const client = createClient();
  const response = await client.status('POST', '/api/v1/demo/sessoes', 201);
  const [cookie] = response.headers.getSetCookie();
  assert.match(cookie, /^__Host-condosync_sid=.*HttpOnly.*Secure/i);
  const session = await client.loadSession();
  assert.equal(session.admin.demo, true);
  assert.equal(session.condominios.length, 3);
  const tenant = `/api/v1/condominios/${session.condominios[0].id}`;
  await client.data('GET', `${tenant}/dashboard`);
  await client.data('POST', `${tenant}/funcionarios`, 201, {
    json: { nome: 'Funcionário Fictício', cargo: 'Apoio' },
  });
  const image = await client.data('POST', `${tenant}/arquivos`, 201, { form: imageForm('noticia') });
  assert.ok((await client.bytes(image.url)).length > 0);
  await createClient().status('GET', image.url, 404);
  await client.status('DELETE', '/api/v1/demo/sessoes', 204);
  await client.status('GET', '/api/v1/auth/me', 401);
  await createClient().status('POST', '/api/v1/demo/portal', 201, {
    json: { slug: 'residencial-aurora', perfil: 'morador' },
  });
}

async function createPersistentImage() {
  const { client, tenant } = await loginAdmin();
  const image = await client.data('POST', `${tenant}/arquivos`, 201, { form: imageForm('noticia') });
  const noticia = await client.data('POST', `${tenant}/noticias`, 201, {
    json: {
      titulo: 'Verificação de persistência',
      conteudo: 'Publicação fictícia criada pela verificação automatizada.',
      categoria: 'comunicado',
      status: 'publicado',
      imagem_arquivo_id: image.id,
    },
  });
  const hash = sha256(await createClient().bytes(image.url));
  mergeState({ noticia: { id: noticia.id, slug: noticia.slug, url: image.url, hash } });
}

async function checkPersistentImage() {
  const { noticia: expected } = readState();
  const client = createClient();
  const noticia = await client.data('GET', `${PUBLIC_API}/noticias/${expected.slug}`);
  assert.equal(noticia.imagem_url, expected.url);
  assert.equal(sha256(await client.bytes(expected.url)), expected.hash);
}

async function checkReports() {
  const { client, tenant } = await loginAdmin();
  const [enquete] = await client.data('GET', `${tenant}/enquetes?pageSize=1`);
  for (const report of [
    'ocupacao-unidades',
    'moradores-por-unidade',
    `enquete-resultados.pdf?enquete_id=${enquete.id}`,
  ]) {
    const url = `${tenant}/relatorios/${report.includes('.pdf') ? report : `${report}.pdf`}`;
    const pdf = await client.bytes(url);
    assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.match(pdf.subarray(-16).toString('latin1'), /%%EOF/);
  }
  await client.status('POST', '/api/v1/auth/logout', 204);
  await client.status('GET', '/api/v1/auth/me', 401);
}

async function loginPortal(email, senha) {
  const client = createClient();
  await client.status('POST', `${PORTAL_API}/login`, 200, { json: { email, senha } });
  await client.loadPortalSession(PORTAL_SLUG);
  return client;
}

async function castVote() {
  const { client: admin, tenant } = await loginAdmin();
  const enquete = (await createClient().data('GET', `${PUBLIC_API}/enquetes`)).find(
    (item) => item.situacao === 'aberta'
  );
  const moradores = await admin.data('GET', `${tenant}/moradores?pageSize=100`);
  const senha = `Voto${crypto.randomBytes(8).toString('hex')}9A`;
  for (const morador of moradores) {
    const acesso = await admin.data('POST', `${tenant}/moradores/${morador.id}/portal`);
    const temporario = await loginPortal(acesso.email, acesso.senha_temporaria);
    await temporario.status('POST', `${PORTAL_API}/senha`, 204, {
      json: { senha_atual: acesso.senha_temporaria, nova_senha: senha },
    });
    const client = await loginPortal(acesso.email, senha);
    const participacoes = await client.data('GET', `${PORTAL_API}/participacoes`);
    if (participacoes.some((item) => item.enquete_id === enquete.id)) continue;
    const voto = { opcao_id: enquete.opcoes[0].id };
    await client.status('POST', `${PORTAL_API}/enquetes/${enquete.id}/votos`, 201, { json: voto });
    mergeState({ voto: { email: acesso.email, senha, enqueteId: enquete.id, ...voto } });
    return;
  }
  assert.fail('nenhum morador elegível sem voto na enquete aberta');
}

async function checkVote() {
  const { voto } = readState();
  const client = await loginPortal(voto.email, voto.senha);
  const participacoes = await client.data('GET', `${PORTAL_API}/participacoes`);
  assert.equal(participacoes.filter((item) => item.enquete_id === voto.enqueteId).length, 1);
  await client.status('POST', `${PORTAL_API}/enquetes/${voto.enqueteId}/votos`, 409, {
    json: { opcao_id: voto.opcao_id },
  });
  await client.status('POST', `${PORTAL_API}/logout`, 204);
  assert.equal(await client.loadPortalSession(PORTAL_SLUG), null);
}

async function discardPublication() {
  const { client, tenant } = await loginAdmin();
  const { noticia } = readState();
  await client.status('DELETE', `${tenant}/noticias/${noticia.id}`, 200);
  await createClient().status('GET', `${PUBLIC_API}/noticias/${noticia.slug}`, 404);
}

const PHASES = {
  inicial: [
    ['aplicação e health check', checkApplication],
    ['três portais e 29 fotografias', checkPortals],
    ['ambiente demonstrativo do painel e do portal', checkDemo],
    ['login administrativo e publicação com imagem enviada', createPersistentImage],
    ['imagem enviada disponível no portal', checkPersistentImage],
    ['relatórios em PDF e encerramento da sessão administrativa', checkReports],
    ['acesso de morador, troca de senha e voto', castVote],
    ['voto único e encerramento da sessão do portal', checkVote],
  ],
  persistencia: [
    ['aplicação e health check', checkApplication],
    ['três portais e 29 fotografias', checkPortals],
    ['imagem enviada preservada', checkPersistentImage],
    ['relatórios em PDF e sessão administrativa', checkReports],
    ['voto e acesso do morador preservados', checkVote],
  ],
  perda: [['publicação removida depois do backup', discardPublication]],
};

const phase = PHASES[process.argv[2]];
if (!phase || !STATE_FILE || !ADMIN.email || !ADMIN.senha) {
  console.error(
    'Uso: node tests/compose/smoke.js inicial|persistencia|perda (defina SMOKE_STATE_FILE, SMOKE_ADMIN_EMAIL e SMOKE_ADMIN_PASSWORD)'
  );
  process.exit(1);
}
assert.equal(FOTOS.length, 29);
for (const [name, action] of phase) {
  await step(name, action);
}
