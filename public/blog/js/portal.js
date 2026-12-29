import { el, icon, setChildren } from '/admin/js/dom.js';
import { formatDate, formatDateTime, formatNumber, formatTime, label } from '/admin/js/format.js';
import {
  clearSessionNotice,
  demoOffer,
  isDemoPortal,
  renderAccount,
  renderDemoBanner,
  renderLogin,
  renderUserArea,
  votePanel,
} from './account.js';
import { createPortalSession, demoConfig } from './session.js';

const slug = document.querySelector('meta[name="condosync-portal"]').content;
const main = document.getElementById('conteudo');
const base = `/blog/${slug}`;
const apiBase = `/api/v1/publico/condominios/${encodeURIComponent(slug)}`;
const DEMO_CHECKED_SECTIONS = new Set(['entrar', 'minha-conta']);
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
let portalInfo = null;
let currentChart = null;
let routeSeq = 0;
let demoEnded = false;
let hadSession = false;

function viewFor(seq) {
  return (...nodes) => {
    if (seq === routeSeq) setChildren(main, ...nodes);
  };
}
const session = createPortalSession(slug);
const ctx = {
  session,
  slug,
  main,
  link,
  navigate,
  demo: null,
  get portalInfo() {
    return portalInfo;
  },
};

function navigate(path, { replace = false } = {}) {
  const url = `${base}${path}`;
  if (replace) window.history.replaceState({}, '', url);
  else window.history.pushState({}, '', url);
  window.scrollTo(0, 0);
  return route().then(() => main.focus({ preventScroll: true }));
}

class NotFoundError extends Error {}

