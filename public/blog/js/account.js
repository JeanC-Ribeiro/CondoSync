import { el, icon, setChildren } from '/admin/js/dom.js';
import { formatDateTime, formatTime, label } from '/admin/js/format.js';
import { PortalApiError, PortalSessionReplacedError, startPortalDemo } from './session.js';

const PERFIL_LABEL = { morador: 'Morador', colaborador: 'Colaborador' };
const SESSION_NOTICE_ID = 'portal-session-notice';
const PUBLICO_LABEL = {
  todos: 'Moradores e colaboradores',
  moradores: 'Moradores',
  colaboradores: 'Colaboradores das empresas',
};

function perfisText(perfis) {
  return perfis.map((perfil) => PERFIL_LABEL[perfil]).join(' e ');
}

function alertBox(tone, iconName, ...children) {
  return el(
    'div',
    { class: `portal-alert portal-alert-${tone}`, role: tone === 'danger' ? 'alert' : 'status' },
    icon(iconName, 'portal-alert-icon'),
    el('div', {}, ...children)
  );
}

function setBusy(button, busy, busyText) {
  if (busy) {
    button.dataset.label = button.textContent;
    button.disabled = true;
    setChildren(
      button,
      el('span', { class: 'spinner-border spinner-border-sm me-2', 'aria-hidden': 'true' }),
      busyText
    );
  } else {
    button.disabled = false;
    button.textContent = button.dataset.label ?? button.textContent;
  }
}

function field({ id, labelText, type = 'text', autocomplete, help, required = true }) {
  const input = el('input', {
    id,
    name: id,
    type,
    class: 'form-control form-control-lg',
    autocomplete,
    required,
    'aria-describedby': help ? `${id}-ajuda` : null,
  });
  const feedback = el('div', { class: 'invalid-feedback', id: `${id}-erro` });
  return {
    input,
    feedback,
    node: el(
      'div',
      { class: 'mb-3' },
      el('label', { class: 'form-label fw-semibold', for: id, text: labelText }),
      input,
      help ? el('div', { class: 'form-text', id: `${id}-ajuda`, text: help }) : null,
      feedback
    ),
    setError(message) {
      input.classList.toggle('is-invalid', Boolean(message));
      feedback.textContent = message ?? '';
    },
  };
}

export function isDemoPortal(slug) {
  return /-demo-[0-9a-f]{8}$/.test(slug);
}

export function demoOffer(ctx, { compact = false } = {}) {
  const { portalInfo, demo, slug } = ctx;
  if (!demo?.habilitado || !portalInfo.vitrine) return null;
  const perfis =
    portalInfo.tipo === 'misto'
      ? ['morador', 'colaborador']
      : [portalInfo.tipo === 'empresarial' ? 'colaborador' : 'morador'];
  const status = el('div', { class: 'small mt-2', role: 'status' });
  const buttons = perfis.map((perfil) =>
    el(
      'button',
      {
        type: 'button',
        class: `btn ${compact ? 'btn-outline-primary' : 'btn-light'} portal-demo-button`,
        onclick: async (event) => {
          const button = event.currentTarget;
          setBusy(button, true, 'Preparando…');
          status.textContent = '';
          try {
            const result = await startPortalDemo(slug, perfil);
            window.location.assign(result.redirecionar_para);
          } catch (error) {
            setBusy(button, false);
            status.textContent = error.message;
          }
        },
      },
      icon(perfil === 'morador' ? 'house-heart' : 'briefcase', 'me-2'),
      `Experimentar como ${perfil}`
    )
  );
  return el(
    'div',
    { class: compact ? 'portal-demo-offer compact' : 'portal-demo-offer' },
    el(
      'div',
      { class: 'portal-demo-text' },
      el('strong', { text: 'Conheça a área exclusiva' }),
      el('span', {
        text: `Entre com uma pessoa fictícia em uma cópia isolada deste condomínio, vote em enquetes e veja seu histórico. Nada do que você fizer altera os dados públicos.`,
      })
    ),
    el('div', { class: 'd-flex flex-wrap gap-2' }, buttons),
    status
  );
}

