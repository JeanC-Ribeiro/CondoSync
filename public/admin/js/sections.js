import { api } from './api.js';
import { el, emptyState, icon, setChildren } from './dom.js';
import { buildForm, clearRefCache } from './forms.js';
import { formatDate, formatDateTime, label } from './format.js';
import { renderBarChart } from './charts.js';
import { tenantPath } from './state.js';
import { badge, confirmDialog, errorMessage, setBusy, toast, toastError } from './ui.js';

function simpleTable(columns, rows, emptyMessage) {
  if (!rows.length) {
    return emptyState(emptyMessage);
  }
  return el(
    'div',
    { class: 'table-responsive' },
    el(
      'table',
      { class: 'table table-sm data-table responsive-cards align-middle' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          columns.map((column) => el('th', { scope: 'col', text: column.label }))
        )
      ),
      el(
        'tbody',
        {},
        rows.map((row) =>
          el(
            'tr',
            {},
            columns.map((column) => {
              const value = column.render ? column.render(row) : row[column.key];
              return el(
                'td',
                { 'data-label': column.label },
                value === null || value === undefined || value === '' ? '—' : value
              );
            })
          )
        )
      )
    )
  );
}

export function linkManager({ path, columns, fields, emptyMessage, addLabel = 'Vincular', onChange }) {
  const wrapper = el('div');
  const listHolder = el('div');
  const errorBox = el('div', { class: 'alert alert-danger d-none py-2', role: 'alert' });

  async function load() {
    const response = await api.get(tenantPath(path));
    const rows = response.data;
    setChildren(
      listHolder,
      simpleTable(
        [
          ...columns,
          {
            label: 'Ações',
            render: (row) =>
              el(
                'button',
                {
                  type: 'button',
                  class: 'btn btn-sm btn-outline-danger',
                  'aria-label': 'Remover vínculo',
                  onclick: async () => {
                    const confirmed = await confirmDialog({
                      title: 'Remover vínculo',
                      message: 'Deseja remover este vínculo?',
                      confirmText: 'Remover',
                    });
                    if (!confirmed) return;
                    try {
                      await api.delete(tenantPath(`${path}/${row.id}`));
                      toast('Vínculo removido.');
                      clearRefCache();
                      onChange?.();
                      load();
                    } catch (error) {
                      toastError(error);
                    }
                  },
                },
                icon('x-lg')
              ),
          },
        ],
        rows,
        emptyMessage
      )
    );
  }

  const { form, readValues, showErrors } = buildForm(fields);
  form.classList.add('align-items-end');
  const submit = el(
    'button',
    { type: 'submit', class: 'btn btn-outline-primary w-100' },
    el('span', { class: 'spinner-border spinner-border-sm me-2 d-none', 'aria-hidden': 'true' }),
    icon('link-45deg', 'me-1'),
    addLabel
  );
  form.append(el('div', { class: 'col-md-3' }, submit));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('d-none');
    setBusy(submit, true);
    try {
      const values = Object.fromEntries(Object.entries(readValues()).filter(([, value]) => value !== null));
      await api.post(tenantPath(path), values);
      toast('Vínculo registrado.');
      clearRefCache();
      form.reset();
      onChange?.();
      await load();
    } catch (error) {
      const unmatched = showErrors(error.details);
      errorBox.textContent = unmatched.length ? `${error.message} ${unmatched.join(' ')}` : error.message;
      errorBox.classList.remove('d-none');
    } finally {
      setBusy(submit, false);
    }
  });

  wrapper.append(
    listHolder,
    el('div', { class: 'border rounded-3 p-3 mt-3 bg-body-tertiary' }, errorBox, form)
  );
  return load().then(() => wrapper);
}

