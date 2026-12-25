const BOOLEAN_ATTRIBUTES = new Set([
  'disabled',
  'checked',
  'required',
  'selected',
  'hidden',
  'readonly',
  'multiple',
]);

function applyAttribute(node, key, value) {
  if (value === undefined || value === null || value === false) {
    return;
  }
  if (key === 'class') {
    node.className = Array.isArray(value) ? value.filter(Boolean).join(' ') : value;
  } else if (key === 'text') {
    node.textContent = value;
  } else if (key === 'dataset') {
    Object.assign(node.dataset, value);
  } else if (key.startsWith('on') && typeof value === 'function') {
    node.addEventListener(key.slice(2).toLowerCase(), value);
  } else if (BOOLEAN_ATTRIBUTES.has(key)) {
    node[key] = Boolean(value);
    if (value) {
      node.setAttribute(key, '');
    }
  } else if (key === 'value') {
    node.value = value;
  } else {
    node.setAttribute(key, value === true ? '' : String(value));
  }
}

export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes ?? {})) {
    applyAttribute(node, key, value);
  }
  append(node, children);
  return node;
}

export function append(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) {
      continue;
    }
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  node.replaceChildren();
  return node;
}

export function icon(name, extraClass = '') {
  return el('i', { class: `bi bi-${name} ${extraClass}`.trim(), 'aria-hidden': 'true' });
}

export function initials(name) {
  return String(name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

export function spinner(label = 'Carregando…') {
  return el(
    'div',
    { class: 'loading-overlay' },
    el(
      'div',
      { class: 'spinner-border text-primary', role: 'status' },
      el('span', { class: 'visually-hidden', text: label })
    )
  );
}

export function emptyState(message, iconName = 'inbox') {
  return el('div', { class: 'empty-state' }, icon(iconName), el('p', { class: 'mb-0', text: message }));
}

let idCounter = 0;
export function uniqueId(prefix = 'cs') {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

export function setChildren(node, ...children) {
  node.replaceChildren();
  return append(node, children);
}