export function clearSessionNotice() {
  document.getElementById(SESSION_NOTICE_ID)?.remove();
}

function showSessionNotice(ctx, tone, iconName, text) {
  clearSessionNotice();
  const notice = el(
    'div',
    { id: SESSION_NOTICE_ID, class: 'container pt-4' },
    alertBox(tone, iconName, text)
  );
  ctx.main.before(notice);
  notice.scrollIntoView({ block: 'center' });
}

function setLogoutDisabled(disabled) {
  document.querySelectorAll('[data-portal-logout]').forEach((button) => {
    button.disabled = disabled;
  });
}

async function endSession(ctx, button) {
  const { demo, email } = ctx.session.current.conta;
  clearSessionNotice();
  setLogoutDisabled(true);
  try {
    await ctx.session.logout();
  } catch (error) {
    setLogoutDisabled(false);
    if (error instanceof PortalSessionReplacedError) {
      const active = ctx.session.current?.conta;
      const sameAccount = active?.email === email;
      if (!sameAccount) await ctx.navigate('/minha-conta');
      showSessionNotice(
        ctx,
        'info',
        'info-circle',
        sameAccount
          ? 'Você entrou novamente com esta conta em outra aba, e essa sessão continua conectada. Para encerrá-la, use o botão Sair novamente.'
          : `Outra conta entrou neste portal em outra aba e continua conectada: ${active?.nome}. Para encerrá-la, use o botão Sair novamente.`
      );
      return;
    }
    showSessionNotice(
      ctx,
      'danger',
      'exclamation-octagon',
      'Não foi possível confirmar o encerramento da sessão. Sua conta pode continuar conectada neste navegador. Verifique a conexão e tente sair novamente.'
    );
    button.focus({ preventScroll: true });
    return;
  }
  if (demo) {
    window.location.replace('/blog');
    return;
  }
  await ctx.navigate('/entrar?saiu=1');
}

export function renderUserArea(ctx) {
  const holder = document.getElementById('portal-user');
  const session = ctx.session.current;
  if (!session) {
    setChildren(
      holder,
      ctx.link(
        '/entrar',
        { class: 'btn btn-sm portal-login-button' },
        icon('box-arrow-in-right', 'me-1'),
        'Entrar'
      )
    );
    return;
  }
  setChildren(
    holder,
    ctx.link(
      '/minha-conta',
      { class: 'portal-user-chip', title: 'Minha conta' },
      el('span', {
        class: 'portal-avatar',
        'aria-hidden': 'true',
        text: session.conta.primeiro_nome.charAt(0),
      }),
      el('span', { class: 'portal-user-name', text: session.conta.primeiro_nome })
    ),
    el(
      'button',
      {
        type: 'button',
        class: 'btn btn-sm portal-logout-button',
        title: 'Sair',
        'aria-label': 'Sair',
        'data-portal-logout': '',
        onclick: (event) => endSession(ctx, event.currentTarget),
      },
      icon('box-arrow-right')
    )
  );
}

export function renderDemoBanner(ctx) {
  const banner = document.getElementById('portal-demo-banner');
  const session = ctx.session.current;
  const preview = document.getElementById('preview-banner');
  if (!session?.conta.demo) {
    banner.classList.add('d-none');
    preview.classList.toggle('d-none', !ctx.portalInfo?.preview);
    return;
  }
  banner.classList.remove('d-none');
  preview.classList.add('d-none');
  setChildren(
    banner,
    el(
      'div',
      { class: 'container d-flex flex-wrap align-items-center justify-content-between gap-2' },
      el(
        'span',
        {},
        icon('stars', 'me-2'),
        `Demonstração isolada · ${perfisText(session.conta.perfis)} fictício(a) · expira às ${formatTime(session.conta.demo_expira_em)}`
      ),
      el('button', {
        type: 'button',
        class: 'btn btn-sm btn-light',
        text: 'Encerrar demonstração',
        'data-portal-logout': '',
        onclick: (event) => endSession(ctx, event.currentTarget),
      })
    )
  );
}