async function fetchJson(path, params = {}) {
  const url = new URL(`${apiBase}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  }
  const response = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
  if (response.status === 404) throw new NotFoundError();
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error?.message || 'Não foi possível carregar o conteúdo.');
  }
  return response.json();
}

function zonedDayParts(value) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'numeric' })
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value])
  );
  return { day: parts.day, month: MONTHS_SHORT[Number(parts.month) - 1] };
}

function link(path, attributes, ...children) {
  return el('a', { href: `${base}${path}`, 'data-portal-link': '', ...attributes }, ...children);
}

function paragraphs(text) {
  return String(text ?? '')
    .split(/\n{2,}|\r\n\r\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => el('p', { text: paragraph }));
}

function sectionTitle(title, action, level = 'h2') {
  return el(
    'div',
    { class: 'portal-section-title' },
    el(level, { class: 'h2', text: title }),
    action ?? null
  );
}

function newsCard(item, featured = false) {
  return link(
    `/noticias/${item.slug}`,
    { class: `news-card ${featured ? 'featured' : ''}`.trim() },
    el('img', { src: item.imagem_url || '/assets/img/og-condosync.png', alt: '', loading: 'lazy' }),
    el(
      'div',
      { class: 'news-body' },
      el('span', { class: 'category-tag', text: label('categoria_noticia', item.categoria) }),
      el('h3', { text: item.titulo }),
      el('p', { text: item.resumo ?? '' }),
      el('div', { class: 'news-meta mt-3', text: `${formatDate(item.publicado_em)} · ${item.autor_nome}` })
    )
  );
}

function eventItem(item) {
  const { day, month } = zonedDayParts(item.inicio);
  return link(
    `/eventos/${item.slug}`,
    { class: `event-item ${item.futuro ? '' : 'past'}`.trim() },
    el(
      'div',
      { class: 'event-date', 'aria-hidden': 'true' },
      el('strong', { text: day }),
      el('span', { text: month })
    ),
    el(
      'div',
      { class: 'min-w-0' },
      el('div', { class: 'fw-bold', text: item.titulo }),
      el(
        'div',
        { class: 'news-meta' },
        icon('clock', 'me-1'),
        `${formatDate(item.inicio)} às ${formatTime(item.inicio)}`,
        item.local_nome ? ' · ' : '',
        item.local_nome ? icon('geo-alt', 'me-1') : null,
        item.local_nome ?? ''
      ),
      item.status === 'cancelado'
        ? el('span', { class: 'badge text-bg-secondary mt-1', text: 'Cancelado' })
        : null
    )
  );
}

function pollBars(poll) {
  if (!poll.resultados_publicos) {
    return el('p', {
      class: 'news-meta mb-0',
      text: 'Os resultados desta enquete serão divulgados pela administração.',
    });
  }
  const total = poll.total_votos || 0;
  return el(
    'div',
    {},
    poll.opcoes.map((option) => {
      const percent = total ? Math.round((option.votos / total) * 100) : 0;
      const fill = el('div', { class: 'bar-fill' });
      fill.style.width = `${percent}%`;
      return el(
        'div',
        { class: 'poll-bar' },
        el(
          'div',
          { class: 'd-flex justify-content-between small' },
          el('span', { text: option.texto }),
          el(
            'span',
            {},
            el('strong', { text: `${percent}%` }),
            el('span', { class: 'news-meta ms-2', text: `${formatNumber(option.votos)} voto(s)` })
          )
        ),
        el(
          'div',
          {
            class: 'bar-track',
            role: 'progressbar',
            'aria-valuenow': percent,
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-label': option.texto,
          },
          fill
        )
      );
    }),
    el('div', { class: 'news-meta', text: `${formatNumber(total)} participação(ões) no total` })
  );
}

function pollCard(poll, participated = new Set()) {
  return el(
    'div',
    { class: 'poll-card' },
    el(
      'div',
      { class: 'd-flex flex-wrap gap-2 align-items-center' },
      el('span', {
        class: `portal-status status-${poll.situacao}`,
        text: label('situacao_enquete', poll.situacao),
      }),
      participated.has(poll.id)
        ? el('span', { class: 'portal-status status-participou' }, icon('check2', 'me-1'), 'Você participou')
        : null
    ),
    el(
      'h3',
      { class: 'mt-1' },
      link(`/enquetes/${poll.id}`, { class: 'text-reset text-decoration-none' }, poll.pergunta)
    ),
    el('div', { class: 'news-meta mb-3', text: `${formatDate(poll.inicio)} a ${formatDate(poll.fim)}` }),
    pollBars(poll),
    poll.situacao === 'aberta'
      ? link(
          `/enquetes/${poll.id}`,
          { class: 'btn btn-sm btn-outline-primary mt-3' },
          participated.has(poll.id) ? 'Ver resultado' : 'Participar'
        )
      : null
  );
}

async function participatedPolls() {
  if (!session.current) return new Set();
  try {
    return new Set((await session.history()).map((item) => item.enquete_id));
  } catch {
    return new Set();
  }
}

function empty(message) {
  return el('div', { class: 'portal-empty' }, icon('journal', 'fs-2 d-block mb-2'), message);
}

function pagination(meta, onPage) {
  if (meta.totalPages <= 1) return null;
  const items = [];
  for (let page = 1; page <= meta.totalPages; page += 1) {
    items.push(
      el(
        'li',
        { class: `page-item ${page === meta.page ? 'active' : ''}` },
        el('button', {
          type: 'button',
          class: 'page-link',
          text: String(page),
          'aria-current': page === meta.page ? 'page' : null,
          onclick: () => onPage(page),
        })
      )
    );
  }
  return el(
    'nav',
    { 'aria-label': 'Paginação', class: 'mt-4' },
    el('ul', { class: 'pagination justify-content-center' }, items)
  );
}

async function renderHome() {
  const show = viewFor(routeSeq);
  const [{ data }, participated] = await Promise.all([fetchJson(''), participatedPolls()]);
  const condominio = data.condominio;
  const hero = el(
    'section',
    { class: 'portal-hero' },
    condominio.capa_url ? el('img', { class: 'portal-hero-image', src: condominio.capa_url, alt: '' }) : null,
    el(
      'div',
      { class: 'container' },
      el('span', {
        class: 'badge rounded-pill text-bg-light mb-3',
        text: label('tipo_condominio', condominio.tipo),
      }),
      el('h1', { text: condominio.portal_slogan || condominio.nome }),
      el('p', { text: condominio.descricao ?? '' }),
      el(
        'div',
        { class: 'portal-stats' },
        el(
          'div',
          {},
          el('strong', { text: formatNumber(data.numeros.unidades) }),
          el('span', { text: 'unidades' })
        ),
        el(
          'div',
          {},
          el('strong', { text: formatNumber(data.numeros.areas_comuns) }),
          el('span', { text: 'áreas comuns' })
        ),
        data.numeros.empresas
          ? el(
              'div',
              {},
              el('strong', { text: formatNumber(data.numeros.empresas) }),
              el('span', { text: 'empresas' })
            )
          : null
      ),
      session.current ? null : demoOffer(ctx)
    )
  );
  const featured = data.destaques[0] ?? data.noticias[0];
  const seen = new Set([featured?.id]);
  const secondary = [...data.destaques, ...data.noticias]
    .filter((item) => !seen.has(item.id) && seen.add(item.id))
    .slice(0, 4);
  const newsSection = el(
    'section',
    { class: 'portal-section' },
    el(
      'div',
      { class: 'container' },
      sectionTitle('Últimas notícias', link('/noticias', {}, 'Todas as notícias ', icon('arrow-right'))),
      featured
        ? el(
            'div',
            { class: 'row g-4' },
            el('div', { class: 'col-lg-6' }, newsCard(featured, true)),
            el(
              'div',
              { class: 'col-lg-6' },
              el(
                'div',
                { class: 'row g-4' },
                secondary.map((item) => el('div', { class: 'col-sm-6' }, newsCard(item)))
              )
            )
          )
        : empty('Nenhuma notícia publicada ainda.')
    )
  );
  const extra = el('div', { class: 'row g-4' });
  if (condominio.portal_mostrar_eventos) {
    extra.append(
      el(
        'div',
        { class: 'col-lg-6' },
        sectionTitle('Agenda', link('/eventos', {}, 'Ver agenda ', icon('arrow-right'))),
        data.eventos.length ? el('div', {}, data.eventos.map(eventItem)) : empty('Nenhum evento agendado.')
      )
    );
  }
  if (condominio.portal_mostrar_enquetes) {
    extra.append(
      el(
        'div',
        { class: 'col-lg-6' },
        sectionTitle('Enquetes', link('/enquetes', {}, 'Ver todas ', icon('arrow-right'))),
        data.enquetes.length
          ? el(
              'div',
              { class: 'd-grid gap-3' },
              data.enquetes.slice(0, 2).map((poll) => pollCard(poll, participated))
            )
          : empty('Nenhuma enquete pública.')
      )
    );
  }
  show(
    hero,
    newsSection,
    extra.children.length
      ? el('section', { class: 'portal-section pt-0' }, el('div', { class: 'container' }, extra))
      : null
  );
}

async function renderNewsList() {
  const show = viewFor(routeSeq);
  const params = new URLSearchParams(window.location.search);
  const state = {
    page: Number(params.get('page')) || 1,
    categoria: params.get('categoria') || '',
    q: params.get('q') || '',
  };
  const grid = el('div', { class: 'row g-4' });
  const filters = el('div', { class: 'portal-filters d-flex flex-wrap gap-2 mb-4' });
  const search = el('input', {
    type: 'search',
    class: 'form-control',
    placeholder: 'Buscar notícias…',
    value: state.q,
    'aria-label': 'Buscar notícias',
  });
  const pager = el('div');

  async function load() {
    const query = new URLSearchParams();
    if (state.page > 1) query.set('page', state.page);
    if (state.categoria) query.set('categoria', state.categoria);
    if (state.q) query.set('q', state.q);
    window.history.replaceState({}, '', `${base}/noticias${query.toString() ? `?${query}` : ''}`);
    const response = await fetchJson('/noticias', {
      page: state.page,
      pageSize: 9,
      categoria: state.categoria,
      q: state.q,
    });
    setChildren(
      filters,
      el('button', {
        type: 'button',
        class: `btn ${state.categoria ? 'btn-outline-secondary' : 'btn-dark'}`,
        text: 'Todas',
        onclick: () => {
          state.categoria = '';
          state.page = 1;
          load();
        },
      }),
      ...response.categorias.map((item) =>
        el('button', {
          type: 'button',
          class: `btn ${state.categoria === item.categoria ? 'btn-dark' : 'btn-outline-secondary'}`,
          text: `${label('categoria_noticia', item.categoria)} (${item.total})`,
          'aria-pressed': String(state.categoria === item.categoria),
          onclick: () => {
            state.categoria = item.categoria;
            state.page = 1;
            load();
          },
        })
      )
    );
    setChildren(
      grid,
      ...(response.data.length
        ? response.data.map((item) => el('div', { class: 'col-md-6 col-lg-4' }, newsCard(item)))
        : [el('div', { class: 'col-12' }, empty('Nenhuma notícia encontrada.'))])
    );
    setChildren(
      pager,
      pagination(response.meta, (page) => {
        state.page = page;
        load();
        window.scrollTo(0, 0);
      }) ?? ''
    );
  }

  let timer;
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.q = search.value.trim();
      state.page = 1;
      load();
    }, 300);
  });
  show(
    el(
      'section',
      { class: 'portal-section' },
      el(
        'div',
        { class: 'container' },
        sectionTitle('Notícias', el('div', { class: 'w-auto' }, search), 'h1'),
        filters,
        grid,
        pager
      )
    )
  );
  await load();
}

async function renderNewsItem(newsSlug) {
  const show = viewFor(routeSeq);
  const { data } = await fetchJson(`/noticias/${encodeURIComponent(newsSlug)}`);
  show(
    el(
      'section',
      { class: 'portal-section' },
      el(
        'div',
        { class: 'container' },
        el(
          'article',
          { class: 'article' },
          el(
            'nav',
            { 'aria-label': 'Trilha', class: 'mb-3' },
            link('/noticias', {}, icon('arrow-left', 'me-1'), 'Notícias')
          ),
          el('span', { class: 'category-tag', text: label('categoria_noticia', data.categoria) }),
          el('h1', { class: 'mt-2', text: data.titulo }),
          data.resumo ? el('p', { class: 'article-lead', text: data.resumo }) : null,
          el('div', {
            class: 'news-meta',
            text: `Publicado em ${formatDateTime(data.publicado_em)} · ${data.autor_nome}`,
          }),
          data.imagem_url ? el('img', { class: 'article-cover', src: data.imagem_url, alt: '' }) : null,
          el('div', { class: 'article-content mt-4' }, paragraphs(data.conteudo))
        ),
        data.relacionadas?.length
          ? el(
              'div',
              { class: 'mt-5' },
              sectionTitle('Leia também'),
              el(
                'div',
                { class: 'row g-4' },
                data.relacionadas.map((item) => el('div', { class: 'col-md-4' }, newsCard(item)))
              )
            )
          : null
      )
    )
  );
}

async function renderEvents() {
  const show = viewFor(routeSeq);
  const params = new URLSearchParams(window.location.search);
  let quando = params.get('quando') === 'passados' ? 'passados' : 'futuros';
  let page = 1;
  const list = el('div');
  const pager = el('div');
  const tabs = el('div', { class: 'portal-filters d-flex gap-2 mb-3' });
  async function load() {
    window.history.replaceState({}, '', `${base}/eventos${quando === 'passados' ? '?quando=passados' : ''}`);
    setChildren(
      tabs,
      ...[
        ['futuros', 'Próximos'],
        ['passados', 'Realizados'],
      ].map(([value, text]) =>
        el('button', {
          type: 'button',
          class: `btn ${quando === value ? 'btn-dark' : 'btn-outline-secondary'}`,
          text,
          'aria-pressed': String(quando === value),
          onclick: () => {
            quando = value;
            page = 1;
            load();
          },
        })
      )
    );
    const response = await fetchJson('/eventos', { quando, page, pageSize: 10 });
    setChildren(
      list,
      ...(response.data.length
        ? response.data.map(eventItem)
        : [empty(quando === 'futuros' ? 'Nenhum evento agendado.' : 'Nenhum evento realizado.')])
    );
    setChildren(
      pager,
      pagination(response.meta, (next) => {
        page = next;
        load();
      }) ?? ''
    );
  }
  show(
    el(
      'section',
      { class: 'portal-section' },
      el(
        'div',
        { class: 'container' },
        el('div', { class: 'article' }, sectionTitle('Agenda de eventos', null, 'h1'), tabs, list, pager)
      )
    )
  );
  await load();
}

async function renderEventItem(eventSlug) {
  const show = viewFor(routeSeq);
  const { data } = await fetchJson(`/eventos/${encodeURIComponent(eventSlug)}`);
  show(
    el(
      'section',
      { class: 'portal-section' },
      el(
        'div',
        { class: 'container' },
        el(
          'article',
          { class: 'article' },
          el(
            'nav',
            { 'aria-label': 'Trilha', class: 'mb-3' },
            link('/eventos', {}, icon('arrow-left', 'me-1'), 'Agenda')
          ),
          el('span', {
            class: 'category-tag',
            text:
              data.status === 'cancelado'
                ? 'Evento cancelado'
                : data.futuro
                  ? 'Próximo evento'
                  : 'Evento realizado',
          }),
          el('h1', { class: 'mt-2', text: data.titulo }),
          el(
            'div',
            { class: 'd-flex flex-wrap gap-3 news-meta fs-6' },
            el(
              'span',
              {},
              icon('calendar-event', 'me-1'),
              data.fim
                ? `${formatDateTime(data.inicio)} – ${formatTime(data.fim)}`
                : formatDateTime(data.inicio)
            ),
            data.local_nome ? el('span', {}, icon('geo-alt', 'me-1'), data.local_nome) : null
          ),
          data.imagem_url ? el('img', { class: 'article-cover', src: data.imagem_url, alt: '' }) : null,
          el('div', { class: 'article-content mt-4' }, paragraphs(data.descricao))
        )
      )
    )
  );
}

async function renderPolls() {
  const show = viewFor(routeSeq);
  const [response, participated] = await Promise.all([
    fetchJson('/enquetes', { pageSize: 24 }),
    participatedPolls(),
  ]);
  show(
    el(
      'section',
      { class: 'portal-section' },
      el(
        'div',
        { class: 'container' },
        sectionTitle('Enquetes', null, 'h1'),
        el('p', {
          class: 'news-meta mb-4',
          text: session.current
            ? 'Escolha uma enquete aberta para votar. Cada pessoa vota uma única vez e o voto é secreto.'
            : 'Moradores e colaboradores votam pela área exclusiva do portal; votos presenciais são registrados pela administração. Os resultados divulgados ficam abertos a todos.',
        }),
        response.data.length
          ? el(
              'div',
              { class: 'row g-4' },
              response.data.map((poll) => el('div', { class: 'col-md-6' }, pollCard(poll, participated)))
            )
          : empty('Nenhuma enquete pública.')
      )
    )
  );
}

function resultsChart(holder, data) {
  const total = data.total_votos || 0;
  const canvas = el('canvas', {
    role: 'img',
    'aria-label': data.opcoes
      .map(
        (option) =>
          `${option.texto}: ${option.votos} voto(s), ${total ? Math.round((option.votos / total) * 100) : 0}%`
      )
      .join('; '),
  });
  const box = el('div', { class: 'portal-chart' }, canvas);
  box.style.height = `${Math.max(160, data.opcoes.length * 52 + 40)}px`;
  holder.append(box);
  if (!window.Chart) return;
  const styles = getComputedStyle(document.body);
  const accent = styles.getPropertyValue('--portal-accent').trim() || '#0f766e';
  currentChart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: data.opcoes.map((option) => option.texto),
      datasets: [
        {
          label: 'Votos',
          data: data.opcoes.map((option) => option.votos),
          backgroundColor: accent,
          borderRadius: 8,
          maxBarThickness: 34,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : undefined,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (item) =>
              `${item.raw} voto(s) · ${total ? ((item.raw / total) * 100).toFixed(1).replace('.', ',') : '0'}%`,
          },
        },
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: { precision: 0, color: styles.color },
          grid: { color: 'rgba(127,127,127,.15)' },
        },
        y: { ticks: { color: styles.color }, grid: { display: false } },
      },
    },
  });
}

async function renderPollItem(pollId, { justVoted = false } = {}) {
  const show = viewFor(routeSeq);
  if (!/^\d+$/.test(pollId)) throw new NotFoundError();
  const { data } = await fetchJson(`/enquetes/${pollId}`);
  const results = el('div', { class: 'portal-panel' }, el('h2', { class: 'h5', text: 'Resultado' }));
  const participation = await votePanel(ctx, data, {
    justVoted,
    onVoted: async () => {
      currentChart?.destroy();
      currentChart = null;
      await renderPollItem(pollId, { justVoted: true });
    },
  });
  show(
    el(
      'section',
      { class: 'portal-section' },
      el(
        'div',
        { class: 'container' },
        el(
          'nav',
          { 'aria-label': 'Trilha', class: 'mb-3' },
          link('/enquetes', {}, icon('arrow-left', 'me-1'), 'Enquetes')
        ),
        el(
          'div',
          { class: 'row g-4' },
          el(
            'div',
            { class: 'col-lg-7' },
            el('span', {
              class: `portal-status status-${data.situacao}`,
              text: label('situacao_enquete', data.situacao),
            }),
            el('h1', { class: 'mt-2', text: data.pergunta }),
            el(
              'div',
              { class: 'news-meta mb-3' },
              icon('calendar-range', 'me-1'),
              `De ${formatDateTime(data.inicio)} a ${formatDateTime(data.fim)}`
            ),
            data.descricao ? el('p', { class: 'article-lead', text: data.descricao }) : null,
            results
          ),
          el('div', { class: 'col-lg-5' }, el('div', { class: 'portal-sticky' }, participation))
        )
      )
    )
  );
  if (data.resultados_publicos) {
    resultsChart(results, data);
    results.append(el('div', { class: 'mt-3' }, pollBars(data)));
    results.append(
      el('p', {
        class: 'small text-body-secondary mt-3 mb-0',
        text: 'Resultados agregados. Nenhuma escolha individual é divulgada.',
      })
    );
  } else {
    results.append(pollBars(data));
  }
}

async function renderAbout() {
  const show = viewFor(routeSeq);
  const { data } = await fetchJson('/sobre');
  show(
    el(
      'section',
      { class: 'portal-section' },
      el(
        'div',
        { class: 'container' },
        el(
          'article',
          { class: 'article' },
          el('h1', { text: `Sobre o ${data.nome}` }),
          data.portal_slogan ? el('p', { class: 'article-lead', text: data.portal_slogan }) : null,
          data.capa_url ? el('img', { class: 'article-cover', src: data.capa_url, alt: '' }) : null,
          el('div', { class: 'article-content' }, paragraphs(data.portal_sobre || data.descricao)),
          el(
            'dl',
            { class: 'row mt-4' },
            el('dt', { class: 'col-sm-3', text: 'Endereço' }),
            el('dd', {
              class: 'col-sm-9',
              text:
                [data.endereco, data.cidade && `${data.cidade}/${data.uf}`, data.cep]
                  .filter(Boolean)
                  .join(' · ') || '—',
            }),
            el('dt', { class: 'col-sm-3', text: 'Contato' }),
            el('dd', {
              class: 'col-sm-9',
              text:
                [data.portal_telefone_publico, data.portal_email_publico].filter(Boolean).join(' · ') || '—',
            })
          )
        )
      )
    )
  );
}

function renderNotFound() {
  const show = viewFor(routeSeq);
  show(
    el(
      'section',
      { class: 'portal-section' },
      el(
        'div',
        { class: 'container text-center' },
        el('h1', { class: 'h3', text: 'Conteúdo não encontrado' }),
        el('p', {
          class: 'news-meta',
          text: 'O conteúdo pode ter sido removido ou ainda não foi publicado.',
        }),
        link('', { class: 'btn btn-dark' }, 'Voltar ao início')
      )
    )
  );
}

function renderDemoEnded() {
  demoEnded = true;
  document.title = 'Demonstração encerrada — CondoSync';
  document.getElementById('portal-brand').href = '/blog';
  document.getElementById('portal-demo-banner').classList.add('d-none');
  document.getElementById('preview-banner').classList.add('d-none');
  setChildren(document.getElementById('portal-menu'));
  setChildren(document.getElementById('portal-user'));
  setChildren(
    main,
    el(
      'section',
      { class: 'portal-section' },
      el(
        'div',
        { class: 'container text-center' },
        el('h1', { class: 'h3', text: 'Demonstração encerrada' }),
        el('p', {
          class: 'news-meta',
          text: 'Esta cópia temporária foi encerrada, expirou ou não está mais disponível nesta sessão. Os portais públicos continuam abertos.',
        }),
        el('a', { class: 'btn btn-primary', href: '/blog', text: 'Ver portais públicos' })
      )
    )
  );
}

async function demoUnavailable() {
  if (!isDemoPortal(slug)) return false;
  try {
    await fetchJson('/sobre');
    return false;
  } catch (error) {
    return error instanceof NotFoundError;
  }
}

async function renderMissing() {
  const seq = routeSeq;
  const unavailable = await demoUnavailable();
  if (seq !== routeSeq) return;
  if (unavailable) renderDemoEnded();
  else renderNotFound();
}

function renderChrome(info) {
  document.getElementById('portal-name').textContent = info.nome;
  document.getElementById('portal-slogan').textContent =
    `${label('tipo_condominio', info.tipo)} · ${[info.cidade, info.uf].filter(Boolean).join('/')}`;
  if (info.logo_url) document.getElementById('portal-logo').src = info.logo_url;
  document.getElementById('portal-brand').href = base;
  document.getElementById('footer-name').textContent = info.nome;
  document.getElementById('footer-address').textContent = [
    info.endereco,
    info.cidade && `${info.cidade}/${info.uf}`,
  ]
    .filter(Boolean)
    .join(' · ');
  setChildren(
    document.getElementById('footer-contact'),
    info.portal_telefone_publico
      ? el('div', {}, icon('telephone', 'me-1'), info.portal_telefone_publico)
      : '',
    info.portal_email_publico
      ? el(
          'div',
          {},
          icon('envelope', 'me-1'),
          el('a', { href: `mailto:${info.portal_email_publico}`, text: info.portal_email_publico })
        )
      : ''
  );
  document.getElementById('preview-banner').classList.toggle('d-none', !info.preview);
  const menuItems = [
    ['', 'Início'],
    ['/noticias', 'Notícias'],
  ];
  if (info.portal_mostrar_eventos) menuItems.push(['/eventos', 'Eventos']);
  if (info.portal_mostrar_enquetes) menuItems.push(['/enquetes', 'Enquetes']);
  menuItems.push(['/sobre', 'Sobre']);
  setChildren(
    document.getElementById('portal-menu'),
    ...menuItems.map(([path, text]) => el('li', {}, link(path, { text, 'data-section': path || '/' })))
  );
}

function highlightMenu(section) {
  document.querySelectorAll('#portal-menu a').forEach((anchor) => {
    const active = anchor.dataset.section === (section ? `/${section}` : '/');
    if (active) {
      anchor.setAttribute('aria-current', 'page');
      centerInMenu(anchor);
    } else anchor.removeAttribute('aria-current');
  });
  updateMenuOverflow();
}

function centerInMenu(anchor) {
  const nav = anchor.closest('.portal-nav');
  if (!nav || nav.scrollWidth <= nav.clientWidth) return;
  const navBox = nav.getBoundingClientRect();
  const box = anchor.getBoundingClientRect();
  nav.scrollLeft += box.left - navBox.left - (navBox.width - box.width) / 2;
}

function updateMenuOverflow() {
  const nav = document.querySelector('.portal-nav');
  if (!nav) return;
  const remaining = nav.scrollWidth - nav.clientWidth - nav.scrollLeft;
  nav.classList.toggle('has-more-start', nav.scrollLeft > 4);
  nav.classList.toggle('has-more-end', remaining > 4);
}

function watchMenuOverflow() {
  const nav = document.querySelector('.portal-nav');
  if (!nav) return;
  nav.addEventListener('scroll', updateMenuOverflow, { passive: true });
  const recenter = () => {
    const current = nav.querySelector('[aria-current="page"]');
    if (current) centerInMenu(current);
    updateMenuOverflow();
  };
  const observer = new ResizeObserver(recenter);
  observer.observe(nav);
  observer.observe(document.getElementById('portal-menu'));
  document.fonts?.ready.then(recenter);
}

async function route() {
  routeSeq += 1;
  const seq = routeSeq;
  const show = viewFor(seq);
  clearSessionNotice();
  currentChart?.destroy();
  currentChart = null;
  const segments = window.location.pathname
    .slice(base.length)
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent);
  const [section, item] = segments;
  highlightMenu(section);
  show(
    el(
      'div',
      { class: 'container py-5 text-center' },
      el(
        'div',
        { class: 'spinner-border', role: 'status' },
        el('span', { class: 'visually-hidden', text: 'Carregando…' })
      )
    )
  );
  try {
    if (isDemoPortal(slug) && DEMO_CHECKED_SECTIONS.has(section)) await fetchJson('/sobre');
    if (seq !== routeSeq) return;
    if (!section) await renderHome();
    else if (section === 'noticias' && !item) await renderNewsList();
    else if (section === 'noticias') await renderNewsItem(item);
    else if (section === 'eventos' && !item && portalInfo.portal_mostrar_eventos) await renderEvents();
    else if (section === 'eventos' && item) await renderEventItem(item);
    else if (section === 'enquetes' && !item && portalInfo.portal_mostrar_enquetes) await renderPolls();
    else if (section === 'enquetes' && item) await renderPollItem(item);
    else if (section === 'sobre' && !item) await renderAbout();
    else if (section === 'entrar' && !item) await renderLogin(ctx);
    else if (section === 'minha-conta' && !item) await renderAccount(ctx);
    else await renderMissing();
    if (demoEnded) return;
    const heading = main.querySelector('h1');
    if (heading && segments.length) {
      document.title = heading.textContent.includes(portalInfo.nome)
        ? heading.textContent
        : `${heading.textContent} — ${portalInfo.nome}`;
    } else if (!segments.length) document.title = `${portalInfo.nome} — Portal do condomínio`;
  } catch (error) {
    if (error instanceof NotFoundError) {
      if (seq === routeSeq) await renderMissing();
    } else
      show(
        el(
          'div',
          { class: 'container py-5' },
          el('div', { class: 'alert alert-danger', text: error.message })
        )
      );
  }
}

document.addEventListener('click', (event) => {
  const anchor = event.target.closest('a[data-portal-link]');
  if (!anchor || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
  event.preventDefault();
  navigate(anchor.getAttribute('href').slice(base.length));
});

function showsPrivateContent() {
  return hadSession || Boolean(portalInfo?.preview);
}

session.onChange((current) => {
  hadSession ||= Boolean(current);
  if (demoEnded) return;
  renderUserArea(ctx);
  renderDemoBanner(ctx);
});
window.addEventListener('popstate', route);
window.addEventListener('pagehide', () => {
  if (showsPrivateContent()) document.documentElement.hidden = true;
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted && showsPrivateContent()) window.location.reload();
});

document.getElementById('portal-theme').addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-bs-theme');
  window.CondoSyncTheme.setPreference(current === 'dark' ? 'claro' : 'escuro');
});

async function init() {
  const show = viewFor(routeSeq);
  try {
    const [{ data }, demo] = await Promise.all([fetchJson('/sobre'), demoConfig(), session.load()]);
    portalInfo = data;
    ctx.demo = demo;
    renderChrome(data);
    watchMenuOverflow();
    renderUserArea(ctx);
    renderDemoBanner(ctx);
    await route();
  } catch (error) {
    if (error instanceof NotFoundError) await renderMissing();
    else
      show(
        el(
          'div',
          { class: 'container py-5' },
          el('div', { class: 'alert alert-danger', text: error.message })
        )
      );
  }
}

init();
