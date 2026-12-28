import { api } from '../api.js';
import { el, emptyState, spinner, setChildren } from '../dom.js';
import { formatDateTime, label } from '../format.js';
import { tenantPath } from '../state.js';
import { errorMessage, pageHeader } from '../ui.js';

const ENTIDADES = [
  'usuarios',
  'zonas',
  'unidades',
  'empresas',
  'equipes',
  'visitas',
  'prestadores',
  'servicos',
  'chamados',
  'agendamentos',
  'alertas',
  'noticias',
  'eventos',
  'enquetes',
  'arquivos',
  'condominios',
];

export function renderAuditoriaPage(container) {
  let page = 1;
  const entidade = el(
    'select',
    { class: 'form-select form-select-sm', id: 'aud-entidade' },
    el('option', { value: '', text: 'Todas as entidades' }),
    ENTIDADES.map((item) => el('option', { value: item, text: item }))
  );
  const acao = el(
    'select',
    { class: 'form-select form-select-sm', id: 'aud-acao' },
    el('option', { value: '', text: 'Todas as ações' }),
    Object.keys({
      criar: 1,
      atualizar: 1,
      inativar: 1,
      reativar: 1,
      status: 1,
      vincular: 1,
      desvincular: 1,
      votar: 1,
      upload: 1,
      remover_arquivo: 1,
    }).map((item) => el('option', { value: item, text: label('acao', item) }))
  );
  const holder = el('div');
  const footer = el('div', { class: 'table-footer' });

  let abortController = null;

  async function load() {
    abortController?.abort();
    const controller = new AbortController();
    abortController = controller;
    setChildren(holder, spinner());
    try {
      const response = await api.get(
        tenantPath('/auditoria'),
        {
          page,
          pageSize: 25,
          entidade: entidade.value,
          acao: acao.value,
        },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      if (!response.data.length) {
        setChildren(holder, emptyState('Nenhuma ação registrada com esses filtros.', 'journal-text'));
      } else {
        setChildren(
          holder,
          el(
            'div',
            { class: 'table-responsive' },
            el(
              'table',
              { class: 'table data-table responsive-cards align-middle' },
              el(
                'thead',
                {},
                el(
                  'tr',
                  {},
                  ['Data', 'Administrador', 'Ação', 'Entidade', 'Registro'].map((text) =>
                    el('th', { scope: 'col', text })
                  )
                )
              ),
              el(
                'tbody',
                {},
                response.data.map((row) =>
                  el(
                    'tr',
                    {},
                    el('td', { 'data-label': 'Data', text: formatDateTime(row.criado_em) }),
                    el('td', { 'data-label': 'Administrador', text: row.admin_nome ?? 'Sistema' }),
                    el(
                      'td',
                      { 'data-label': 'Ação' },
                      el('span', {
                        class: 'badge badge-soft text-bg-light border',
                        text: label('acao', row.acao),
                      })
                    ),
                    el('td', { 'data-label': 'Entidade', text: row.entidade }),
                    el('td', {
                      'data-label': 'Registro',
                      text: row.registro_id ? `#${row.registro_id}` : '—',
                    })
                  )
                )
              )
            )
          )
        );
      }
      const { totalPages, total } = response.meta;
      setChildren(
        footer,
        el('span', { text: `${total} registro(s)` }),
        el(
          'div',
          { class: 'btn-group btn-group-sm' },
          el(
            'button',
            {
              type: 'button',
              class: 'btn btn-outline-secondary',
              disabled: page <= 1,
              onclick: () => {
                page -= 1;
                load();
              },
            },
            'Anterior'
          ),
          el('span', { class: 'btn btn-outline-secondary disabled', text: `${page} / ${totalPages}` }),
          el(
            'button',
            {
              type: 'button',
              class: 'btn btn-outline-secondary',
              disabled: page >= totalPages,
              onclick: () => {
                page += 1;
                load();
              },
            },
            'Próxima'
          )
        )
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      setChildren(holder, el('div', { class: 'alert alert-danger m-3', text: errorMessage(error) }));
    }
  }

  for (const select of [entidade, acao]) {
    select.addEventListener('change', () => {
      page = 1;
      load();
    });
  }

  setChildren(
    container,
    pageHeader('Auditoria', 'Histórico das ações administrativas realizadas neste condomínio.'),
    el(
      'section',
      { class: 'surface' },
      el(
        'div',
        { class: 'toolbar' },
        el(
          'div',
          { class: 'filter-field' },
          el('label', { class: 'form-label', for: 'aud-entidade', text: 'Entidade' }),
          entidade
        ),
        el(
          'div',
          { class: 'filter-field' },
          el('label', { class: 'form-label', for: 'aud-acao', text: 'Ação' }),
          acao
        )
      ),
      holder,
      footer
    )
  );
  load();
}