export async function renderLogin(ctx) {
  const params = new URLSearchParams(window.location.search);
  const voltar = params.get('voltar');
  const destino = voltar && /^\/[a-z0-9/-]*$/.test(voltar) ? voltar : '/minha-conta';
  if (ctx.session.current) {
    ctx.navigate(destino, { replace: true });
    return;
  }
  const email = field({ id: 'portal-email', labelText: 'E-mail', type: 'email', autocomplete: 'username' });
  const senha = field({
    id: 'portal-senha',
    labelText: 'Senha',
    type: 'password',
    autocomplete: 'current-password',
  });
  const message = el('div');
  const submit = el('button', { type: 'submit', class: 'btn btn-primary btn-lg w-100', text: 'Entrar' });
  const form = el(
    'form',
    { class: 'portal-login-form', novalidate: true },
    email.node,
    senha.node,
    message,
    submit
  );
  if (params.get('saiu')) {
    message.append(alertBox('info', 'check-circle', 'Você saiu da sua conta com segurança.'));
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    email.setError(email.input.value.trim() ? null : 'Informe seu e-mail.');
    senha.setError(senha.input.value ? null : 'Informe sua senha.');
    if (!email.input.value.trim() || !senha.input.value) return;
    setChildren(message);
    setBusy(submit, true, 'Entrando…');
    try {
      const session = await ctx.session.login(email.input.value.trim(), senha.input.value);
      ctx.navigate(session.conta.troca_senha_obrigatoria ? '/minha-conta' : destino, { replace: true });
    } catch (error) {
      setBusy(submit, false);
      senha.input.value = '';
      const text =
        error instanceof PortalApiError && error.status === 429
          ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
          : error.message;
      setChildren(message, alertBox('danger', 'exclamation-octagon', text));
      senha.input.focus();
    }
  });
  const demoPortal = isDemoPortal(ctx.slug);
  setChildren(
    ctx.main,
    el(
      'section',
      { class: 'portal-section portal-auth' },
      el(
        'div',
        { class: 'container' },
        el(
          'div',
          { class: 'portal-auth-grid' },
          el(
            'div',
            { class: 'portal-auth-intro' },
            el('span', { class: 'category-tag', text: 'Área exclusiva' }),
            el('h1', { text: `Entrar no portal do ${ctx.portalInfo.nome}` }),
            el('p', {
              class: 'article-lead',
              text: 'Moradores e colaboradores das empresas acompanham suas participações e votam nas enquetes do condomínio.',
            }),
            el(
              'ul',
              { class: 'portal-auth-benefits' },
              el('li', {}, icon('check2-circle'), 'Voto individual, secreto e definitivo'),
              el('li', {}, icon('check2-circle'), 'Histórico das enquetes em que você participou'),
              el('li', {}, icon('check2-circle'), 'Notícias e agenda continuam abertas a todos')
            )
          ),
          el(
            'div',
            { class: 'portal-auth-card' },
            demoPortal
              ? alertBox(
                  'info',
                  'stars',
                  'Cópia demonstrativa: entre com uma conta habilitada no painel da demonstração ou use o botão “Experimentar” no portal original.'
                )
              : null,
            form,
            el('p', {
              class: 'small text-body-secondary mt-3 mb-0',
              text: 'Não há cadastro público. O acesso é liberado pela administração do condomínio, que entrega uma senha temporária a ser trocada no primeiro acesso.',
            }),
            demoPortal ? null : demoOffer(ctx, { compact: true })
          )
        )
      )
    )
  );
  email.input.focus();
}

