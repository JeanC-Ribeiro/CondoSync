import { api, downloadFile } from '../api.js';
import { el, emptyState, icon, spinner, setChildren } from '../dom.js';
import { addDaysIso, formatDateTime, formatTime, label, localDateKey, todayLocal } from '../format.js';
import { navigate } from '../router.js';
import { tenantPath } from '../state.js';
import { badge, errorMessage, openModal, pageHeader, toastError } from '../ui.js';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

function monthMatrix(year, month) {
  const first = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const weekday = new Date(`${first}T12:00:00Z`).getUTCDay();
  const start = addDaysIso(first, -weekday);
  return Array.from({ length: 42 }, (_, index) => addDaysIso(start, index));
}

function showAgendamento(item) {
  openModal({
    title: item.servico_nome,
    size: 'md',
    body: el(
      'dl',
      { class: 'detail-grid mb-0' },
      [
        ['Chamado', `#${item.chamado_id} ${item.chamado_titulo}`],
        ['Início', formatDateTime(item.inicio)],
        ['Término', formatDateTime(item.fim)],
        ['Status', badge('status_agendamento', item.status)],
        ['Solicitante', [item.solicitante_nome, item.unidade_identificador].filter(Boolean).join(' · ')],
        ['Responsável', [item.responsavel_nome, item.equipe_nome].filter(Boolean).join(' · ')],
        ['Prestador', item.prestador_nome],
        ['Observações', item.observacoes],
      ].map(([term, value]) => el('div', {}, el('dt', { text: term }), el('dd', {}, value || '—')))
    ),
    footer: [
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn-outline-primary',
          'data-bs-dismiss': 'modal',
          onclick: () => navigate(`/admin/agendamentos?q=${encodeURIComponent(item.chamado_titulo)}`),
        },
        'Gerenciar agendamentos'
      ),
    ],
  });
}