export async function chamadoStatusSection(record, { reload, close }) {
  const transitions = {
    aberto: ['em_andamento', 'resolvido', 'cancelado'],
    em_andamento: ['aberto', 'resolvido', 'cancelado'],
    resolvido: ['aberto'],
    cancelado: [],
  };
  const allowed = transitions[record.status_codigo] ?? [];
  if (!allowed.length) {
    return el('p', {
      class: 'text-body-secondary mb-0',
      text: 'Chamados cancelados não podem mudar de status.',
    });
  }
  const observacao = el('input', {
    type: 'text',
    class: 'form-control',
    maxlength: 500,
    placeholder: 'Observação (opcional)',
    'aria-label': 'Observação da mudança de status',
  });
  const buttons = allowed.map((status) =>
    el(
      'button',
      {
        type: 'button',
        class: `btn btn-sm ${status === 'cancelado' ? 'btn-outline-danger' : status === 'resolvido' ? 'btn-success' : 'btn-outline-primary'}`,
        onclick: async (event) => {
          const button = event.currentTarget;
          button.disabled = true;
          try {
            await api.post(tenantPath(`/chamados/${record.id}/status`), {
              status,
              observacao: observacao.value.trim() || null,
            });
            toast(`Status alterado para ${label('status_chamado', status)}.`);
            reload();
            close();
          } catch (error) {
            toastError(error);
            button.disabled = false;
          }
        },
      },
      `Marcar como ${label('status_chamado', status).toLowerCase()}`
    )
  );
  return el(
    'div',
    { class: 'd-flex flex-column gap-2' },
    observacao,
    el('div', { class: 'd-flex flex-wrap gap-2' }, buttons)
  );
}

export async function chamadoHistoricoSection(record) {
  const response = await api.get(tenantPath(`/chamados/${record.id}/historico`));
  if (!response.data.length) {
    return emptyState('Sem histórico registrado.');
  }
  return el(
    'ul',
    { class: 'timeline' },
    response.data.map((item) =>
      el(
        'li',
        {},
        el(
          'div',
          { class: 'fw-semibold' },
          item.status_anterior_nome
            ? `${item.status_anterior_nome} → ${item.status_novo_nome}`
            : item.status_novo_nome
        ),
        el('div', {
          class: 'small text-body-secondary',
          text: `${formatDateTime(item.criado_em)}${item.admin_nome ? ` · ${item.admin_nome}` : ''}`,
        }),
        item.observacao ? el('div', { class: 'small', text: item.observacao }) : null
      )
    )
  );
}

export async function agendamentosDoChamado(record) {
  const response = await api.get(tenantPath('/agendamentos'), {
    chamado_id: record.id,
    pageSize: 50,
    sort: 'inicio',
    order: 'asc',
  });
  return simpleTable(
    [
      { label: 'Início', render: (row) => formatDateTime(row.inicio) },
      { label: 'Fim', render: (row) => formatDateTime(row.fim) },
      { label: 'Status', render: (row) => badge('status_agendamento', row.status) },
      { label: 'Observações', key: 'observacoes' },
    ],
    response.data,
    'Nenhum agendamento para este chamado.'
  );
}

function temporaryPasswordBox(senha, email) {
  const value = el('code', { class: 'fs-5 user-select-all', text: senha });
  const copy = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-sm btn-outline-secondary',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(senha);
          toast('Senha copiada.');
        } catch {
          toast('Selecione e copie a senha manualmente.', 'warning');
        }
      },
    },
    icon('clipboard', 'me-1'),
    'Copiar'
  );
  return el(
    'div',
    { class: 'alert alert-warning mb-3', role: 'status' },
    el('div', { class: 'fw-semibold mb-1', text: 'Senha temporária (exibida somente agora)' }),
    el('div', { class: 'd-flex flex-wrap align-items-center gap-2 mb-2' }, value, copy),
    el('div', {
      class: 'small',
      text: `Entregue-a pessoalmente a quem usa o e-mail ${email}. No primeiro acesso ao portal será exigida uma nova senha.`,
    })
  );
}

