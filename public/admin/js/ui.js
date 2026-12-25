import { el, icon } from './dom.js';
import { label, TONES } from './format.js';

export function toast(message, tone = 'success') {
  const iconName = {
    success: 'check-circle-fill',
    danger: 'exclamation-octagon-fill',
    warning: 'exclamation-triangle-fill',
    info: 'info-circle-fill',
  }[tone];
  const node = el(
    'div',
    {
      class: `toast align-items-center text-bg-${tone} border-0`,
      role: tone === 'danger' ? 'alert' : 'status',
    },
    el(
      'div',
      { class: 'd-flex' },
      el(
        'div',
        { class: 'toast-body d-flex gap-2 align-items-start' },
        icon(iconName),
        el('span', { text: message })
      ),
      el('button', {
        type: 'button',
        class: 'btn-close btn-close-white me-2 m-auto',
        'data-bs-dismiss': 'toast',
        'aria-label': 'Fechar',
      })
    )
  );
  document.getElementById('toasts').append(node);
  const instance = window.bootstrap.Toast.getOrCreateInstance(node, {
    delay: tone === 'danger' ? 7000 : 4000,
  });
  node.addEventListener('hidden.bs.toast', () => node.remove());
  instance.show();
}

export function errorMessage(error) {
  if (error?.details?.length) {
    const first = error.details.find((detail) => detail.mensagem);
    if (first && error.status !== 400) {
      return `${error.message} ${first.mensagem}`;
    }
  }
  return error?.message || 'Ocorreu um erro inesperado.';
}

export function toastError(error) {
  toast(errorMessage(error), 'danger');
}

export function badge(group, value) {
  const tone = TONES[group]?.[value] ?? 'secondary';
  const textClass = tone === 'warning' || tone === 'info' || tone === 'light' ? 'text-dark' : '';
  return el('span', {
    class: `badge badge-soft text-bg-${tone} ${textClass}`.trim(),
    text: label(group, value),
  });
}

export function activeBadge(active) {
  return el('span', {
    class: `badge badge-soft ${active ? 'text-bg-success' : 'text-bg-secondary'}`,
    text: active ? 'Ativo' : 'Inativo',
  });
}

export function openModal({ title, body, footer, size = 'lg', onHidden }) {
  const titleId = `modal-title-${Date.now()}`;
  const modal = el(
    'div',
    { class: 'modal fade', tabindex: '-1', 'aria-labelledby': titleId, 'aria-modal': 'true', role: 'dialog' },
    el(
      'div',
      { class: `modal-dialog modal-dialog-scrollable modal-${size} modal-fullscreen-sm-down` },
      el(
        'div',
        { class: 'modal-content' },
        el(
          'div',
          { class: 'modal-header' },
          el('h2', { class: 'modal-title h5', id: titleId, text: title }),
          el('button', {
            type: 'button',
            class: 'btn-close',
            'data-bs-dismiss': 'modal',
            'aria-label': 'Fechar',
          })
        ),
        el('div', { class: 'modal-body' }, body),
        footer ? el('div', { class: 'modal-footer' }, footer) : null
      )
    )
  );
  document.body.append(modal);
  const instance = new window.bootstrap.Modal(modal);
  modal.addEventListener('hidden.bs.modal', () => {
    instance.dispose();
    modal.remove();
    onHidden?.();
  });
  instance.show();
  return { element: modal, close: () => instance.hide() };
}

export function confirmDialog({ title, message, confirmText = 'Confirmar', tone = 'danger' }) {
  return new Promise((resolve) => {
    let confirmed = false;
    const confirmButton = el('button', {
      type: 'button',
      class: `btn btn-${tone}`,
      text: confirmText,
      onclick: () => {
        confirmed = true;
        dialog.close();
      },
    });
    const dialog = openModal({
      title,
      size: 'md',
      body: el('p', { class: 'mb-0', text: message }),
      footer: [
        el('button', {
          type: 'button',
          class: 'btn btn-outline-secondary',
          'data-bs-dismiss': 'modal',
          text: 'Cancelar',
        }),
        confirmButton,
      ],
      onHidden: () => resolve(confirmed),
    });
    dialog.element.addEventListener('shown.bs.modal', () => confirmButton.focus());
  });
}

export function setBusy(button, busy) {
  button.disabled = busy;
  const spin = button.querySelector('.spinner-border');
  if (spin) {
    spin.classList.toggle('d-none', !busy);
  }
}

export function pageHeader(title, subtitle, ...actions) {
  return el(
    'div',
    { class: 'page-header' },
    el('div', {}, el('h1', { text: title }), subtitle ? el('p', { text: subtitle }) : null),
    actions.length ? el('div', { class: 'd-flex flex-wrap gap-2' }, actions) : null
  );
}
