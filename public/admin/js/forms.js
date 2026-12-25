import { api } from './api.js';
import { el, icon, uniqueId, setChildren } from './dom.js';
import { options as labelOptions, toLocalInput } from './format.js';
import { tenantPath } from './state.js';
import { errorMessage } from './ui.js';

const refCache = new Map();

export function clearRefCache() {
  refCache.clear();
}

async function loadRefOptions(ref) {
  const params = { pageSize: 100, ativo: 'ativos', ...(ref.params ?? {}) };
  const key = `${ref.endpoint}?${new URLSearchParams(params)}`;
  if (!refCache.has(key)) {
    const path = ref.global ? ref.endpoint : tenantPath(ref.endpoint);
    refCache.set(
      key,
      api.get(path, params).then((response) => response.data)
    );
    refCache.get(key).catch(() => refCache.delete(key));
  }
  return refCache.get(key);
}

function refLabel(ref, row) {
  return typeof ref.label === 'function' ? ref.label(row) : row[ref.label ?? 'nome'];
}

function staticOptions(field) {
  if (typeof field.options === 'string') {
    return labelOptions(field.options);
  }
  return field.options ?? [];
}

function initialValue(field, record) {
  if (record && field.valueFrom) {
    return field.valueFrom(record);
  }
  if (record && record[field.name] !== undefined) {
    return record[field.name];
  }
  return typeof field.default === 'function' ? field.default() : field.default;
}

function buildInput(field, value, inputId) {
  const common = { id: inputId, name: field.name, required: field.required, disabled: field.disabled };
  switch (field.type) {
    case 'textarea':
      return el('textarea', {
        ...common,
        class: 'form-control',
        rows: field.rows ?? 4,
        maxlength: field.maxlength,
        value: value ?? '',
      });
    case 'select': {
      const select = el('select', { ...common, class: 'form-select' });
      if (!field.required || field.placeholder) {
        select.append(el('option', { value: '', text: field.placeholder ?? '—' }));
      }
      for (const option of staticOptions(field)) {
        select.append(
          el('option', {
            value: option.value,
            text: option.text,
            selected: String(option.value) === String(value ?? ''),
          })
        );
      }
      return select;
    }
    case 'ref':
      return el(
        'select',
        { ...common, class: 'form-select', 'data-loading': 'true' },
        el('option', { value: '', text: 'Carregando…' })
      );
    case 'multiref':
      return el('select', { ...common, class: 'form-select', multiple: true, size: 6 });
    case 'boolean':
      return el('input', {
        ...common,
        type: 'checkbox',
        class: 'form-check-input',
        role: 'switch',
        checked: Boolean(value),
      });
    case 'datetime':
      return el('input', {
        ...common,
        type: 'datetime-local',
        class: 'form-control',
        value: toLocalInput(value),
      });
    case 'date':
      return el('input', {
        ...common,
        type: 'date',
        class: 'form-control',
        value: value ?? '',
        max: field.max,
        min: field.min,
      });
    case 'number':
      return el('input', {
        ...common,
        type: 'number',
        class: 'form-control',
        value: value ?? '',
        min: field.min,
        max: field.max,
        step: field.step ?? '1',
      });
    default:
      return el('input', {
        ...common,
        type: field.type ?? 'text',
        class: 'form-control',
        value: value ?? '',
        maxlength: field.maxlength,
        placeholder: field.placeholder,
        autocomplete: field.autocomplete ?? 'off',
        inputmode: field.inputmode,
      });
  }
}

async function populateRef(select, field, value, record) {
  const ref = field.ref;
  try {
    const rows = await loadRefOptions(ref);
    setChildren(select, el('option', { value: '', text: field.required ? 'Selecione…' : '—' }));
    let found = false;
    for (const row of rows.filter((item) => !ref.filter || ref.filter(item))) {
      const isSelected = String(row.id) === String(value ?? '');
      found ||= isSelected;
      select.append(el('option', { value: row.id, text: refLabel(ref, row), selected: isSelected }));
    }
    if (value && !found) {
      const text = (field.currentLabel && record?.[field.currentLabel]) || `Registro #${value}`;
      select.append(el('option', { value, text: `${text} (inativo)`, selected: true }));
    }
  } catch (error) {
    setChildren(select, el('option', { value: '', text: errorMessage(error) }));
  } finally {
    select.removeAttribute('data-loading');
  }
}

