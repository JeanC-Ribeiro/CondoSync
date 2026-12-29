export class PortalApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || 'Não foi possível concluir a operação.');
    this.status = status;
    this.details = body?.error?.details ?? [];
  }
}

export class PortalSessionReplacedError extends Error {}

export function createPortalSession(slug) {
  const apiBase = `/api/v1/portal/${encodeURIComponent(slug)}`;
  const listeners = new Set();
  let current = null;
  let pendingLogout = null;

  async function request(
    url,
    { method = 'GET', body, csrfToken = current?.csrfToken, expectNoContent = false } = {}
  ) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;
    const response = await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 204) return null;
    const payload = await response.json().catch(() => null);
    if (!response.ok || expectNoContent) throw new PortalApiError(response.status, payload);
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

  function requestLogout(target) {
    const options = { csrfToken: target.csrfToken, expectNoContent: true };
    return target.conta.demo
      ? request('/api/v1/demo/portal', { ...options, method: 'DELETE' })
      : request(`${apiBase}/logout`, { ...options, method: 'POST' });
  }

  async function confirmLogout(target) {
    try {
      await requestLogout(target);
    } catch (error) {
      const { data: active } = await request(`${apiBase}/sessao`);
      if (active === null) return;
      if (active?.csrfToken && active.csrfToken !== target.csrfToken) {
        set(active);
        throw new PortalSessionReplacedError();
      }
      throw error;
    }
  }

  async function endCurrentSession() {
    if (!current) return;
    await confirmLogout(current);
    set(null);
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
    logout() {
      pendingLogout ??= endCurrentSession().finally(() => {
        pendingLogout = null;
      });
      return pendingLogout;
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
