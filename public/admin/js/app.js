import { api, endSession, SessionReplacedError, setCsrfToken } from './api.js';
import { destroyCharts } from './charts.js';
import { el, emptyState, icon, initials, setChildren } from './dom.js';
import { clearRefCache } from './forms.js';
import { formatTime, label } from './format.js';
import { closeSidebar, setupLayout } from './layout.js';
import { renderAgendaPage } from './pages/agenda.js';
import { renderAuditoriaPage } from './pages/auditoria.js';
import { renderDashboardPage } from './pages/dashboard.js';
import { renderPerfilPage } from './pages/perfil.js';
import {
  renderAdministradoresPage,
  renderCondominiosPage,
  renderConfiguracoesPage,
} from './pages/plataforma.js';
import { renderRelatoriosPage } from './pages/relatorios.js';
import { renderResourcePage } from './pages/resource.js';
import { RESOURCE_PAGES } from './resources.js';
import { navigate, setRouteHandler, startRouter } from './router.js';
import {
  isDemo,
  isPlatformAdmin,
  onCondominioChange,
  selectCondominio,
  setCondominios,
  state,
  supportsBusiness,
  supportsResidential,
} from './state.js';
import { confirmDialog, pageHeader, toast, toastError } from './ui.js';

const content = document.getElementById('conteudo');
let cleanup = null;

const NAVIGATION = [
  {
    section: 'Visão geral',
    items: [{ path: '', text: 'Dashboard', iconName: 'speedometer2', tenant: true }],
  },
  {
    section: 'Pessoas',
    items: [
      { path: 'moradores', text: 'Moradores', iconName: 'people', tenant: true, when: supportsResidential },
      { path: 'funcionarios', text: 'Funcionários', iconName: 'person-badge', tenant: true },
      {
        path: 'colaboradores',
        text: 'Colaboradores',
        iconName: 'person-workspace',
        tenant: true,
        when: supportsBusiness,
      },
      { path: 'visitas', text: 'Visitas', iconName: 'person-walking', tenant: true },
    ],
  },
  {
    section: 'Estrutura',
    items: [
      { path: 'zonas', text: 'Zonas e setores', iconName: 'diagram-3', tenant: true },
      {
        path: 'residencias',
        text: 'Residências',
        iconName: 'house-door',
        tenant: true,
        when: supportsResidential,
      },
      {
        path: 'salas',
        text: 'Salas comerciais',
        iconName: 'door-open',
        tenant: true,
        when: supportsBusiness,
      },
      { path: 'empresas', text: 'Empresas', iconName: 'buildings', tenant: true, when: supportsBusiness },
      { path: 'equipes', text: 'Equipes', iconName: 'people-fill', tenant: true },
    ],
  },
  {
    section: 'Operação',
    items: [
      { path: 'chamados', text: 'Chamados', iconName: 'tools', tenant: true },
      { path: 'agenda', text: 'Agenda', iconName: 'calendar3', tenant: true },
      { path: 'agendamentos', text: 'Agendamentos', iconName: 'calendar-check', tenant: true },
      { path: 'servicos', text: 'Serviços', iconName: 'wrench-adjustable', tenant: true },
      { path: 'prestadores', text: 'Prestadores', iconName: 'truck', tenant: true },
      { path: 'alertas', text: 'Alertas', iconName: 'exclamation-triangle', tenant: true },
    ],
  },
  {
    section: 'Comunicação',
    items: [
      { path: 'noticias', text: 'Notícias', iconName: 'megaphone', tenant: true },
      { path: 'eventos', text: 'Eventos', iconName: 'balloon', tenant: true },
      { path: 'enquetes', text: 'Enquetes', iconName: 'bar-chart', tenant: true },
    ],
  },
  {
    section: 'Análises',
    items: [
      { path: 'relatorios', text: 'Relatórios', iconName: 'file-earmark-pdf', tenant: true },
      { path: 'auditoria', text: 'Auditoria', iconName: 'journal-text', tenant: true },
    ],
  },
  {
    section: 'Administração',
    items: [
      { path: 'condominio', text: 'Condomínio e portal', iconName: 'gear', tenant: true },
      { path: 'condominios', text: 'Condomínios', iconName: 'building-gear', when: isPlatformAdmin },
      {
        path: 'administradores',
        text: 'Administradores',
        iconName: 'shield-lock',
        when: () => isPlatformAdmin() && !isDemo(),
      },
      { path: 'perfil', text: 'Minha conta', iconName: 'person-gear' },
    ],
  },
];

const PAGES = {
  '': { title: 'Dashboard', render: (container, { signal }) => renderDashboardPage(container, { signal }) },
  agenda: { title: 'Agenda', render: (container) => renderAgendaPage(container) },
  relatorios: {
    title: 'Relatórios',
    render: (container, { signal }) => renderRelatoriosPage(container, { signal }),
  },
  auditoria: { title: 'Auditoria', render: (container) => renderAuditoriaPage(container) },
  condominio: {
    title: 'Condomínio e portal',
    render: (container, { signal }) => renderConfiguracoesPage(container, { refreshSession, signal }),
  },
  condominios: {
    title: 'Condomínios',
    global: true,
    render: (container) => renderCondominiosPage(container, { refreshSession }),
  },
  administradores: {
    title: 'Administradores',
    global: true,
    render: (container) => renderAdministradoresPage(container),
  },
  perfil: { title: 'Minha conta', global: true, render: (container) => renderPerfilPage(container) },
};