export async function portalAccessSection(record, { reload }) {
  const wrapper = el('div');
  const path = tenantPath(`/usuarios/${record.id}/portal`);

  function render(access, senha) {
    const perfis = access.perfis.length
      ? access.perfis.map((perfil) => (perfil === 'morador' ? 'Morador' : 'Colaborador')).join(' e ')
      : 'Sem vínculo ativo com unidade residencial ou empresa';
    const facts = el(
      'dl',
      { class: 'detail-grid mb-3' },
      el('div', {}, el('dt', { text: 'Situação' }), el('dd', {}, badge('portal_acesso', access.situacao))),
      el('div', {}, el('dt', { text: 'Perfis' }), el('dd', { text: perfis })),
      el('div', {}, el('dt', { text: 'E-mail de acesso' }), el('dd', { text: access.email ?? '—' })),
      el(
        'div',
        {},
        el('dt', { text: 'Último acesso' }),
        el('dd', { text: access.ultimo_login_em ? formatDateTime(access.ultimo_login_em) : '—' })
      )
    );
    const actions = el('div', { class: 'd-flex flex-wrap gap-2' });
    const canGrant = record.ativo !== false && access.email && access.perfis.length > 0;
    if (canGrant) {
      actions.append(
        el(
          'button',
          {
            type: 'button',
            class: 'btn btn-sm btn-outline-primary',
            onclick: (event) => grant(event.currentTarget, access.situacao),
          },
          icon(access.situacao === 'ativo' ? 'key' : 'person-check', 'me-1'),
          access.situacao === 'ativo'
            ? 'Gerar nova senha temporária'
            : access.situacao === 'desativado'
              ? 'Reativar acesso'
              : 'Habilitar acesso ao portal'
        )
      );
    }
    if (access.situacao === 'ativo') {
      actions.append(
        el(
          'button',
          { type: 'button', class: 'btn btn-sm btn-outline-danger', onclick: revoke },
          icon('person-x', 'me-1'),
          'Desativar acesso'
        )
      );
    }
    const hint = canGrant
      ? null
      : el('p', {
          class: 'small text-body-secondary mb-2',
          text: 'Para habilitar o acesso, a pessoa precisa estar ativa, ter e-mail cadastrado e possuir vínculo ativo com uma unidade residencial ou empresa.',
        });
    setChildren(wrapper, senha ? temporaryPasswordBox(senha, access.email) : null, facts, hint, actions);
  }

  async function grant(button, situacao) {
    if (
      situacao === 'ativo' &&
      !(await confirmDialog({
        title: 'Gerar nova senha',
        message: 'A senha atual deixará de funcionar e as sessões abertas no portal serão encerradas.',
        confirmText: 'Gerar senha',
      }))
    )
      return;
    setBusy(button, true);
    try {
      const response = await api.post(path);
      const { senha_temporaria: senha, ...access } = response.data;
      render(access, senha);
      reload();
    } catch (error) {
      toastError(error);
      setBusy(button, false);
    }
  }

  async function revoke() {
    if (
      !(await confirmDialog({
        title: 'Desativar acesso ao portal',
        message: `${record.nome} não poderá mais entrar no portal. Votos já registrados são mantidos.`,
        confirmText: 'Desativar',
      }))
    )
      return;
    try {
      const response = await api.delete(path);
      render(response.data);
      toast('Acesso ao portal desativado.');
      reload();
    } catch (error) {
      toastError(error);
    }
  }

  render((await api.get(path)).data);
  return wrapper;
}

export async function historicoPessoa(record) {
  const response = await api.get(tenantPath(`/usuarios/${record.id}/historico`));
  const data = response.data;
  const blocks = [];
  if (data.unidades.length) {
    blocks.push(
      el('h4', { class: 'h6 mt-2', text: 'Unidades' }),
      simpleTable(
        [
          { label: 'Unidade', key: 'identificador' },
          { label: 'Zona', key: 'zona_nome' },
          { label: 'Vínculo', render: (row) => label('vinculo', row.vinculo) },
        ],
        data.unidades,
        ''
      )
    );
  }
  if (data.empresas.length) {
    blocks.push(
      el('h4', { class: 'h6 mt-2', text: 'Empresas' }),
      simpleTable(
        [
          { label: 'Empresa', key: 'nome' },
          { label: 'Cargo', key: 'cargo' },
        ],
        data.empresas,
        ''
      )
    );
  }
  if (data.equipes.length) {
    blocks.push(
      el('h4', { class: 'h6 mt-2', text: 'Equipes' }),
      simpleTable(
        [
          { label: 'Equipe', key: 'nome' },
          { label: 'Setor', key: 'setor_nome' },
          { label: 'Função', key: 'funcao' },
        ],
        data.equipes,
        ''
      )
    );
  }
  blocks.push(
    el('h4', { class: 'h6 mt-3', text: 'Chamados' }),
    simpleTable(
      [
        { label: 'Aberto em', render: (row) => formatDateTime(row.aberto_em) },
        { label: 'Título', key: 'titulo' },
        { label: 'Serviço', key: 'servico_nome' },
        { label: 'Status', render: (row) => badge('status_chamado', row.status_codigo) },
      ],
      data.chamados,
      'Nenhum chamado registrado.'
    ),
    el('h4', { class: 'h6 mt-3', text: 'Visitas recebidas' }),
    simpleTable(
      [
        { label: 'Entrada', render: (row) => formatDateTime(row.entrada_em) },
        { label: 'Visitante', key: 'visitante_nome' },
        { label: 'Unidade', key: 'unidade_identificador' },
        { label: 'Tipo', render: (row) => label('tipo_visita', row.tipo) },
      ],
      data.visitas,
      'Nenhuma visita registrada.'
    )
  );
  if (data.alertas.length) {
    blocks.push(
      el('h4', { class: 'h6 mt-3', text: 'Alertas relacionados' }),
      simpleTable(
        [
          { label: 'Ocorrido', render: (row) => formatDateTime(row.ocorrido_em) },
          { label: 'Tipo', render: (row) => label('tipo_alerta', row.tipo) },
          { label: 'Prioridade', render: (row) => badge('prioridade', row.prioridade) },
          { label: 'Descrição', key: 'descricao' },
        ],
        data.alertas,
        ''
      )
    );
  }
  return el('div', {}, blocks);
}