function passwordForm(ctx, { forced }) {
  const atual = field({
    id: 'senha-atual',
    labelText: forced ? 'Senha temporária' : 'Senha atual',
    type: 'password',
    autocomplete: 'current-password',
  });
  const nova = field({
    id: 'nova-senha',
    labelText: 'Nova senha',
    type: 'password',
    autocomplete: 'new-password',
    help: 'Mínimo de 10 caracteres, com letras maiúsculas, minúsculas e números.',
  });
  const confirmacao = field({
    id: 'confirmar-senha',
    labelText: 'Confirme a nova senha',
    type: 'password',
    autocomplete: 'new-password',
  });
  const message = el('div');
  const submit = el('button', { type: 'submit', class: 'btn btn-primary', text: 'Salvar nova senha' });
  const form = el('form', { novalidate: true }, atual.node, nova.node, confirmacao.node, message, submit);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    [atual, nova, confirmacao].forEach((item) => item.setError(null));
    setChildren(message);
    if (nova.input.value !== confirmacao.input.value) {
      confirmacao.setError('As senhas não conferem.');
      return;
    }
    setBusy(submit, true, 'Salvando…');
    try {
      await ctx.session.changePassword(atual.input.value, nova.input.value);
      form.reset();
      setBusy(submit, false);
      if (forced) {
        ctx.navigate('/minha-conta', { replace: true });
        return;
      }
      setChildren(
        message,
        alertBox('success', 'check-circle', 'Senha alterada. Outras sessões foram encerradas.')
      );
    } catch (error) {
      setBusy(submit, false);
      const fields = { senha_atual: atual, nova_senha: nova };
      let mapped = false;
      for (const detail of error.details ?? []) {
        if (fields[detail.campo]) {
          fields[detail.campo].setError(detail.campo === 'nova_senha' ? error.message : detail.mensagem);
          mapped = true;
        }
      }
      if (!mapped) setChildren(message, alertBox('danger', 'exclamation-octagon', error.message));
    }
  });
  return form;
}

function historyList(ctx, items) {
  if (!items.length) {
    return el(
      'div',
      { class: 'portal-empty' },
      icon('ui-checks', 'fs-2 d-block mb-2'),
      'Você ainda não participou de nenhuma enquete.',
      el(
        'div',
        { class: 'mt-3' },
        ctx.link('/enquetes', { class: 'btn btn-outline-primary btn-sm' }, 'Ver enquetes')
      )
    );
  }
  return el(
    'ul',
    { class: 'portal-history' },
    items.map((item) =>
      el(
        'li',
        {},
        el('span', { class: 'portal-history-icon', 'aria-hidden': 'true' }, icon('check2')),
        el(
          'div',
          { class: 'min-w-0' },
          item.visivel_no_portal
            ? ctx.link(`/enquetes/${item.enquete_id}`, { class: 'fw-semibold', text: item.pergunta })
            : el('span', { class: 'fw-semibold', text: item.pergunta }),
          el(
            'div',
            { class: 'news-meta' },
            `${item.origem === 'portal' ? 'Votou pelo portal' : 'Voto registrado pela administração'} em ${formatDateTime(item.votado_em)}`
          )
        ),
        el('span', {
          class: `portal-status status-${item.situacao}`,
          text: label('situacao_enquete', item.situacao),
        })
      )
    )
  );
}