function findNavItem(path) {
  for (const group of NAVIGATION) {
    const item = group.items.find((entry) => entry.path === path);
    if (item) return item;
  }
  return null;
}

function renderSidebar(currentPath) {
  const nav = document.getElementById('sidebar-nav');
  const groups = [];
  for (const group of NAVIGATION) {
    const items = group.items.filter(
      (item) => (!item.when || item.when()) && (!item.tenant || state.condominio)
    );
    if (!items.length) continue;
    groups.push(
      el('div', { class: 'sidebar-section', text: group.section }),
      items.map((item) =>
        el(
          'a',
          {
            href: `/admin${item.path ? `/${item.path}` : ''}`,
            class: `sidebar-link ${item.path === currentPath ? 'active' : ''}`,
            'aria-current': item.path === currentPath ? 'page' : null,
            title: item.text,
          },
          icon(item.iconName),
          el('span', { text: item.text })
        )
      )
    );
  }
  setChildren(nav, ...groups.flat());
}

function renderCondoSelect() {
  const select = document.getElementById('condo-select');
  const portalLink = document.getElementById('portal-link');
  setChildren(
    select,
    ...state.condominios.map((item) =>
      el('option', {
        value: item.id,
        text: `${item.nome} · ${label('tipo_condominio', item.tipo)}`,
        selected: item.id === state.condominio?.id,
      })
    )
  );
  select.disabled = state.condominios.length <= 1;
  select.classList.toggle('d-none', state.condominios.length === 0);
  portalLink.href = state.condominio ? `/blog/${state.condominio.slug}` : '/blog';
}

function renderUser() {
  const admin = state.session.admin;
  document.getElementById('user-avatar').textContent = initials(admin.nome);
  document.getElementById('user-name').textContent = admin.nome;
  document.getElementById('user-role').textContent = admin.demo
    ? 'Sessão demonstrativa'
    : label('papel', admin.papel);
}

let endingSession = false;

function setEndingSession(ending) {
  endingSession = ending;
  document.querySelectorAll('#logout-button, [data-end-session]').forEach((button) => {
    button.disabled = ending;
  });
}

function adoptSession(session, previous) {
  applySession(session);
  if (session.admin.email !== previous.admin.email) navigate('/admin', { replace: true });
  toast(
    `Há outra sessão ativa neste navegador (${session.admin.nome}), e ela foi mantida. Para encerrá-la, saia novamente.`,
    'warning'
  );
}

async function endCurrentSession() {
  if (endingSession) return;
  setEndingSession(true);
  let { session } = state;
  try {
    if (!session) {
      await refreshSession();
      session = state.session;
    }
    if (
      session.admin.demo &&
      !(await confirmDialog({
        title: 'Encerrar demonstração',
        message: 'Encerrar a demonstração e apagar a cópia de dados desta sessão?',
        confirmText: 'Encerrar',
      }))
    ) {
      setEndingSession(false);
      return;
    }
    await endSession(session);
  } catch (error) {
    setEndingSession(false);
    if (error instanceof SessionReplacedError) {
      adoptSession(error.session, session);
      return;
    }
    toast(
      'Não foi possível confirmar o encerramento da sessão. Sua conta pode continuar conectada neste navegador. Verifique a conexão e tente sair novamente.',
      'danger'
    );
    return;
  }
  window.location.replace(session.admin.demo ? '/' : '/admin/login');
}

function protectRestoredPage() {
  window.addEventListener('pagehide', () => {
    document.documentElement.hidden = true;
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) window.location.reload();
  });
}

