import { api } from '../api.js';
import { el, emptyState, icon, spinner, setChildren } from '../dom.js';
import { buildForm, changedValues, clearRefCache } from '../forms.js';
import { formatNumber, options as labelOptions } from '../format.js';
import { tenantPath } from '../state.js';
import {
  activeBadge,
  confirmDialog,
  errorMessage,
  openModal,
  pageHeader,
  setBusy,
  toast,
  toastError,
} from '../ui.js';

const PAGE_SIZES = [10, 20, 50, 100];

function debounce(fn, wait) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

const COMPACT_COLUMNS =
  /^(CPF|CNPJ|CPF \/ CNPJ|Documento|Telefone|CEP|Nascimento|Cadastro|Desde|Entrada|Saída|Início|Término|Término previsto|Encerramento|Encerrado em|Aberto em|Ocorrido em|Publicação|Quando|Data e hora|Status|Situação|Prioridade|Votos|Andar|Bloco)$/;

function cellClass(column) {
  if (column.className) return column.className;
  return COMPACT_COLUMNS.test(column.label) ? 'text-nowrap' : null;
}

function renderCell(column, row) {
  const value = column.render ? column.render(row) : row[column.key];
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  return value;
}

function filterControl(filter, value, onChange) {
  const id = `filtro-${filter.name}`;
  let control;
  if (filter.type === 'date') {
    control = el('input', { type: 'date', id, class: 'form-control form-control-sm', value: value ?? '' });
  } else {
    control = el(
      'select',
      { id, class: 'form-select form-select-sm' },
      el('option', { value: '', text: filter.allLabel ?? 'Todos' })
    );
    const choices =
      typeof filter.options === 'string' ? labelOptions(filter.options) : (filter.options ?? []);
    for (const option of choices) {
      control.append(
        el('option', {
          value: option.value,
          text: option.text,
          selected: String(option.value) === String(value ?? ''),
        })
      );
    }
    if (filter.ref) {
      const path = tenantPath(filter.ref.endpoint);
      api
        .get(path, { pageSize: 100, ativo: 'ativos', ...(filter.ref.params ?? {}) })
        .then((response) => {
          for (const row of response.data) {
            const text =
              typeof filter.ref.label === 'function'
                ? filter.ref.label(row)
                : row[filter.ref.label ?? 'nome'];
            control.append(
              el('option', { value: row.id, text, selected: String(row.id) === String(value ?? '') })
            );
          }
        })
        .catch(() =>
          control.append(el('option', { value: '', text: 'Falha ao carregar opções', disabled: true }))
        );
    }
  }
  control.addEventListener('change', () => onChange(control.value));
  return el(
    'div',
    { class: 'filter-field' },
    el('label', { class: 'form-label', for: id, text: filter.label }),
    control
  );
}

function readQueryState(config, query) {
  const filters = {};
  for (const filter of config.filters ?? []) {
    if (query.get(filter.name)) {
      filters[filter.name] = query.get(filter.name);
    }
  }
  return {
    page: Number(query.get('page')) || 1,
    pageSize: PAGE_SIZES.includes(Number(query.get('pageSize'))) ? Number(query.get('pageSize')) : 20,
    q: query.get('q') ?? '',
    sort: query.get('sort') ?? config.defaultSort ?? '',
    order: query.get('order') ?? config.defaultOrder ?? '',
    ativo: query.get('ativo') ?? 'ativos',
    filters: { ...(config.initialFilters ?? {}), ...filters },
  };
}