export async function renderAccount(ctx) {
  const session = ctx.session.current;
  if (!session) {
    ctx.navigate('/entrar?voltar=/minha-conta', { replace: true });
    return;
  }
  const { conta } = session;
  if (conta.troca_senha_obrigatoria) {
    setChildren(
      ctx.main,
      el(
        'section',
        { class: 'portal-section portal-auth' },
        el(
          'div',
          { class: 'container' },
          el(
            'div',
            { class: 'portal-auth-card mx-auto' },
            el('span', { class: 'category-tag', text: 'Primeiro acesso' }),
            el('h1', { class: 'h2 mt-2', text: `Olá, ${conta.primeiro_nome}! Defina sua senha` }),
            el('p', {
              class: 'text-body-secondary',
              text: 'Por segurança, a senha temporária entregue pela administração precisa ser trocada antes de participar das enquetes.',
            }),
            passwordForm(ctx, { forced: true })
          )
        )
      )
    );
    return;
  }
  const historyHolder = el('div', {}, el('div', { class: 'spinner-border spinner-border-sm' }));
  setChildren(
    ctx.main,
    el(
      'section',
      { class: 'portal-section' },
      el(
        'div',
        { class: 'container' },
        el(
          'div',
          { class: 'portal-account-header' },
          el('span', {
            class: 'portal-avatar lg',
            'aria-hidden': 'true',
            text: conta.primeiro_nome.charAt(0),
          }),
          el(
            'div',
            {},
            el('h1', { class: 'h2 mb-1', text: 'Minha conta' }),
            el('p', {
              class: 'mb-0 text-body-secondary',
              text: `${conta.nome} · ${perfisText(conta.perfis)} · ${session.condominio.nome}`,
            })
          )
        ),
        el(
          'div',
          { class: 'row g-4' },
          el(
            'div',
            { class: 'col-lg-7' },
            el(
              'div',
              { class: 'portal-panel' },
              el('h2', { class: 'h5', text: 'Minhas participações' }),
              el('p', {
                class: 'small text-body-secondary',
                text: 'Por sigilo, o portal mostra apenas em quais enquetes você participou, nunca a opção escolhida.',
              }),
              historyHolder
            )
          ),
          el(
            'div',
            { class: 'col-lg-5' },
            el(
              'div',
              { class: 'portal-panel mb-4' },
              el('h2', { class: 'h5', text: 'Dados de acesso' }),
              el(
                'dl',
                { class: 'portal-facts' },
                el('dt', { text: 'E-mail' }),
                el('dd', { text: conta.email }),
                el('dt', { text: 'Perfil' }),
                el('dd', { text: perfisText(conta.perfis) }),
                el('dt', { text: 'Sessão válida até' }),
                el('dd', { text: formatDateTime(session.sessao_expira_em) })
              ),
              el('p', {
                class: 'small text-body-secondary mb-0',
                text: 'Para corrigir nome, e-mail ou vínculos, procure a administração do condomínio.',
              })
            ),
            el(
              'div',
              { class: 'portal-panel' },
              el('h2', { class: 'h5', text: 'Alterar senha' }),
              conta.demo
                ? el('p', {
                    class: 'small text-body-secondary mb-0',
                    text: 'Indisponível na demonstração: a conta fictícia não possui senha própria.',
                  })
                : passwordForm(ctx, { forced: false })
            )
          )
        )
      )
    )
  );
  try {
    setChildren(historyHolder, historyList(ctx, await ctx.session.history()));
  } catch (error) {
    setChildren(historyHolder, alertBox('danger', 'exclamation-octagon', error.message));
  }
}

function confirmVote(optionText) {
  return new Promise((resolve) => {
    const dialog = el(
      'dialog',
      { class: 'portal-dialog', 'aria-labelledby': 'confirmar-voto-titulo' },
      el('h2', { class: 'h5', id: 'confirmar-voto-titulo', text: 'Confirmar voto' }),
      el('p', {}, 'Você escolheu: ', el('strong', { text: optionText })),
      el('p', {
        class: 'small text-body-secondary',
        text: 'Depois de confirmado, o voto é definitivo e não pode ser alterado. Sua escolha é secreta.',
      }),
      el(
        'div',
        { class: 'd-flex justify-content-end gap-2' },
        el('button', {
          type: 'button',
          class: 'btn btn-outline-secondary',
          value: 'cancelar',
          text: 'Voltar',
        }),
        el('button', { type: 'button', class: 'btn btn-primary', value: 'confirmar', text: 'Confirmar voto' })
      )
    );
    dialog.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (button) dialog.close(button.value);
    });
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'confirmar');
      dialog.remove();
    });
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('.btn-primary').focus();
  });
}

function votedBox(participation, justVoted) {
  return alertBox(
    'success',
    'patch-check',
    el('strong', {
      class: 'd-block',
      text: justVoted ? 'Voto registrado com sucesso!' : 'Você já participou desta enquete',
    }),
    participation.votado_em
      ? `Participação registrada em ${formatDateTime(participation.votado_em)}. O voto é secreto e definitivo.`
      : 'O voto é secreto e definitivo.'
  );
}