async function populateMultiRef(select, field, values) {
  const rows = await loadRefOptions(field.ref).catch(() => []);
  const selected = new Set((values ?? []).map((item) => String(item?.id ?? item)));
  for (const row of rows) {
    select.append(
      el('option', { value: row.id, text: refLabel(field.ref, row), selected: selected.has(String(row.id)) })
    );
  }
}

function buildImageField(field, value, record, inputId, uploader) {
  const hidden = el('input', { type: 'hidden', name: field.name, value: value ?? '' });
  const previewUrl = field.previewKey ? record?.[field.previewKey] : null;
  const preview = el('img', {
    class: 'preview',
    alt: 'Pré-visualização da imagem',
    src: previewUrl || '/assets/img/logo-mark.svg',
  });
  const status = el('div', {
    class: 'form-text',
    text: 'JPEG, PNG ou WebP. A imagem é convertida e otimizada automaticamente.',
  });
  const fileInput = el('input', {
    type: 'file',
    id: inputId,
    class: 'form-control',
    accept: 'image/jpeg,image/png,image/webp',
  });
  const removeButton = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-outline-secondary btn-sm mt-2',
      onclick: () => {
        hidden.value = '';
        preview.src = '/assets/img/logo-mark.svg';
        hidden.dispatchEvent(new Event('change', { bubbles: true }));
      },
    },
    icon('x-lg', 'me-1'),
    'Remover imagem'
  );
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) {
      return;
    }
    status.textContent = 'Enviando…';
    status.classList.remove('text-danger');
    try {
      const uploaded = await uploader(file, field.finalidade);
      hidden.value = uploaded.id;
      preview.src = uploaded.url;
      status.textContent = 'Imagem enviada com sucesso.';
    } catch (error) {
      status.textContent = errorMessage(error);
      status.classList.add('text-danger');
      fileInput.value = '';
    }
  });
  return el(
    'div',
    { class: 'image-field' },
    preview,
    el('div', { class: 'flex-grow-1' }, fileInput, status, removeButton),
    hidden
  );
}

function buildOptionsEditor(field, value) {
  const list = el('div', { class: 'options-editor', 'data-options-field': field.name });
  const addRow = (text = '') => {
    const input = el('input', {
      type: 'text',
      class: 'form-control',
      value: text,
      maxlength: 120,
      'aria-label': 'Texto da opção',
    });
    const row = el(
      'div',
      { class: 'option-row' },
      input,
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn-outline-danger',
          'aria-label': 'Remover opção',
          onclick: () => row.remove(),
        },
        icon('trash')
      )
    );
    list.append(row);
    return input;
  };
  const initial = (value ?? []).map((option) => (typeof option === 'string' ? option : option.texto));
  for (const text of initial.length ? initial : ['', '']) {
    addRow(text);
  }
  const addButton = el(
    'button',
    { type: 'button', class: 'btn btn-outline-primary btn-sm', onclick: () => addRow().focus() },
    icon('plus-lg', 'me-1'),
    'Adicionar opção'
  );
  return el('div', {}, list, addButton);
}

export function uploadImage(file, finalidade) {
  const form = new FormData();
  form.append('finalidade', finalidade);
  form.append('arquivo', file);
  return api.upload(tenantPath('/arquivos'), form).then((response) => response.data);
}

