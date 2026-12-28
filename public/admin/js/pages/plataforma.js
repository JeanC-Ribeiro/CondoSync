import { api } from '../api.js';
import { el, emptyState, icon, spinner, setChildren } from '../dom.js';
import { buildForm, changedValues } from '../forms.js';
import { formatDateTime, formatNumber, label, options } from '../format.js';
import { isPlatformAdmin, state } from '../state.js';
import {
  activeBadge,
  confirmDialog,
  errorMessage,
  openModal,
  pageHeader,
  setBusy,
  toast,
  toastError,
} from '../ui.js';

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'
  .split(' ')
  .map((uf) => ({ value: uf, text: uf }));

export function condominioFields({ platform, creating, condominioId }) {
  const uploader = (file, finalidade) => {
    const form = new FormData();
    form.append('finalidade', finalidade);
    form.append('arquivo', file);
    return api.upload(`/condominios/${condominioId}/arquivos`, form).then((response) => response.data);
  };
  const fields = [
    { name: 'nome', label: 'Nome', required: true, maxlength: 120, col: 'col-md-8' },
    platform
      ? {
          name: 'tipo',
          label: 'Tipo',
          type: 'select',
          required: true,
          options: 'tipo_condominio',
          col: 'col-md-4',
        }
      : null,
    platform
      ? {
          name: 'slug',
          label: 'Endereço do portal (slug)',
          maxlength: 80,
          help: creating
            ? 'Gerado a partir do nome quando vazio.'
            : 'Alterar o slug muda o endereço público do portal.',
        }
      : null,
    { name: 'documento', label: 'CNPJ', maxlength: 18, placeholder: '00.000.000/0000-00' },
    { name: 'telefone', label: 'Telefone da administração', type: 'tel', maxlength: 20 },
    { name: 'email', label: 'E-mail da administração', type: 'email', maxlength: 160 },
    { name: 'cep', label: 'CEP', maxlength: 9, col: 'col-md-3' },
    { name: 'endereco', label: 'Endereço', maxlength: 160, col: 'col-md-9' },
    { name: 'cidade', label: 'Cidade', maxlength: 80, col: 'col-md-8' },
    { name: 'uf', label: 'UF', type: 'select', options: UFS, col: 'col-md-4' },
    { name: 'descricao', label: 'Descrição', type: 'textarea', maxlength: 5000, rows: 3, col: 'col-12' },
    { name: 'portal_publicado', label: 'Portal público publicado', type: 'boolean', col: 'col-md-4' },
    {
      name: 'portal_mostrar_eventos',
      label: 'Exibir eventos no portal',
      type: 'boolean',
      col: 'col-md-4',
      default: true,
    },
    {
      name: 'portal_mostrar_enquetes',
      label: 'Exibir enquetes no portal',
      type: 'boolean',
      col: 'col-md-4',
      default: true,
    },
    { name: 'portal_slogan', label: 'Slogan do portal', maxlength: 160, col: 'col-12' },
    {
      name: 'portal_sobre',
      label: 'Texto "Sobre" do portal',
      type: 'textarea',
      maxlength: 10000,
      rows: 5,
      col: 'col-12',
    },
    { name: 'portal_email_publico', label: 'E-mail público de contato', type: 'email', maxlength: 160 },
    { name: 'portal_telefone_publico', label: 'Telefone público de contato', type: 'tel', maxlength: 20 },
  ];
  if (!creating) {
    fields.push(
      {
        name: 'logo_arquivo_id',
        label: 'Logotipo',
        type: 'image',
        finalidade: 'logo',
        previewKey: 'logo_url',
        col: 'col-md-6',
      },
      {
        name: 'capa_arquivo_id',
        label: 'Imagem de capa do portal',
        type: 'image',
        finalidade: 'capa',
        previewKey: 'capa_url',
        col: 'col-md-6',
      }
    );
  }
  return { fields: fields.filter(Boolean), uploader };
}