export async function zonaResumoSection(record) {
  const response = await api.get(tenantPath(`/zonas/${record.id}/resumo`));
  const data = response.data;
  return el(
    'div',
    { class: 'row g-3' },
    el(
      'div',
      { class: 'col-md-6' },
      el('h4', { class: 'h6', text: 'Funcionários do setor' }),
      simpleTable(
        [
          { label: 'Nome', key: 'nome' },
          { label: 'Cargo', key: 'cargo' },
        ],
        data.funcionarios,
        'Nenhum funcionário.'
      )
    ),
    el(
      'div',
      { class: 'col-md-6' },
      el('h4', { class: 'h6', text: 'Equipes' }),
      simpleTable([{ label: 'Equipe', key: 'nome' }], data.equipes, 'Nenhuma equipe.')
    ),
    el(
      'div',
      { class: 'col-md-6' },
      el('h4', { class: 'h6', text: 'Eventos' }),
      simpleTable(
        [
          { label: 'Evento', key: 'titulo' },
          { label: 'Início', render: (row) => formatDateTime(row.inicio) },
        ],
        data.eventos,
        'Nenhum evento.'
      )
    ),
    el(
      'div',
      { class: 'col-md-6' },
      el('h4', { class: 'h6', text: 'Enquetes' }),
      simpleTable(
        [
          { label: 'Pergunta', key: 'pergunta' },
          { label: 'Período', render: (row) => formatPeriodo(row.inicio, row.fim) },
          { label: 'Status', render: (row) => badge('status_enquete', row.status) },
        ],
        data.enquetes,
        'Nenhuma enquete.'
      )
    ),
    el(
      'div',
      { class: 'col-12' },
      el('h4', { class: 'h6', text: 'Alertas por prioridade' }),
      simpleTable(
        [
          { label: 'Prioridade', render: (row) => badge('prioridade', row.prioridade) },
          { label: 'Total', key: 'total' },
        ],
        data.alertas_por_prioridade,
        'Nenhum alerta.'
      )
    )
  );
}

export async function atendimentosPrestador(record) {
  const response = await api.get(tenantPath(`/prestadores/${record.id}/atendimentos`));
  return simpleTable(
    [
      { label: 'Aberto em', render: (row) => formatDateTime(row.aberto_em) },
      { label: 'Chamado', key: 'titulo' },
      { label: 'Serviço', key: 'servico_nome' },
      { label: 'Status', render: (row) => badge('status_chamado', row.status_codigo) },
    ],
    response.data,
    'Nenhum atendimento registrado.'
  );
}

export async function enqueteResultadoSection(record) {
  const canvasHolder = el('div', { class: 'chart-box chart-sm' });
  const total = record.total_votos;
  const wrapper = el(
    'div',
    {},
    el('p', { class: 'mb-2' }, `Total de votos: `, el('strong', { text: String(total) })),
    canvasHolder
  );
  requestAnimationFrame(() =>
    renderBarChart(canvasHolder, {
      labels: record.opcoes.map((option) => option.texto),
      values: record.opcoes.map((option) => option.votos),
      label: 'Votos',
      horizontal: true,
    })
  );
  return wrapper;
}

