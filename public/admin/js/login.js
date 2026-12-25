import { api, ApiError } from './api.js';
import { setBusy } from './ui.js';

const form = document.getElementById('login-form');
const alertBox = document.getElementById('login-alert');
const submit = document.getElementById('login-submit');
const demoArea = document.getElementById('demo-area');
const demoButton = document.getElementById('demo-start');
const params = new URLSearchParams(window.location.search);

function safeNext() {
  const next = params.get('next');
  return next && next.startsWith('/admin') && !next.startsWith('//') && !next.startsWith('/admin/login')
    ? next
    : '/admin';
}

function showAlert(message, tone = 'danger') {
  alertBox.className = `alert alert-${tone}`;
  alertBox.textContent = message;
}

if (params.get('demo') === 'expirada') {
  showAlert('A sessão demonstrativa expirou. Os dados temporários foram descartados.', 'warning');
}

document.getElementById('toggle-password').addEventListener('click', (event) => {
  const input = document.getElementById('senha');
  const button = event.currentTarget;
  const visible = input.type === 'text';
  input.type = visible ? 'password' : 'text';
  button.setAttribute('aria-pressed', String(!visible));
  button.setAttribute('aria-label', visible ? 'Mostrar senha' : 'Ocultar senha');
  button.querySelector('i').className = `bi ${visible ? 'bi-eye' : 'bi-eye-slash'}`;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  form.classList.add('was-validated');
  if (!form.checkValidity()) {
    return;
  }
  setBusy(submit, true);
  alertBox.className = 'alert alert-danger d-none';
  try {
    await api.post('/auth/login', { email: form.email.value.trim(), senha: form.senha.value });
    window.location.assign(safeNext());
  } catch (error) {
    const message =
      error instanceof ApiError && error.status === 429
        ? error.message
        : error.message || 'Não foi possível entrar.';
    showAlert(message);
    form.senha.value = '';
    form.senha.focus();
    setBusy(submit, false);
  }
});

api
  .get('/demo')
  .then((response) => {
    if (response.data.habilitado) {
      demoArea.classList.remove('d-none');
    }
  })
  .catch(() => {});

demoButton.addEventListener('click', async () => {
  setBusy(demoButton, true);
  try {
    await api.post('/demo/sessoes');
    window.location.assign('/admin');
  } catch (error) {
    showAlert(error.message);
    setBusy(demoButton, false);
  }
});