export function openCondominioForm(record, { platform, onSaved }) {
  const creating = !record;
  const { fields, uploader } = condominioFields({ platform, creating, condominioId: record?.id });
  const { form, readValues, showErrors } = buildForm(
    fields,
    record ?? { tipo: 'residencial', portal_publicado: false },
    { uploader }
  );
  const errorBox = el('div', { class: 'alert alert-danger d-none', role: 'alert' });
  const formId = `cond-form-${Date.now()}`;
  form.id = formId;
  const submit = el(
    'button',
    { type: 'submit', form: formId, class: 'btn btn-primary' },
    el('span', { class: 'spinner-border spinner-border-sm me-2 d-none', 'aria-hidden': 'true' }),
    creating ? 'Criar condomínio' : 'Salvar'
  );
  const dialog = openModal({
    title: creating ? 'Novo condomínio' : `Editar ${record.nome}`,
    size: 'xl',
    body: [errorBox, form],
    footer: [
      el('button', {
        type: 'button',
        class: 'btn btn-outline-secondary',
        'data-bs-dismiss': 'modal',
        text: 'Cancelar',
      }),
      submit,
    ],
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('d-none');
    const values = readValues();
    const payload = creating
      ? Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null))
      : changedValues(fields, record, values);
    if (!creating && Object.keys(payload).length === 0) {
      dialog.close();
      return;
    }
    setBusy(submit, true);
    try {
      const response = creating
        ? await api.post('/condominios', payload)
        : await api.patch(`/condominios/${record.id}`, payload);
      toast(creating ? 'Condomínio criado.' : 'Dados do condomínio salvos.');
      dialog.close();
      onSaved?.(response.data);
    } catch (error) {
      const unmatched = showErrors(error.details);
      errorBox.textContent = unmatched.length ? `${error.message} ${unmatched.join(' ')}` : error.message;
      errorBox.classList.remove('d-none');
    } finally {
      setBusy(submit, false);
    }
  });
}

function simpleList(columns, rows, actions) {
  if (!rows.length) {
    return emptyState('Nenhum registro.');
  }
  return el(
    'div',
    { class: 'table-responsive' },
    el(
      'table',
      { class: 'table table-hover data-table responsive-cards align-middle' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          columns.map((column) => el('th', { scope: 'col', text: column.label })),
          el('th', { class: 'actions text-end', text: 'Ações' })
        )
      ),
      el(
        'tbody',
        {},
        rows.map((row) =>
          el(
            'tr',
            { class: row.ativo ? '' : 'inactive' },
            columns.map((column) => el('td', { 'data-label': column.label }, column.render(row) ?? '—')),
            el('td', { class: 'actions text-end' }, el('div', { class: 'btn-group' }, actions(row)))
          )
        )
      )
    )
  );
}

async function toggle(path, row, activate, reload) {
  const confirmed = await confirmDialog({
    title: activate ? 'Reativar' : 'Inativar',
    message: activate
      ? `Reativar "${row.nome}"?`
      : `Inativar "${row.nome}"? O acesso será bloqueado, mas os dados permanecem preservados.`,
    confirmText: activate ? 'Reativar' : 'Inativar',
    tone: activate ? 'success' : 'danger',
  });
  if (!confirmed) return;
  try {
    if (activate) {
      await api.post(`${path}/${row.id}/reativar`);
    } else {
      await api.delete(`${path}/${row.id}`);
    }
    toast(activate ? 'Reativado.' : 'Inativado.');
    reload();
  } catch (error) {
    toastError(error);
  }
}

export function renderCondominiosPage(container, { refreshSession }) {
  const holder = el('div', {}, spinner());
  const reload = async () => {
    setChildren(holder, spinner());
    try {
      const response = await api.get('/condominios', { ativo: 'todos' });
      setChildren(
        holder,
        simpleList(
          [
            {
              label: 'Condomínio',
              render: (row) =>
                el(
                  'div',
                  {},
                  el('div', { class: 'cell-main', text: row.nome }),
                  el('div', { class: 'cell-sub', text: `/blog/${row.slug}` })
                ),
            },
            { label: 'Tipo', render: (row) => label('tipo_condominio', row.tipo) },
            { label: 'Cidade', render: (row) => [row.cidade, row.uf].filter(Boolean).join(' / ') },
            { label: 'Unidades', render: (row) => formatNumber(row.unidades_total) },
            { label: 'Administradores', render: (row) => formatNumber(row.administradores_total) },
            { label: 'Portal', render: (row) => (row.portal_publicado ? 'Publicado' : 'Oculto') },
            { label: 'Situação', render: (row) => activeBadge(row.ativo) },
          ],
          response.data,
          (row) => [
            el(
              'a',
              {
                class: 'btn btn-sm btn-outline-secondary',
                href: `/blog/${row.slug}`,
                target: '_blank',
                rel: 'noopener',
                title: 'Abrir portal',
                'aria-label': 'Abrir portal',
              },
              icon('globe2')
            ),
            row.ativo
              ? el(
                  'button',
                  {
                    type: 'button',
                    class: 'btn btn-sm btn-outline-secondary',
                    title: 'Editar',
                    'aria-label': 'Editar',
                    onclick: async () =>
                      openCondominioForm((await api.get(`/condominios/${row.id}`)).data, {
                        platform: true,
                        onSaved: () => {
                          reload();
                          refreshSession();
                        },
                      }),
                  },
                  icon('pencil')
                )
              : null,
            el(
              'button',
              {
                type: 'button',
                class: `btn btn-sm ${row.ativo ? 'btn-outline-danger' : 'btn-outline-success'}`,
                title: row.ativo ? 'Inativar' : 'Reativar',
                'aria-label': row.ativo ? 'Inativar' : 'Reativar',
                onclick: () =>
                  toggle('/condominios', row, !row.ativo, () => {
                    reload();
                    refreshSession();
                  }),
              },
              icon(row.ativo ? 'archive' : 'arrow-counterclockwise')
            ),
          ]
        )
      );
    } catch (error) {
      setChildren(holder, el('div', { class: 'alert alert-danger m-3', text: errorMessage(error) }));
    }
  };
  setChildren(
    container,
    pageHeader(
      'Condomínios',
      'Gestão de todos os condomínios da plataforma.',
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn-primary',
          onclick: () =>
            openCondominioForm(null, {
              platform: true,
              onSaved: () => {
                reload();
                refreshSession();
              },
            }),
        },
        icon('plus-lg', 'me-1'),
        'Novo condomínio'
      )
    ),
    el('section', { class: 'surface' }, holder)
  );
  reload();
}

