export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || `Falha na requisição (${status}).`);
    this.status = status;
    this.code = body?.error?.code;
    this.details = body?.error?.details ?? [];
  }
}

let csrfToken = null;
let unauthorizedHandler = () => {
  window.location.assign(
    `/admin/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
  );
};

export function setCsrfToken(token) {
  csrfToken = token;
}

export function onUnauthorized(handler) {
  unauthorizedHandler = handler;
}

function buildUrl(path, params) {
  const url = new URL(path.startsWith('/api/') ? path : `/api/v1${path}`, window.location.origin);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, value);
    }
  }
  return url;
}

async function parseBody(response) {
  if (response.status === 204) {
    return null;
  }
  const type = response.headers.get('content-type') || '';
  return type.includes('application/json') ? response.json() : null;
}

export async function request(method, path, { params, body, form, signal } = {}) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET' && csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const response = await fetch(buildUrl(path, params), {
    method,
    headers,
    body: payload,
    credentials: 'same-origin',
    signal,
  });
  const data = await parseBody(response);
  if (response.status === 401 && !path.startsWith('/auth/login')) {
    unauthorizedHandler();
    throw new ApiError(401, data);
  }
  if (!response.ok) {
    throw new ApiError(response.status, data);
  }
  return data;
}

export const api = {
  get: (path, params, options) => request('GET', path, { params, ...options }),
  post: (path, body) => request('POST', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
  put: (path, body) => request('PUT', path, { body }),
  delete: (path) => request('DELETE', path),
  upload: (path, form) => request('POST', path, { form }),
};

export async function downloadFile(path, params, fallbackName) {
  const response = await fetch(buildUrl(path, params), { credentials: 'same-origin' });
  if (!response.ok) {
    const body = await parseBody(response).catch(() => null);
    throw new ApiError(response.status, body);
  }
  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = match ? match[1] : fallbackName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