function writeQueryState(listState) {
  const params = new URLSearchParams();
  if (listState.page > 1) params.set('page', listState.page);
  if (listState.pageSize !== 20) params.set('pageSize', listState.pageSize);
  if (listState.q) params.set('q', listState.q);
  if (listState.sort) params.set('sort', listState.sort);
  if (listState.order) params.set('order', listState.order);
  if (listState.ativo !== 'ativos') params.set('ativo', listState.ativo);
  for (const [key, value] of Object.entries(listState.filters)) {
    if (value) params.set(key, value);
  }
  const search = params.toString();
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${search ? `?${search}` : ''}`
  );
}

export function renderResourcePage(container, config, { query }) {
  const listState = readQueryState(config, query);
  const endpoint = config.endpoint;
  const tableBody = el('tbody');
  const headRow = el('tr');
  const footerInfo = el('span');
  const pagination = el('ul', { class: 'pagination pagination-sm mb-0' });
  const tableWrapper = el('div', { class: 'table-responsive' });
  const table = el(
    'table',
    { class: 'table table-hover data-table responsive-cards align-middle' },
    el('thead', {}, headRow),
    tableBody
  );
  let abortController = null;
  let active = true;

  const reload = () => loadList();

  function sortHeader(column) {
    const isActive = listState.sort === column.sort;
    const direction = isActive ? listState.order || 'asc' : null;
    const th = el('th', {
      scope: 'col',
      class: column.sort ? 'sortable' : '',
      'aria-sort': direction ? (direction === 'asc' ? 'ascending' : 'descending') : null,
    });
    if (!column.sort) {
      th.textContent = column.label;
      return th;
    }
    th.append(
      el(
        'button',
        {
          type: 'button',
          onclick: () => {
            listState.order = isActive && listState.order !== 'desc' ? 'desc' : 'asc';
            listState.sort = column.sort;
            listState.page = 1;
            loadList();
          },
        },
        column.label,
        icon(
          direction ? (direction === 'asc' ? 'caret-up-fill' : 'caret-down-fill') : 'chevron-expand',
          'ms-1 small'
        )
      )
    );
    return th;
  }

  function renderHead() {
    setChildren(
      headRow,
      ...config.columns.map(sortHeader),
      el('th', { scope: 'col', class: 'actions text-end', text: 'Ações' })
    );
  }

  function actionButton(title, iconName, onClick, tone = 'outline-secondary') {
    return el(
      'button',
      { type: 'button', class: `btn btn-sm btn-${tone}`, title, 'aria-label': title, onclick: onClick },
      icon(iconName)
    );
  }

  function rowActions(row) {
    const buttons = [];
    if (config.detail !== false) {
      buttons.push(actionButton('Detalhes', 'eye', () => openDetail(row)));
    }
    for (const action of config.rowActions ?? []) {
      if (!action.show || action.show(row)) {
        buttons.push(
          actionButton(
            action.label,
            action.icon,
            () => action.onClick(row, { reload, openDetail }),
            action.tone
          )
        );
      }
    }
    if (config.editable !== false && row.ativo !== false) {
      buttons.push(actionButton('Editar', 'pencil', () => openForm(row)));
    }
    if (config.inactivate !== false) {
      buttons.push(
        row.ativo === false
          ? actionButton(
              'Reativar',
              'arrow-counterclockwise',
              () => toggleActive(row, true),
              'outline-success'
            )
          : actionButton('Inativar', 'archive', () => toggleActive(row, false), 'outline-danger')
      );
    }
    return el('div', { class: 'btn-group' }, buttons);
  }

  function renderRows(rows) {
    if (rows.length === 0) {
      setChildren(
        tableWrapper,
        emptyState(
          listState.q || Object.values(listState.filters).some(Boolean)
            ? 'Nenhum registro corresponde aos filtros.'
            : (config.emptyMessage ?? 'Nenhum registro cadastrado.')
        )
      );
      return;
    }
    setChildren(
      tableBody,
      ...rows.map((row) =>
        el(
          'tr',
          { class: row.ativo === false ? 'inactive' : '' },
          config.columns.map((column) =>
            el('td', { 'data-label': column.label, class: cellClass(column) }, renderCell(column, row))
          ),
          el('td', { class: 'actions text-end' }, rowActions(row))
        )
      )
    );
    setChildren(tableWrapper, table);
  }

  function pageItem(label, page, { disabled = false, active = false, ariaLabel } = {}) {
    return el(
      'li',
      { class: `page-item ${disabled ? 'disabled' : ''} ${active ? 'active' : ''}`.trim() },
      el('button', {
        type: 'button',
        class: 'page-link',
        text: label,
        'aria-label': ariaLabel,
        'aria-current': active ? 'page' : null,
        disabled,
        onclick: () => {
          listState.page = page;
          loadList();
        },
      })
    );
  }

  function renderPagination(meta) {
    const start = meta.total === 0 ? 0 : (meta.page - 1) * meta.pageSize + 1;
    const end = Math.min(meta.page * meta.pageSize, meta.total);
    footerInfo.textContent = `${formatNumber(start)}–${formatNumber(end)} de ${formatNumber(meta.total)} registro(s)`;
    const items = [pageItem('‹', meta.page - 1, { disabled: meta.page <= 1, ariaLabel: 'Página anterior' })];
    const first = Math.max(1, meta.page - 2);
    const last = Math.min(meta.totalPages, first + 4);
    for (let page = first; page <= last; page += 1) {
      items.push(pageItem(String(page), page, { active: page === meta.page }));
    }
    items.push(
      pageItem('›', meta.page + 1, { disabled: meta.page >= meta.totalPages, ariaLabel: 'Próxima página' })
    );
    setChildren(pagination, ...items);
  }

  async function loadList() {
    if (!active) return;
    writeQueryState(listState);
    renderHead();
    abortController?.abort();
    abortController = new AbortController();
    setChildren(tableWrapper, spinner());
    const params = {
      page: listState.page,
      pageSize: listState.pageSize,
      q: listState.q,
      sort: listState.sort,
      order: listState.order,
      ativo: listState.ativo,
      ...(config.fixedParams ?? {}),
      ...listState.filters,
    };
    try {
      const response = await api.get(tenantPath(endpoint), params, { signal: abortController.signal });
      if (response.meta.page > response.meta.totalPages && response.meta.total > 0) {
        listState.page = response.meta.totalPages;
        loadList();
        return;
      }
      renderRows(response.data);
      renderPagination(response.meta);
    } catch (error) {
      if (error.name === 'AbortError') {
        return;
      }
      setChildren(tableWrapper, emptyState(errorMessage(error), 'exclamation-triangle'));
    }
  }

  async function toggleActive(row, activate) {
    const name = config.titleOf ? config.titleOf(row) : (row.nome ?? `#${row.id}`);
    const confirmed = await confirmDialog({
      title: activate
        ? `Reativar ${config.singular.toLowerCase()}`
        : `Inativar ${config.singular.toLowerCase()}`,
      message: activate
        ? `Deseja reativar "${name}"?`
        : `Deseja inativar "${name}"? O registro deixa de aparecer nas listagens, mas permanece no histórico e pode ser reativado.`,
      confirmText: activate ? 'Reativar' : 'Inativar',
      tone: activate ? 'success' : 'danger',
    });
    if (!confirmed) {
      return;
    }
    try {
      if (activate) {
        await api.post(tenantPath(`${endpoint}/${row.id}/reativar`));
      } else {
        await api.delete(tenantPath(`${endpoint}/${row.id}`));
      }
      clearRefCache();
      toast(activate ? 'Registro reativado.' : 'Registro inativado.');
      loadList();
    } catch (error) {
      toastError(error);
    }
  }

  function formFields(record) {
    return config.fields.filter((field) => (record ? !field.createOnly : !field.editOnly));
  }

  function openForm(record = null) {
    const fields = formFields(record);
    const formContext = { record, ...(config.formContext?.() ?? {}) };
    const { form, readValues, showErrors } = buildForm(fields, record, { context: formContext });
    const submit = el(
      'button',
      { type: 'submit', class: 'btn btn-primary' },
      el('span', { class: 'spinner-border spinner-border-sm me-2 d-none', 'aria-hidden': 'true' }),
      record ? 'Salvar alterações' : 'Cadastrar'
    );
    const errorBox = el('div', { class: 'alert alert-danger d-none', role: 'alert' });
    const formId = `form-${Date.now()}`;
    form.id = formId;
    submit.setAttribute('form', formId);
    const dialog = openModal({
      title: record
        ? `Editar ${config.singular.toLowerCase()}`
        : `${config.feminine ? 'Nova' : 'Novo'} ${config.singular.toLowerCase()}`,
      size: config.formSize ?? 'lg',
      body: [errorBox, form],
      footer: [
        el('button', {
          type: 'button',
          class: 'btn btn-outline-secondary',
          'data-bs-dismiss': 'modal',
          text: 'Cancelar',
        }),
        submit,
      ],
    });
    dialog.element.addEventListener('shown.bs.modal', () =>
      form.querySelector('input:not([type=hidden]), select, textarea')?.focus()
    );
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorBox.classList.add('d-none');
      let values = readValues();
      if (config.transform) {
        values = config.transform(values, record);
      }
      const payload = record ? changedValues(fields, record, values) : values;
      if (record && Object.keys(payload).length === 0) {
        dialog.close();
        return;
      }
      setBusy(submit, true);
      try {
        if (record) {
          await api.patch(tenantPath(`${endpoint}/${record.id}`), payload);
        } else {
          const cleaned = Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== null));
          await api.post(tenantPath(endpoint), cleaned);
        }
        clearRefCache();
        toast(
          record
            ? 'Alterações salvas.'
            : `${config.singular} ${config.feminine ? 'cadastrada' : 'cadastrado'} com sucesso.`
        );
        dialog.close();
        loadList();
      } catch (error) {
        const unmatched = showErrors(error.details);
        errorBox.textContent = unmatched.length ? `${error.message} ${unmatched.join(' ')}` : error.message;
        errorBox.classList.remove('d-none');
      } finally {
        setBusy(submit, false);
      }
    });
  }

  async function openDetail(row) {
    const body = el('div', {}, spinner());
    const dialog = openModal({
      title: config.titleOf ? config.titleOf(row) : config.singular,
      size: 'xl',
      body,
    });
    try {
      const response = await api.get(tenantPath(`${endpoint}/${row.id}`));
      const record = response.data;
      const grid = el('dl', { class: 'detail-grid mb-0' });
      for (const item of config.detailFields ?? config.columns) {
        const value = item.render ? item.render(record) : record[item.key];
        grid.append(
          el(
            'div',
            {},
            el('dt', { text: item.label }),
            el('dd', {}, value === null || value === undefined || value === '' ? '—' : value)
          )
        );
      }
      grid.append(el('div', {}, el('dt', { text: 'Cadastro' }), el('dd', {}, activeBadge(record.ativo))));
      const sections = [el('section', { class: 'mb-4' }, grid)];
      for (const section of config.detailSections ?? []) {
        if (section.show && !section.show(record)) {
          continue;
        }
        const holder = el('div', {}, spinner());
        sections.push(
          el(
            'section',
            { class: 'mb-4' },
            el('h3', { class: 'h6 text-uppercase text-body-secondary mb-3', text: section.title }),
            holder
          )
        );
        Promise.resolve(section.render(record, { reload, close: dialog.close }))
          .then((node) => setChildren(holder, node))
          .catch((error) =>
            setChildren(holder, el('div', { class: 'text-danger', text: errorMessage(error) }))
          );
      }
      setChildren(body, ...sections);
    } catch (error) {
      setChildren(body, el('div', { class: 'alert alert-danger', text: errorMessage(error) }));
    }
  }

  const search = el('input', {
    type: 'search',
    id: 'busca',
    class: 'form-control form-control-sm',
    placeholder: config.searchPlaceholder ?? 'Buscar…',
    value: listState.q,
    'aria-label': 'Buscar',
  });
  search.addEventListener(
    'input',
    debounce(() => {
      listState.q = search.value.trim();
      listState.page = 1;
      loadList();
    }, 300)
  );

  const activeSelect = el(
    'select',
    { id: 'filtro-ativo', class: 'form-select form-select-sm' },
    [
      ['ativos', 'Ativos'],
      ['inativos', 'Inativos'],
      ['todos', 'Todos'],
    ].map(([value, text]) => el('option', { value, text, selected: listState.ativo === value }))
  );
  const filterCount = el('span', { class: 'badge rounded-pill text-bg-secondary ms-1' });
  const filterToggle = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-outline-secondary btn-sm filter-toggle',
      'aria-expanded': 'false',
      'aria-controls': 'filtros-lista',
    },
    icon('funnel', 'me-1'),
    'Filtros',
    filterCount
  );
  const updateFilterCount = () => {
    const active =
      Object.values(listState.filters).filter(
        (value) => value !== undefined && value !== null && value !== ''
      ).length + (listState.ativo !== 'ativos' ? 1 : 0);
    filterCount.textContent = String(active);
    filterCount.classList.toggle('d-none', active === 0);
  };
  updateFilterCount();

  activeSelect.addEventListener('change', () => {
    listState.ativo = activeSelect.value;
    listState.page = 1;
    updateFilterCount();
    loadList();
  });

  const pageSizeSelect = el(
    'select',
    { class: 'form-select form-select-sm w-auto', 'aria-label': 'Registros por página' },
    PAGE_SIZES.map((size) =>
      el('option', { value: size, text: `${size} por página`, selected: size === listState.pageSize })
    )
  );
  pageSizeSelect.addEventListener('change', () => {
    listState.pageSize = Number(pageSizeSelect.value);
    listState.page = 1;
    loadList();
  });

  const filters = (config.filters ?? []).map((filter) =>
    filterControl(filter, listState.filters[filter.name], (value) => {
      listState.filters[filter.name] = value;
      listState.page = 1;
      updateFilterCount();
      loadList();
    })
  );

  const headerActions = [...(config.headerActions?.({ reload }) ?? [])];
  if (config.create !== false) {
    headerActions.push(
      el(
        'button',
        { type: 'button', class: 'btn btn-primary', onclick: () => openForm() },
        icon('plus-lg', 'me-1'),
        `${config.feminine ? 'Nova' : 'Novo'} ${config.singular.toLowerCase()}`
      )
    );
  }

  setChildren(
    container,
    pageHeader(config.title, config.subtitle, ...headerActions),
    config.intro ? config.intro() : null,
    el(
      'section',
      { class: 'surface' },
      el(
        'div',
        { class: 'toolbar' },
        el(
          'div',
          { class: 'search-field' },
          el('label', { class: 'form-label', for: 'busca', text: 'Busca' }),
          search
        ),
        filters.length || config.inactivate !== false ? filterToggle : null,
        el(
          'div',
          { class: 'toolbar-filters', id: 'filtros-lista' },
          filters,
          config.inactivate !== false
            ? el(
                'div',
                { class: 'filter-field' },
                el('label', { class: 'form-label', for: 'filtro-ativo', text: 'Cadastro' }),
                activeSelect
              )
            : null
        )
      ),
      tableWrapper,
      el(
        'div',
        { class: 'table-footer' },
        footerInfo,
        el(
          'div',
          { class: 'd-flex flex-wrap gap-2 align-items-center' },
          pageSizeSelect,
          el('nav', { 'aria-label': 'Paginação' }, pagination)
        )
      )
    )
  );
  filterToggle.addEventListener('click', () => {
    const toolbar = filterToggle.closest('.toolbar');
    const open = !toolbar.classList.contains('filters-open');
    toolbar.classList.toggle('filters-open', open);
    filterToggle.setAttribute('aria-expanded', String(open));
  });
  loadList();
  return () => {
    active = false;
    abortController?.abort();
  };
}