export async function enqueteVotosSection(record, { reload }) {
  const wrapper = el('div');
  const listHolder = el('div');
  const canVote = record.situacao === 'aberta';

  async function load() {
    const response = await api.get(tenantPath(`/enquetes/${record.id}/votos`), { pageSize: 100 });
    setChildren(
      listHolder,
      simpleTable(
        [
          { label: 'Registrado em', render: (row) => formatDateTime(row.criado_em) },
          { label: 'Participante', key: 'usuario_nome' },
          {
            label: 'Origem',
            render: (row) =>
              el('span', {
                class: `badge badge-soft ${row.origem === 'portal' ? 'text-bg-success' : 'text-bg-secondary'}`,
                text: row.origem === 'portal' ? 'Portal' : 'Administração',
              }),
          },
          {
            label: 'Opção',
            render: (row) =>
              row.origem === 'portal'
                ? el('span', { class: 'text-body-secondary fst-italic', text: 'Voto secreto' })
                : row.opcao_texto,
          },
          {
            label: 'Ações',
            render: (row) =>
              row.origem === 'portal'
                ? el('span', { class: 'small text-body-secondary', text: 'Definitivo' })
                : el(
                    'button',
                    {
                      type: 'button',
                      class: 'btn btn-sm btn-outline-danger',
                      'aria-label': 'Anular voto',
                      onclick: async () => {
                        if (
                          !(await confirmDialog({
                            title: 'Anular voto',
                            message: `Anular o voto de ${row.usuario_nome}?`,
                            confirmText: 'Anular',
                          }))
                        )
                          return;
                        try {
                          await api.delete(tenantPath(`/enquetes/${record.id}/votos/${row.id}`));
                          toast('Voto anulado.');
                          reload();
                          load();
                        } catch (error) {
                          toastError(error);
                        }
                      },
                    },
                    icon('x-lg')
                  ),
          },
        ],
        response.data,
        'Nenhum voto registrado.'
      )
    );
  }

  wrapper.append(
    el(
      'div',
      { class: 'alert alert-info small py-2' },
      icon('info-circle', 'me-1'),
      'Moradores e colaboradores com acesso ao portal votam pela própria conta: esses votos são secretos e definitivos. A administração pode registrar votos presenciais (por exemplo, em assembleia) de quem ainda não participou; cada pessoa vota uma única vez.'
    )
  );
  if (canVote) {
    const { form, readValues, showErrors } = buildForm([
      {
        name: 'usuario_id',
        label: 'Participante',
        type: 'ref',
        required: true,
        col: 'col-md-5',
        ref: {
          endpoint: '/usuarios',
          params: { sort: 'nome' },
          filter: (row) => [1, 3, 4].includes(row.tipo_usuario_id) && row.ativo !== false,
          label: (row) => `${row.nome} (${row.tipo_nome})`,
        },
      },
      {
        name: 'opcao_id',
        label: 'Opção',
        type: 'select',
        required: true,
        col: 'col-md-4',
        options: record.opcoes.map((option) => ({ value: option.id, text: option.texto })),
      },
    ]);
    const submit = el(
      'button',
      { type: 'submit', class: 'btn btn-outline-primary w-100' },
      el('span', { class: 'spinner-border spinner-border-sm me-2 d-none', 'aria-hidden': 'true' }),
      'Registrar voto'
    );
    form.append(el('div', { class: 'col-md-3 d-flex align-items-end' }, submit));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      setBusy(submit, true);
      try {
        const values = readValues();
        await api.post(tenantPath(`/enquetes/${record.id}/votos`), {
          usuario_id: values.usuario_id,
          opcao_id: Number(values.opcao_id),
        });
        toast('Voto registrado.');
        reload();
        await load();
      } catch (error) {
        showErrors(error.details);
        toast(errorMessage(error), 'danger');
      } finally {
        setBusy(submit, false);
      }
    });
    wrapper.append(el('div', { class: 'border rounded-3 p-3 mb-3 bg-body-tertiary' }, form));
  } else {
    wrapper.append(
      el('p', {
        class: 'small text-body-secondary',
        text: 'A votação está disponível somente enquanto a enquete estiver aberta e publicada.',
      })
    );
  }
  wrapper.append(listHolder);
  await load();
  return wrapper;
}

export function formatPeriodo(inicio, fim) {
  return fim ? `${formatDateTime(inicio)} – ${formatDateTime(fim)}` : formatDateTime(inicio);
}

export { simpleTable, formatDate };