export function buildForm(fields, record = null, { uploader = uploadImage, context = {} } = {}) {
  const form = el('form', { class: 'row g-3', novalidate: true });
  const controls = new Map();
  for (const field of fields) {
    const value = initialValue(field, record);
    const inputId = uniqueId(`campo-${field.name}`);
    let control;
    if (field.type === 'image') {
      control = buildImageField(field, value, record, inputId, uploader);
    } else if (field.type === 'options') {
      control = buildOptionsEditor(field, value);
    } else {
      control = buildInput(field, value, inputId);
    }
    const feedback = el('div', { class: 'invalid-feedback', 'data-feedback-for': field.name });
    const help = field.help ? el('div', { class: 'form-text', text: field.help }) : null;
    let wrapper;
    if (field.type === 'boolean') {
      wrapper = el(
        'div',
        { class: field.col ?? 'col-md-6', 'data-field': field.name },
        el(
          'div',
          { class: 'form-check form-switch mt-md-4' },
          control,
          el('label', { class: 'form-check-label', for: inputId, text: field.label }),
          feedback
        ),
        help
      );
    } else {
      wrapper = el(
        'div',
        { class: field.col ?? 'col-md-6', 'data-field': field.name },
        el(
          'label',
          { class: 'form-label', for: inputId },
          field.label,
          field.required
            ? el('span', { class: 'required-mark ms-1', 'aria-hidden': 'true', text: '*' })
            : null
        ),
        control,
        feedback,
        help
      );
    }
    controls.set(field.name, { field, control, wrapper });
    form.append(wrapper);
    if (field.type === 'ref') {
      populateRef(control, field, value, record);
    } else if (field.type === 'multiref') {
      populateMultiRef(control, field, value);
    }
  }

  function readValues() {
    const values = {};
    for (const [name, { field, control }] of controls) {
      if (field.readOnly) {
        continue;
      }
      if (field.type === 'boolean') {
        values[name] = control.checked;
      } else if (field.type === 'multiref') {
        values[name] = Array.from(control.selectedOptions).map((option) => Number(option.value));
      } else if (field.type === 'options') {
        values[name] = Array.from(control.querySelectorAll('input'))
          .map((input) => input.value.trim())
          .filter(Boolean);
      } else if (field.type === 'image') {
        values[name] = control.querySelector('input[type=hidden]').value || null;
      } else if (field.type === 'ref' || field.type === 'number') {
        values[name] = control.value === '' ? null : Number(control.value);
      } else {
        values[name] = control.value === '' ? null : control.value;
      }
    }
    return values;
  }

  function refreshVisibility() {
    const values = readValues();
    for (const { field, wrapper } of controls.values()) {
      if (field.showIf) {
        wrapper.classList.toggle('d-none', !field.showIf(values, context));
      }
    }
  }

  function visibleValues() {
    const values = readValues();
    for (const { field, wrapper } of controls.values()) {
      if (wrapper.classList.contains('d-none')) {
        delete values[field.name];
      }
    }
    return values;
  }

  function clearErrors() {
    form.querySelectorAll('.is-invalid').forEach((node) => node.classList.remove('is-invalid'));
    form.querySelectorAll('.invalid-feedback').forEach((node) => {
      node.textContent = '';
      node.classList.remove('d-block');
    });
  }

  function showErrors(details) {
    clearErrors();
    let firstInvalid = null;
    const unmatched = [];
    for (const detail of details ?? []) {
      const entry = controls.get(detail.campo);
      if (!entry) {
        unmatched.push(detail.mensagem);
        continue;
      }
      const target = entry.control.matches?.('input, select, textarea')
        ? entry.control
        : entry.control.querySelector('input, select, textarea');
      target?.classList.add('is-invalid');
      target?.setAttribute('aria-invalid', 'true');
      const feedback = entry.wrapper.querySelector('[data-feedback-for]');
      feedback.textContent = detail.mensagem;
      feedback.classList.add('d-block');
      firstInvalid ??= target;
    }
    firstInvalid?.focus();
    return unmatched;
  }

  form.addEventListener('change', refreshVisibility);
  form.addEventListener('input', (event) => {
    event.target.classList?.remove('is-invalid');
    event.target.removeAttribute?.('aria-invalid');
  });
  refreshVisibility();

  return { form, readValues: visibleValues, showErrors, clearErrors, controls };
}

function normalizeForCompare(value) {
  if (Array.isArray(value)) {
    return JSON.stringify(
      value.map((item) => (typeof item === 'object' && item !== null ? (item.id ?? item.texto) : item))
    );
  }
  if (value === undefined || value === '') {
    return 'null';
  }
  return JSON.stringify(value);
}

export function changedValues(fields, record, values) {
  const changes = {};
  for (const field of fields) {
    if (!(field.name in values)) {
      continue;
    }
    let original = record && field.valueFrom ? field.valueFrom(record) : record?.[field.name];
    if (field.type === 'datetime' && original) {
      original = toLocalInput(original);
    }
    if (field.type === 'options' && Array.isArray(original)) {
      original = original.map((option) => option.texto);
    }
    if (normalizeForCompare(original ?? null) !== normalizeForCompare(values[field.name])) {
      changes[field.name] = values[field.name];
    }
  }
  return changes;
}
