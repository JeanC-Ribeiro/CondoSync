import { api } from '../api.js';
import { renderBarChart, renderDoughnutChart, renderLineChart, renderStackedBarChart } from '../charts.js';
import { el, emptyState, icon, spinner, setChildren } from '../dom.js';
import { formatDate, formatNumber, formatTime, label } from '../format.js';
import { navigate } from '../router.js';
import { state, supportsBusiness, supportsResidential, tenantPath, unitTerms } from '../state.js';
import { badge, errorMessage, pageHeader } from '../ui.js';

function kpi({ iconName, tone, value, labelText, hint, href }) {
  const card = el(
    href ? 'a' : 'div',
    { class: 'surface kpi d-block text-decoration-none text-body', href, 'data-link': href ? '' : null },
    el('span', { class: `kpi-icon tone-${tone}` }, icon(iconName)),
    el('div', { class: 'kpi-value', text: formatNumber(value) }),
    el('div', { class: 'kpi-label', text: labelText }),
    hint ? el('div', { class: 'kpi-hint', text: hint }) : null
  );
  return card;
}

function chartCard(title, subtitle, render, { small = false, link } = {}) {
  const box = el('div', { class: `chart-box ${small ? 'chart-sm' : ''}`.trim() });
  const card = el(
    'section',
    { class: 'surface' },
    el(
      'div',
      { class: 'surface-header' },
      el(
        'div',
        {},
        el('h2', { text: title }),
        subtitle ? el('div', { class: 'small text-body-secondary', text: subtitle }) : null
      ),
      link ? el('a', { href: link.href, class: 'small', 'data-link': '' }, link.text) : null
    ),
    el('div', { class: 'surface-body' }, box)
  );
  requestAnimationFrame(() => render(box));
  return card;
}

function listCard(title, items, renderItem, emptyMessage, link) {
  return el(
    'section',
    { class: 'surface h-100' },
    el(
      'div',
      { class: 'surface-header' },
      el('h2', { text: title }),
      link ? el('a', { href: link, class: 'small', 'data-link': '' }, 'Ver todos') : null
    ),
    items.length ? el('ul', { class: 'list-compact' }, items.map(renderItem)) : emptyState(emptyMessage)
  );
}

function dateBlock(value) {
  return el(
    'time',
    { class: 'list-meta', datetime: value },
    el('span', { class: 'd-block', text: formatDate(value) }),
    el('span', { class: 'd-block text-body-secondary', text: formatTime(value) })
  );
}

function weekLabel(isoDate) {
  return formatDate(isoDate).slice(0, 5);
}

