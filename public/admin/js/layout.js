const STORAGE_KEY = 'condosync-menu';
const DESKTOP_QUERY = window.matchMedia('(min-width: 992px)');
const WIDE_QUERY = window.matchMedia('(min-width: 1280px)');

function readPreference() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'recolhido' || value === 'expandido' ? value : null;
  } catch {
    return null;
  }
}

function savePreference(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    return;
  }
}

function isCollapsed() {
  const preference = readPreference();
  if (preference) return preference === 'recolhido';
  return !WIDE_QUERY.matches;
}

function applyCollapsed(collapsed) {
  const button = document.getElementById('sidebar-collapse');
  document.documentElement.classList.toggle('sidebar-collapsed', collapsed);
  const text = collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral';
  button.setAttribute('aria-pressed', String(collapsed));
  button.setAttribute('aria-label', text);
  button.title = text;
}

export function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-toggle').setAttribute('aria-expanded', 'false');
}

export function setupLayout() {
  const sidebar = document.getElementById('sidebar');
  const toggle = document.getElementById('sidebar-toggle');
  applyCollapsed(isCollapsed());
  requestAnimationFrame(() =>
    requestAnimationFrame(() => document.documentElement.classList.add('layout-ready'))
  );

  toggle.addEventListener('click', () => {
    const open = !sidebar.classList.contains('open');
    sidebar.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) sidebar.querySelector('a')?.focus();
  });
  document.getElementById('sidebar-collapse').addEventListener('click', () => {
    const collapsed = !document.documentElement.classList.contains('sidebar-collapsed');
    savePreference(collapsed ? 'recolhido' : 'expandido');
    applyCollapsed(collapsed);
  });
  document.getElementById('sidebar-backdrop').addEventListener('click', closeSidebar);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && sidebar.classList.contains('open')) {
      closeSidebar();
      toggle.focus();
    }
  });
  DESKTOP_QUERY.addEventListener('change', (event) => {
    if (event.matches) closeSidebar();
  });
  WIDE_QUERY.addEventListener('change', () => {
    if (!readPreference()) applyCollapsed(isCollapsed());
  });
}
