export class PortalApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || 'Não foi possível concluir a operação.');
    this.status = status;
    this.details = body?.error?.details ?? [];
  }
}

export function createPortalSession(slug) {
  const apiBase = `/api/v1/portal/${encodeURIComponent(slug)}`;
  const listeners = new Set();
  let current = null;

  async function request(url, { method = 'GET', body } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && current?.csrfToken) headers['X-CSRF-Token'] = current.csrfToken;
    const response = await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 204) return null;
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new PortalApiError(response.status, payload);
    return payload;
  }

  function set(value) {
    current = value;
    listeners.forEach((listener) => listener(current));
  }

  async function guarded(operation) {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof PortalApiError && error.status === 401 && current) set(null);
      throw error;
    }
  }

  return {
    get current() {
      return current;
    },
    onChange(listener) {
      listeners.add(listener);
    },
    async load() {
      const response = await request(`${apiBase}/sessao`);
      set(response.data ?? null);
      return current;
    },
    async login(email, senha) {
      const response = await request(`${apiBase}/login`, { method: 'POST', body: { email, senha } });
      set(response.data);
      return current;
    },
    async logout() {
      if (current?.conta.demo) {
        await request('/api/v1/demo/portal', { method: 'DELETE' }).catch(() => null);
      } else {
        await request(`${apiBase}/logout`, { method: 'POST' }).catch(() => null);
      }
      set(null);
    },
    async changePassword(senhaAtual, novaSenha) {
      await guarded(() =>
        request(`${apiBase}/senha`, {
          method: 'POST',
          body: { senha_atual: senhaAtual, nova_senha: novaSenha },
        })
      );
      set({ ...current, conta: { ...current.conta, troca_senha_obrigatoria: false } });
    },
    participation(enqueteId) {
      return guarded(() => request(`${apiBase}/enquetes/${enqueteId}/participacao`)).then((r) => r.data);
    },
    history() {
      return guarded(() => request(`${apiBase}/participacoes`)).then((r) => r.data);
    },
    vote(enqueteId, opcaoId) {
      return guarded(() =>
        request(`${apiBase}/enquetes/${enqueteId}/votos`, { method: 'POST', body: { opcao_id: opcaoId } })
      ).then((r) => r.data);
    },
  };
}

export async function demoConfig() {
  const response = await fetch('/api/v1/demo', { headers: { Accept: 'application/json' } });
  if (!response.ok) return { habilitado: false };
  return (await response.json()).data;
}

export async function startPortalDemo(slug, perfil) {
  const response = await fetch('/api/v1/demo/portal', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(perfil ? { slug, perfil } : { slug }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new PortalApiError(response.status, payload);
  return payload.data;
}