export function renderAgendaPage(container) {
  const today = todayLocal();
  let year = Number(today.slice(0, 4));
  let month = Number(today.slice(5, 7)) - 1;
  const title = el('h2', { class: 'h5 mb-0' });
  const calendarHolder = el('div');
  const weekList = el('div');
  const servicoSelect = el(
    'select',
    { class: 'form-select form-select-sm', id: 'agenda-servico', 'aria-label': 'Filtrar por serviço' },
    el('option', { value: '', text: 'Todos os serviços' })
  );

  api
    .get(tenantPath('/servicos'), { pageSize: 100, sort: 'nome' })
    .then((response) =>
      response.data.forEach((servico) =>
        servicoSelect.append(el('option', { value: servico.id, text: servico.nome }))
      )
    )
    .catch(() => {});

  let abortController = null;

  async function load() {
    abortController?.abort();
    const controller = new AbortController();
    abortController = controller;
    title.textContent = `${MONTHS[month].charAt(0).toUpperCase()}${MONTHS[month].slice(1)} de ${year}`;
    const days = monthMatrix(year, month);
    setChildren(calendarHolder, spinner());
    try {
      const response = await api.get(
        tenantPath('/agendamentos'),
        {
          periodo_de: days[0],
          periodo_ate: days.at(-1),
          servico_id: servicoSelect.value,
          pageSize: 100,
          sort: 'inicio',
          order: 'asc',
        },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      const byDay = new Map();
      for (const item of response.data) {
        const key = localDateKey(item.inicio);
        if (!byDay.has(key)) byDay.set(key, []);
        byDay.get(key).push(item);
      }
      const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
      const grid = el(
        'div',
        { class: 'calendar', role: 'grid', 'aria-label': `Agenda de ${MONTHS[month]} de ${year}` },
        WEEKDAYS.map((day) => el('div', { class: 'calendar-head', role: 'columnheader', text: day })),
        days.map((day) => {
          const items = byDay.get(day) ?? [];
          return el(
            'div',
            {
              class:
                `calendar-day ${day.startsWith(monthPrefix) ? '' : 'other-month'} ${day === today ? 'today' : ''}`.trim(),
              role: 'gridcell',
              'aria-label': `${day.slice(8)} de ${MONTHS[Number(day.slice(5, 7)) - 1]}: ${items.length} agendamento(s)`,
            },
            el('span', { class: 'day-number', text: String(Number(day.slice(8))) }),
            items.map((item) =>
              el(
                'button',
                {
                  type: 'button',
                  class: `calendar-event status-${item.status}`,
                  title: `${formatTime(item.inicio)} ${item.servico_nome}`,
                  onclick: () => showAgendamento(item),
                },
                `${formatTime(item.inicio)} ${item.servico_nome}`
              )
            )
          );
        })
      );
      setChildren(calendarHolder, grid);

      const weekStart = addDaysIso(today, -new Date(`${today}T12:00:00Z`).getUTCDay());
      const weekEnd = addDaysIso(weekStart, 6);
      const weekItems = response.data.filter((item) => {
        const key = localDateKey(item.inicio);
        return key >= weekStart && key <= weekEnd;
      });
      setChildren(
        weekList,
        weekItems.length
          ? el(
              'ul',
              { class: 'list-compact' },
              weekItems.map((item) =>
                el(
                  'li',
                  {},
                  el(
                    'div',
                    {},
                    el('div', { class: 'fw-semibold', text: item.servico_nome }),
                    el('div', {
                      class: 'small text-body-secondary',
                      text: `${formatDateTime(item.inicio)} · ${item.solicitante_nome ?? ''}`,
                    })
                  ),
                  badge('status_agendamento', item.status)
                )
              )
            )
          : emptyState(
              year === Number(today.slice(0, 4)) && month === Number(today.slice(5, 7)) - 1
                ? 'Nenhum agendamento nesta semana.'
                : 'Navegue até o mês atual para ver a semana corrente.'
            )
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      setChildren(calendarHolder, el('div', { class: 'alert alert-danger m-3', text: errorMessage(error) }));
    }
  }

  function shift(delta) {
    month += delta;
    if (month < 0) {
      month = 11;
      year -= 1;
    } else if (month > 11) {
      month = 0;
      year += 1;
    }
    load();
  }

  servicoSelect.addEventListener('change', load);

  const pdfButton = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-outline-primary',
      onclick: async () => {
        try {
          await downloadFile(
            tenantPath('/relatorios/agenda-semanal.pdf'),
            { semana: today, servico_id: servicoSelect.value },
            'agenda-semanal.pdf'
          );
        } catch (error) {
          toastError(error);
        }
      },
    },
    icon('file-earmark-pdf', 'me-1'),
    'Agenda semanal (PDF)'
  );

  setChildren(
    container,
    pageHeader(
      'Agenda de serviços',
      'Calendário mensal dos agendamentos vinculados aos chamados.',
      pdfButton,
      el(
        'a',
        { href: '/admin/agendamentos', class: 'btn btn-primary', 'data-link': '' },
        icon('list-ul', 'me-1'),
        'Gerenciar agendamentos'
      )
    ),
    el(
      'div',
      { class: 'row g-3' },
      el(
        'div',
        { class: 'col-xxl-9' },
        el(
          'section',
          { class: 'surface' },
          el(
            'div',
            { class: 'surface-header' },
            el(
              'div',
              { class: 'd-flex align-items-center gap-2' },
              el(
                'button',
                {
                  type: 'button',
                  class: 'btn btn-sm btn-outline-secondary',
                  'aria-label': 'Mês anterior',
                  onclick: () => shift(-1),
                },
                icon('chevron-left')
              ),
              el(
                'button',
                {
                  type: 'button',
                  class: 'btn btn-sm btn-outline-secondary',
                  'aria-label': 'Próximo mês',
                  onclick: () => shift(1),
                },
                icon('chevron-right')
              ),
              title
            ),
            el(
              'div',
              { class: 'd-flex gap-2 align-items-center' },
              servicoSelect,
              el(
                'button',
                {
                  type: 'button',
                  class: 'btn btn-sm btn-outline-secondary text-nowrap',
                  onclick: () => {
                    year = Number(today.slice(0, 4));
                    month = Number(today.slice(5, 7)) - 1;
                    load();
                  },
                },
                'Hoje'
              )
            )
          ),
          calendarHolder
        )
      ),
      el(
        'div',
        { class: 'col-xxl-3' },
        el(
          'section',
          { class: 'surface h-100' },
          el('div', { class: 'surface-header' }, el('h2', { text: 'Esta semana' })),
          weekList
        ),
        el(
          'div',
          { class: 'small text-body-secondary mt-3 d-flex flex-wrap gap-2' },
          ['agendado', 'confirmado', 'concluido', 'cancelado'].map((status) =>
            el('span', {
              class: `calendar-event status-${status} d-inline-block w-auto`,
              text: label('status_agendamento', status),
            })
          )
        )
      )
    )
  );
  load();
}
