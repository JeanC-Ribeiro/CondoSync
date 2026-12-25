import { api } from '../api.js';
import { el, icon, setChildren } from '../dom.js';
import { buildForm } from '../forms.js';
import { formatDateTime, label } from '../format.js';
import { isDemo, state } from '../state.js';
import { pageHeader, setBusy, toast } from '../ui.js';

export function renderPerfilPage(container) {
  const admin = state.session.admin;
  const info = el(
    'dl',
    { class: 'detail-grid' },
    [
      ['Nome', admin.nome],
      ['E-mail', admin.email],
      ['Papel', label('papel', admin.papel)],
      ['Sessão expira em', formatDateTime(state.session.sessao_expira_em)],
      ['Condomínios acessíveis', state.condominios.map((item) => item.nome).join(', ') || '—'],
    ].map(([term, value]) => el('div', {}, el('dt', { text: term }), el('dd', { text: value })))
  );

  let passwordSection;
  if (isDemo()) {
    passwordSection = el(
      'div',
      { class: 'alert alert-warning mb-0' },
      icon('info-circle', 'me-1'),
      'A alteração de senha não está disponível no ambiente demonstrativo.'
    );
  } else {
    const fields = [
      {
        name: 'senha_atual',
        label: 'Senha atual',
        type: 'password',
        required: true,
        autocomplete: 'current-password',
        col: 'col-md-4',
      },
      {
        name: 'nova_senha',
        label: 'Nova senha',
        type: 'password',
        required: true,
        autocomplete: 'new-password',
        col: 'col-md-4',
        help: 'Mínimo de 10 caracteres, com letras e números.',
      },
      {
        name: 'confirmacao',
        label: 'Confirme a nova senha',
        type: 'password',
        required: true,
        autocomplete: 'new-password',
        col: 'col-md-4',
      },
    ];
    const { form, readValues, showErrors, clearErrors } = buildForm(fields);
    const submit = el(
      'button',
      { type: 'submit', class: 'btn btn-primary' },
      el('span', { class: 'spinner-border spinner-border-sm me-2 d-none', 'aria-hidden': 'true' }),
      'Alterar senha'
    );
    form.append(el('div', { class: 'col-12' }, submit));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearErrors();
      const values = readValues();
      if (values.nova_senha !== values.confirmacao) {
        showErrors([{ campo: 'confirmacao', mensagem: 'As senhas não coincidem.' }]);
        return;
      }
      setBusy(submit, true);
      try {
        await api.post('/auth/senha', {
          senha_atual: values.senha_atual ?? '',
          nova_senha: values.nova_senha ?? '',
        });
        form.reset();
        toast('Senha alterada. As demais sessões foram encerradas.');
      } catch (error) {
        const unmatched = showErrors(error.details);
        if (unmatched.length || !error.details?.length) {
          toast(error.message, 'danger');
        }
      } finally {
        setBusy(submit, false);
      }
    });
    passwordSection = form;
  }

  setChildren(
    container,
    pageHeader('Minha conta', 'Dados de acesso e segurança.'),
    el(
      'section',
      { class: 'surface mb-3' },
      el('div', { class: 'surface-header' }, el('h2', { text: 'Perfil' })),
      el('div', { class: 'surface-body' }, info)
    ),
    el(
      'section',
      { class: 'surface' },
      el('div', { class: 'surface-header' }, el('h2', { text: 'Alterar senha' })),
      el('div', { class: 'surface-body' }, passwordSection)
    )
  );
}
