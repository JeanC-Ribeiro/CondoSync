const STORAGE_KEY = 'condosync-condominio';
const listeners = new Set();

export const state = {
  session: null,
  condominios: [],
  condominio: null,
  referencias: null,
};

export function isPlatformAdmin() {
  return state.session?.admin?.papel === 'plataforma';
}

export function isDemo() {
  return Boolean(state.session?.admin?.demo);
}

export function tenantPath(path = '') {
  if (!state.condominio) {
    throw new Error('Nenhum condomínio selecionado.');
  }
  return `/condominios/${state.condominio.id}${path}`;
}

export function supportsResidential() {
  return state.condominio && state.condominio.tipo !== 'empresarial';
}

export function unitTerms() {
  return state.condominio?.tipo === 'empresarial'
    ? { singular: 'Sala', plural: 'Salas', pluralLower: 'salas' }
    : { singular: 'Unidade', plural: 'Unidades', pluralLower: 'unidades' };
}

export function supportsBusiness() {
  return state.condominio && state.condominio.tipo !== 'residencial';
}

export function setCondominios(condominios) {
  state.condominios = condominios;
  const stored = Number(readStored());
  const selected = condominios.find((item) => item.id === stored) ?? condominios[0] ?? null;
  state.condominio = selected;
}

export function selectCondominio(id) {
  const selected = state.condominios.find((item) => item.id === Number(id));
  if (!selected) {
    return;
  }
  state.condominio = selected;
  try {
    localStorage.setItem(STORAGE_KEY, String(selected.id));
  } catch {
    return notify();
  }
  notify();
}

function readStored() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function notify() {
  for (const listener of listeners) {
    listener(state.condominio);
  }
}

export function onCondominioChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