export async function votePanel(ctx, poll, { onVoted, justVoted = false }) {
  const session = ctx.session.current;
  const voltar = `/enquetes/${poll.id}`;
  const header = el(
    'div',
    { class: 'd-flex flex-wrap justify-content-between align-items-start gap-2 mb-3' },
    el('h2', { class: 'h5 mb-0', text: 'Sua participação' }),
    el('span', {
      class: 'portal-audience',
      text: `Público: ${PUBLICO_LABEL[poll.publico_elegivel] ?? 'Todos'}`,
    })
  );
  if (!session) {
    return el(
      'div',
      { class: 'portal-panel portal-vote' },
      header,
      poll.situacao === 'aberta'
        ? el(
            'div',
            {},
            el('p', { text: 'A votação é exclusiva para moradores e colaboradores com acesso ao portal.' }),
            ctx.link(
              `/entrar?voltar=${voltar}`,
              { class: 'btn btn-primary' },
              icon('box-arrow-in-right', 'me-2'),
              'Entrar para votar'
            )
          )
        : el('p', {
            class: 'mb-0',
            text: poll.situacao === 'agendada' ? 'A votação ainda não começou.' : 'A votação foi encerrada.',
          })
    );
  }
  const participation = await ctx.session.participation(poll.id);
  const panel = el('div', { class: 'portal-panel portal-vote' }, header);
  if (participation.votou) {
    panel.append(votedBox(participation, justVoted));
    return panel;
  }
  if (!participation.elegivel) {
    panel.append(alertBox('info', 'info-circle', participation.motivo));
    return panel;
  }
  if (participation.situacao !== 'aberta') {
    panel.append(
      alertBox(
        'info',
        'clock',
        participation.situacao === 'agendada'
          ? `A votação começa em ${formatDateTime(poll.inicio)}.`
          : 'A votação foi encerrada. Você não participou desta enquete.'
      )
    );
    return panel;
  }
  if (participation.troca_senha_obrigatoria) {
    panel.append(
      alertBox(
        'warning',
        'key',
        'Defina sua nova senha em ',
        ctx.link('/minha-conta', { text: 'Minha conta' }),
        ' para votar.'
      )
    );
    return panel;
  }
  const options = poll.opcoes.map((option, index) => {
    const id = `opcao-${option.id}`;
    return el(
      'label',
      { class: 'portal-option', for: id },
      el('input', {
        type: 'radio',
        name: 'opcao',
        id,
        value: option.id,
        class: 'form-check-input',
        required: index === 0,
      }),
      el('span', { text: option.texto })
    );
  });
  const message = el('div');
  const submit = el('button', { type: 'submit', class: 'btn btn-primary btn-lg', text: 'Votar' });
  const form = el(
    'form',
    { novalidate: true },
    el(
      'fieldset',
      {},
      el('legend', { class: 'visually-hidden', text: poll.pergunta }),
      el('div', { class: 'portal-options' }, options)
    ),
    message,
    el(
      'div',
      { class: 'd-flex flex-wrap align-items-center gap-3 mt-3' },
      submit,
      el('span', { class: 'small text-body-secondary', text: 'Você poderá revisar antes de confirmar.' })
    )
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const chosen = form.querySelector('input[name="opcao"]:checked');
    if (!chosen) {
      setChildren(message, alertBox('warning', 'hand-index', 'Escolha uma opção para continuar.'));
      return;
    }
    const option = poll.opcoes.find((item) => String(item.id) === chosen.value);
    if (!(await confirmVote(option.texto))) return;
    setChildren(message);
    setBusy(submit, true, 'Registrando…');
    try {
      await ctx.session.vote(poll.id, option.id);
      await onVoted();
    } catch (error) {
      setBusy(submit, false);
      if (error instanceof PortalApiError && error.status === 409) {
        await onVoted();
        return;
      }
      setChildren(message, alertBox('danger', 'exclamation-octagon', error.message));
    }
  });
  panel.append(form);
  return panel;
}