let demoTimer = null;
function renderDemoBanner() {
  const banner = document.getElementById('demo-banner');
  clearInterval(demoTimer);
  if (!isDemo()) {
    banner.classList.add('d-none');
    return;
  }
  const expiresAt = new Date(state.session.admin.demo_expira_em);
  const remaining = el('strong');
  const updateRemaining = () => {
    const minutes = Math.max(0, Math.round((expiresAt - Date.now()) / 60000));
    remaining.textContent = minutes > 0 ? `${minutes} min` : 'expirada';
    if (minutes <= 0) {
      clearInterval(demoTimer);
      window.location.assign('/admin/login?demo=expirada');
    }
  };
  updateRemaining();
  demoTimer = setInterval(updateRemaining, 30000);
  setChildren(
    banner,
    icon('stars'),
    el(
      'span',
      {},
      el('span', {
        class: 'd-none d-md-inline',
        text: 'Ambiente demonstrativo isolado com dados fictícios. Suas alterações são visíveis apenas nesta sessão, que expira às ',
      }),
      el('span', { class: 'd-md-none', text: 'Demonstração isolada · expira às ' }),
      el('strong', { text: formatTime(expiresAt) }),
      ' (restam ',
      remaining,
      ').'
    ),
    el(
      'button',
      {
        type: 'button',
        class: 'btn btn-dark btn-sm',
        onclick: async () => {
          if (
            !(await confirmDialog({
              title: 'Restaurar dados',
              message: 'Descartar todas as alterações e restaurar os dados iniciais da demonstração?',
              confirmText: 'Restaurar',
              tone: 'warning',
            }))
          )
            return;
          try {
            await api.post('/demo/restaurar');
            toast('Dados da demonstração restaurados.');
            await refreshSession();
            navigate('/admin', { replace: true });
          } catch (error) {
            toastError(error);
          }
        },
      },
      icon('arrow-counterclockwise', 'me-1'),
      'Restaurar dados'
    ),
    el(
      'button',
      {
        type: 'button',
        class: 'btn btn-outline-dark btn-sm',
        'data-end-session': '',
        onclick: endCurrentSession,
      },
      'Encerrar'
    )
  );
  banner.classList.remove('d-none');
}

function applySession(session) {
  state.session = session;
  setCsrfToken(session.csrfToken);
  const previous = state.condominio?.id;
  setCondominios(session.condominios);
  if (previous && state.condominios.some((item) => item.id === previous)) {
    state.condominio = state.condominios.find((item) => item.id === previous);
  }
  clearRefCache();
  renderCondoSelect();
  renderUser();
  renderDemoBanner();
}

async function refreshSession() {
  const response = await api.get('/auth/me');
  applySession(response.data);
}

function renderNoCondominio() {
  setChildren(
    content,
    pageHeader('Nenhum condomínio disponível'),
    el(
      'section',
      { class: 'surface' },
      emptyState(
        isPlatformAdmin()
          ? 'Cadastre o primeiro condomínio para começar.'
          : 'Sua conta ainda não está vinculada a um condomínio ativo. Contate o administrador da plataforma.',
        'building'
      ),
      isPlatformAdmin()
        ? el(
            'div',
            { class: 'text-center pb-4' },
            el('a', { href: '/admin/condominios', class: 'btn btn-primary' }, 'Gerenciar condomínios')
          )
        : null
    )
  );
}

function renderNotFound() {
  setChildren(
    content,
    pageHeader('Página não encontrada'),
    el(
      'section',
      { class: 'surface' },
      emptyState('O endereço acessado não existe no painel.', 'signpost-split'),
      el(
        'div',
        { class: 'text-center pb-4' },
        el('a', { href: '/admin', class: 'btn btn-primary' }, 'Ir para o dashboard')
      )
    )
  );
}

function handleRoute(url) {
  const path = url.pathname.replace(/^\/admin\/?/, '').replace(/\/$/, '');
  cleanup?.();
  cleanup = null;
  destroyCharts();
  document
    .querySelectorAll('.modal.show')
    .forEach((modal) => window.bootstrap.Modal.getInstance(modal)?.hide());
  closeSidebar();
  renderSidebar(path);
  const navItem = findNavItem(path);
  const page = PAGES[path];
  const resource = RESOURCE_PAGES[path];
  if (navItem?.when && !navItem.when()) {
    renderNotFound();
    return;
  }
  if (!page?.global && !state.condominio) {
    renderNoCondominio();
    return;
  }
  const title = page?.title ?? resource?.title;
  document.title = title ? `${title} — CondoSync` : 'Painel — CondoSync';
  if (resource) {
    cleanup = renderResourcePage(content, resource, { query: url.searchParams });
  } else if (page) {
    const controller = new AbortController();
    cleanup = () => controller.abort();
    page.render(content, { signal: controller.signal });
  } else {
    renderNotFound();
  }
  content.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function setupChrome() {
  setupLayout();
  document
    .getElementById('condo-select')
    .addEventListener('change', (event) => selectCondominio(event.target.value));
  onCondominioChange(() => {
    clearRefCache();
    renderCondoSelect();
    navigate(window.location.pathname, { replace: true });
  });
  document.getElementById('logout-button').addEventListener('click', endCurrentSession);
  const themeIcon = document.getElementById('theme-icon');
  const syncThemeIcon = () => {
    const preference = window.CondoSyncTheme.preference();
    themeIcon.className = `bi ${{ claro: 'bi-sun', escuro: 'bi-moon-stars', sistema: 'bi-circle-half' }[preference]}`;
    document
      .querySelectorAll('[data-theme-choice]')
      .forEach((button) => button.classList.toggle('active', button.dataset.themeChoice === preference));
  };
  document.getElementById('theme-menu').addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme-choice]');
    if (!button) return;
    window.CondoSyncTheme.setPreference(button.dataset.themeChoice);
    syncThemeIcon();
  });
  syncThemeIcon();
}

async function init() {
  protectRestoredPage();
  setupChrome();
  try {
    await refreshSession();
  } catch {
    return;
  }
  setRouteHandler(handleRoute);
  startRouter();
}

init();