function adminFields(creating) {
  return [
    { name: 'nome', label: 'Nome', required: true, maxlength: 120 },
    { name: 'email', label: 'E-mail', type: 'email', required: true, maxlength: 160, autocomplete: 'off' },
    { name: 'papel', label: 'Papel', type: 'select', required: true, options: options('papel') },
    {
      name: 'senha',
      label: creating ? 'Senha inicial' : 'Nova senha (opcional)',
      type: 'password',
      required: creating,
      maxlength: 200,
      autocomplete: 'new-password',
      help: 'Mínimo de 10 caracteres, com letras e números. Comunique a senha por um canal seguro.',
    },
    {
      name: 'condominio_ids',
      label: 'Condomínios vinculados',
      type: 'multiref',
      col: 'col-12',
      ref: { endpoint: '/condominios', global: true },
      valueFrom: (record) => record.condominios.map((item) => item.id),
      showIf: (values) => values.papel === 'condominio',
      help: 'Use Ctrl/⌘ para selecionar mais de um.',
    },
  ];
}

function openAdminForm(record, onSaved) {
  const creating = !record;
  const fields = adminFields(creating);
  const { form, readValues, showErrors } = buildForm(fields, record ?? { papel: 'condominio' });
  const errorBox = el('div', { class: 'alert alert-danger d-none', role: 'alert' });
  const formId = `admin-form-${Date.now()}`;
  form.id = formId;
  const submit = el(
    'button',
    { type: 'submit', form: formId, class: 'btn btn-primary' },
    el('span', { class: 'spinner-border spinner-border-sm me-2 d-none', 'aria-hidden': 'true' }),
    creating ? 'Criar administrador' : 'Salvar'
  );
  const dialog = openModal({
    title: creating ? 'Novo administrador' : `Editar ${record.nome}`,
    body: [errorBox, form],
    footer: [
      el('button', {
        type: 'button',
        class: 'btn btn-outline-secondary',
        'data-bs-dismiss': 'modal',
        text: 'Cancelar',
      }),
      submit,
    ],
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('d-none');
    const values = readValues();
    let payload = creating
      ? Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null))
      : changedValues(fields, record, values);
    if (!creating && !values.senha) {
      delete payload.senha;
    }
    if (values.papel === 'plataforma') {
      delete payload.condominio_ids;
    }
    if (!creating && Object.keys(payload).length === 0) {
      dialog.close();
      return;
    }
    setBusy(submit, true);
    try {
      payload = { ...payload };
      if (creating) {
        await api.post('/administradores', payload);
      } else {
        await api.patch(`/administradores/${record.id}`, payload);
      }
      toast(creating ? 'Administrador criado.' : 'Administrador atualizado.');
      dialog.close();
      onSaved();
    } catch (error) {
      const unmatched = showErrors(error.details);
      errorBox.textContent = unmatched.length ? `${error.message} ${unmatched.join(' ')}` : error.message;
      errorBox.classList.remove('d-none');
    } finally {
      setBusy(submit, false);
    }
  });
}