function renderDashboard(container, data) {
  const ind = data.indicadores;
  const kpis = [];
  if (supportsResidential() && supportsBusiness()) {
    kpis.push(
      kpi({
        iconName: 'people',
        tone: 'teal',
        value: ind.moradores,
        labelText: 'Moradores ativos',
        hint: `${formatNumber(ind.empresas)} empresas · ${formatNumber(ind.colaboradores_empresas)} colaboradores`,
        href: '/admin/moradores',
      })
    );
  } else if (supportsResidential()) {
    kpis.push(
      kpi({
        iconName: 'people',
        tone: 'teal',
        value: ind.moradores,
        labelText: 'Moradores ativos',
        href: '/admin/moradores',
      })
    );
  } else if (supportsBusiness()) {
    kpis.push(
      kpi({
        iconName: 'buildings',
        tone: 'navy',
        value: ind.empresas,
        labelText: 'Empresas instaladas',
        hint: `${formatNumber(ind.colaboradores_empresas)} colaboradores`,
        href: '/admin/empresas',
      })
    );
  }
  kpis.push(
    kpi({
      iconName: 'door-open',
      tone: 'violet',
      value: ind.unidades_ocupadas,
      labelText: `${unitTerms().plural} ocupadas`,
      hint: `${formatNumber(ind.unidades)} no total · ${formatNumber(ind.unidades_disponiveis)} disponíveis`,
    }),
    kpi({
      iconName: 'person-badge',
      tone: 'navy',
      value: ind.funcionarios,
      labelText: 'Funcionários',
      hint: `${formatNumber(ind.equipes)} equipes`,
      href: '/admin/funcionarios',
    }),
    kpi({
      iconName: 'person-walking',
      tone: 'teal',
      value: ind.visitantes_presentes,
      labelText: 'Visitantes presentes',
      hint: `${formatNumber(ind.visitas_7_dias)} visitas em 7 dias`,
      href: '/admin/visitas?presentes=true',
    }),
    kpi({
      iconName: 'tools',
      tone: 'amber',
      value: ind.chamados_abertos + ind.chamados_em_andamento,
      labelText: 'Chamados em aberto',
      hint: `${formatNumber(ind.chamados_em_andamento)} em andamento`,
      href: '/admin/chamados',
    }),
    kpi({
      iconName: 'calendar-check',
      tone: 'violet',
      value: ind.agendamentos_proximos,
      labelText: 'Agendamentos (7 dias)',
      href: '/admin/agenda',
    }),
    kpi({
      iconName: 'exclamation-triangle',
      tone: 'coral',
      value: ind.alertas_prioritarios,
      labelText: 'Alertas de alta prioridade',
      hint: 'pendentes ou não resolvidos',
      href: '/admin/alertas?prioridade=alta',
    }),
    kpi({
      iconName: 'megaphone',
      tone: 'teal',
      value: ind.noticias_publicadas,
      labelText: 'Notícias publicadas',
      href: '/admin/noticias',
    }),
    kpi({
      iconName: 'balloon',
      tone: 'amber',
      value: ind.eventos_futuros,
      labelText: 'Próximos eventos',
      href: '/admin/eventos?quando=futuros',
    }),
    kpi({
      iconName: 'bar-chart',
      tone: 'navy',
      value: ind.enquetes_ativas,
      labelText: 'Enquetes abertas',
      hint: `${formatNumber(ind.votos_portal_30_dias)} votos pelo portal em 30 dias`,
      href: '/admin/enquetes?situacao=aberta',
    })
  );

  const graficos = data.graficos;
  const charts = [
    chartCard('Visitas por semana', 'Últimas 8 semanas', (box) =>
      renderLineChart(box, {
        labels: graficos.visitas_semana.map((item) => weekLabel(item.semana)),
        values: graficos.visitas_semana.map((item) => item.total),
        label: 'Visitas',
      })
    ),
    chartCard('Chamados por status', 'Últimos 12 meses', (box) =>
      renderDoughnutChart(box, {
        labels: graficos.chamados_status.map((item) => item.nome),
        values: graficos.chamados_status.map((item) => item.total),
        colors: graficos.chamados_status.map(
          (item) =>
            ({ aberto: '#0ea5e9', em_andamento: '#f59e0b', resolvido: '#0d9488', cancelado: '#94a3b8' })[
              item.codigo
            ]
        ),
      })
    ),
    chartCard(
      'Serviços mais agendados',
      'Últimos 12 meses',
      (box) =>
        graficos.servicos_agendados.length
          ? renderBarChart(box, {
              labels: graficos.servicos_agendados.map((item) => item.nome),
              values: graficos.servicos_agendados.map((item) => item.total),
              label: 'Agendamentos',
              horizontal: true,
              color: '#0f4c5c',
            })
          : setChildren(box, emptyState('Sem agendamentos no período.')),
      { link: { href: '/admin/agenda', text: 'Abrir agenda' } }
    ),
    chartCard('Atividades por setor', 'Últimos 90 dias — chamados, alertas e ações registradas', (box) =>
      graficos.atividades_setor.length
        ? renderStackedBarChart(box, {
            labels: graficos.atividades_setor.map((item) => item.nome),
            datasets: [
              {
                label: 'Chamados',
                data: graficos.atividades_setor.map((item) => item.chamados),
                color: '#0d9488',
              },
              {
                label: 'Alertas',
                data: graficos.atividades_setor.map((item) => item.alertas),
                color: '#f59e0b',
              },
              {
                label: 'Ações administrativas',
                data: graficos.atividades_setor.map((item) => item.acoes_registradas),
                color: '#0f4c5c',
              },
            ],
            horizontal: true,
          })
        : setChildren(box, emptyState('Sem atividades no período.'))
    ),
  ];
  if (graficos.ocupacao?.length) {
    charts.push(
      chartCard(`Ocupação das ${unitTerms().pluralLower}`, 'Situação atual por tipo', (box) =>
        renderStackedBarChart(box, {
          labels: [...new Set(graficos.ocupacao.map((item) => label('tipo_unidade', item.tipo)))],
          datasets: ['ocupada', 'disponivel', 'manutencao'].map((status, index) => ({
            label: label('status_ocupacao', status),
            data: [...new Set(graficos.ocupacao.map((item) => item.tipo))].map(
              (tipo) =>
                graficos.ocupacao.find((item) => item.tipo === tipo && item.status_ocupacao === status)
                  ?.total ?? 0
            ),
            color: ['#0f4c5c', '#14b8a6', '#f59e0b'][index],
          })),
        })
      )
    );
  }
  if (graficos.enquetes?.length) {
    const enquete = graficos.enquetes[0];
    charts.push(
      chartCard(
        `Enquete: ${enquete.pergunta}`,
        `${formatNumber(enquete.total_votos)} votos (${formatNumber(enquete.votos_portal)} pelo portal) · ${formatDate(enquete.inicio)} a ${formatDate(enquete.fim)}`,
        (box) =>
          renderBarChart(box, {
            labels: enquete.opcoes.map((item) => item.texto),
            values: enquete.opcoes.map((item) => item.votos),
            label: 'Votos',
            horizontal: true,
            color: '#8b5cf6',
          }),
        { link: { href: '/admin/enquetes', text: 'Ver enquetes' } }
      )
    );
  }

  const lists = el(
    'div',
    { class: 'dash-lists' },
    el(
      'div',
      { class: 'dash-list' },
      listCard(
        'Visitas recentes',
        data.visitas_recentes,
        (item) =>
          el(
            'li',
            {},
            el(
              'div',
              {},
              el('div', { class: 'fw-semibold', text: item.visitante_nome }),
              el('div', {
                class: 'small text-body-secondary',
                text: `${item.unidade_identificador} · ${label('tipo_visita', item.tipo)}`,
              })
            ),
            el(
              'div',
              { class: 'list-meta' },
              el('span', { class: 'd-block', text: formatTime(item.entrada_em) }),
              item.saida_em
                ? null
                : el('div', {}, el('span', { class: 'badge badge-soft text-bg-success', text: 'Presente' }))
            )
          ),
        'Nenhuma visita recente.',
        '/admin/visitas'
      )
    ),
    el(
      'div',
      { class: 'dash-list' },
      listCard(
        'Próximos agendamentos',
        data.proximos_agendamentos,
        (item) =>
          el(
            'li',
            {},
            el(
              'div',
              {},
              el('div', { class: 'fw-semibold', text: item.servico_nome }),
              el('div', { class: 'small text-body-secondary', text: item.titulo })
            ),
            dateBlock(item.inicio)
          ),
        'Nenhum agendamento próximo.',
        '/admin/agenda'
      )
    ),
    el(
      'div',
      { class: 'dash-list' },
      listCard(
        'Alertas prioritários',
        data.alertas_prioritarios,
        (item) =>
          el(
            'li',
            {},
            el(
              'div',
              { class: 'min-w-0' },
              el('div', { class: 'fw-semibold', text: label('tipo_alerta', item.tipo) }),
              el('div', { class: 'small text-body-secondary text-truncate', text: item.descricao })
            ),
            badge('status_alerta', item.status)
          ),
        'Nenhum alerta prioritário.',
        '/admin/alertas?prioridade=alta'
      )
    ),
    el(
      'div',
      { class: 'dash-list' },
      listCard(
        'Próximos eventos',
        data.proximos_eventos,
        (item) =>
          el(
            'li',
            {},
            el(
              'div',
              {},
              el('div', { class: 'fw-semibold', text: item.titulo }),
              el('div', { class: 'small text-body-secondary', text: item.zona_nome })
            ),
            dateBlock(item.inicio)
          ),
        'Nenhum evento agendado.',
        '/admin/eventos?quando=futuros'
      )
    )
  );

  setChildren(
    container,
    pageHeader(
      `Olá, ${state.session.admin.nome.split(' ')[0]}`,
      `${data.condominio.nome} · ${label('tipo_condominio', data.condominio.tipo)}`,
      el(
        'button',
        { type: 'button', class: 'btn btn-outline-primary', onclick: () => navigate('/admin/relatorios') },
        icon('file-earmark-pdf', 'me-1'),
        'Relatórios'
      )
    ),
    el('div', { class: 'layout-block' }, el('div', { class: 'kpi-grid mb-3' }, kpis)),
    el('div', { class: 'layout-block mb-3' }, el('div', { class: 'chart-grid' }, charts)),
    el('div', { class: 'layout-block' }, lists)
  );
}

export async function renderDashboardPage(container, { signal }) {
  setChildren(container, spinner());
  try {
    const response = await api.get(tenantPath('/dashboard'), undefined, { signal });
    if (signal.aborted) return;
    renderDashboard(container, response.data);
  } catch (error) {
    if (signal.aborted) return;
    setChildren(
      container,
      pageHeader('Visão geral'),
      el('div', { class: 'alert alert-danger', text: errorMessage(error) })
    );
  }
}