export function renderAdministradoresPage(container) {
  const holder = el('div', {}, spinner());
  const reload = async () => {
    setChildren(holder, spinner());
    try {
      const response = await api.get('/administradores', { ativo: 'todos' });
      setChildren(
        holder,
        simpleList(
          [
            {
              label: 'Administrador',
              render: (row) =>
                el(
                  'div',
                  {},
                  el('div', { class: 'cell-main', text: row.nome }),
                  el('div', { class: 'cell-sub', text: row.email })
                ),
            },
            { label: 'Papel', render: (row) => label('papel', row.papel) },
            {
              label: 'Condomínios',
              render: (row) =>
                row.papel === 'plataforma'
                  ? 'Todos'
                  : row.condominios.map((item) => item.nome).join(', ') || '—',
            },
            { label: 'Último acesso', render: (row) => formatDateTime(row.ultimo_login_em) },
            { label: 'Situação', render: (row) => activeBadge(row.ativo) },
          ],
          response.data,
          (row) => [
            row.ativo
              ? el(
                  'button',
                  {
                    type: 'button',
                    class: 'btn btn-sm btn-outline-secondary',
                    title: 'Editar',
                    'aria-label': 'Editar',
                    onclick: () => openAdminForm(row, reload),
                  },
                  icon('pencil')
                )
              : null,
            row.id === state.session.admin.id
              ? null
              : el(
                  'button',
                  {
                    type: 'button',
                    class: `btn btn-sm ${row.ativo ? 'btn-outline-danger' : 'btn-outline-success'}`,
                    title: row.ativo ? 'Inativar' : 'Reativar',
                    'aria-label': row.ativo ? 'Inativar' : 'Reativar',
                    onclick: () => toggle('/administradores', row, !row.ativo, reload),
                  },
                  icon(row.ativo ? 'archive' : 'arrow-counterclockwise')
                ),
          ]
        )
      );
    } catch (error) {
      setChildren(holder, el('div', { class: 'alert alert-danger m-3', text: errorMessage(error) }));
    }
  };
  setChildren(
    container,
    pageHeader(
      'Administradores',
      'Contas com acesso ao painel. Síndicos acessam apenas os condomínios vinculados.',
      el(
        'button',
        { type: 'button', class: 'btn btn-primary', onclick: () => openAdminForm(null, reload) },
        icon('plus-lg', 'me-1'),
        'Novo administrador'
      )
    ),
    el('section', { class: 'surface' }, holder)
  );
  reload();
}

export async function renderConfiguracoesPage(container, { refreshSession, signal }) {
  if (signal.aborted) return;
  setChildren(container, spinner());
  try {
    const response = await api.get(`/condominios/${state.condominio.id}`, undefined, { signal });
    if (signal.aborted) return;
    const record = response.data;
    const details = el(
      'dl',
      { class: 'detail-grid' },
      [
        ['Nome', record.nome],
        ['Tipo', label('tipo_condominio', record.tipo)],
        [
          'Portal',
          el(
            'a',
            { href: `/blog/${record.slug}`, target: '_blank', rel: 'noopener' },
            `/blog/${record.slug}`
          ),
        ],
        ['Situação do portal', record.portal_publicado ? 'Publicado' : 'Oculto (apenas pré-visualização)'],
        ['CNPJ', record.documento],
        ['Endereço', [record.endereco, record.cidade, record.uf].filter(Boolean).join(' · ')],
        ['Contato', [record.telefone, record.email].filter(Boolean).join(' · ')],
        ['Slogan', record.portal_slogan],
      ].map(([term, value]) => el('div', {}, el('dt', { text: term }), el('dd', {}, value || '—')))
    );
    const images = el(
      'div',
      { class: 'd-flex flex-wrap gap-3 mt-3' },
      record.logo_url
        ? el('img', {
            src: record.logo_url,
            alt: 'Logotipo do condomínio',
            class: 'rounded-3 border',
            width: 96,
            height: 96,
          })
        : null,
      record.capa_url
        ? el('img', {
            src: record.capa_url,
            alt: 'Capa do portal',
            class: 'rounded-3 border object-fit-cover',
            width: 280,
            height: 96,
          })
        : null
    );
    setChildren(
      container,
      pageHeader(
        'Condomínio e portal',
        'Dados cadastrais e configurações do portal público.',
        el(
          'button',
          {
            type: 'button',
            class: 'btn btn-primary',
            onclick: () =>
              openCondominioForm(record, {
                platform: isPlatformAdmin(),
                onSaved: () => {
                  refreshSession();
                  renderConfiguracoesPage(container, { refreshSession, signal });
                },
              }),
          },
          icon('pencil', 'me-1'),
          'Editar'
        )
      ),
      el('section', { class: 'surface' }, el('div', { class: 'surface-body' }, details, images))
    );
  } catch (error) {
    if (signal.aborted) return;
    setChildren(container, el('div', { class: 'alert alert-danger', text: errorMessage(error) }));
  }
}
