import { api } from './api.js';
import { el, icon } from './dom.js';
import { formatDate, formatDateTime, formatNumber, label, nowLocalInput } from './format.js';
import {
  agendamentosDoChamado,
  atendimentosPrestador,
  chamadoHistoricoSection,
  chamadoStatusSection,
  enqueteResultadoSection,
  enqueteVotosSection,
  formatPeriodo,
  historicoPessoa,
  linkManager,
  portalAccessSection,
  zonaResumoSection,
} from './sections.js';
import { state, tenantPath } from './state.js';
import { badge, confirmDialog, toast, toastError } from './ui.js';

const TIPO_ZONA_OPTIONS = [
  { value: 1, text: 'Residencial' },
  { value: 2, text: 'Comercial' },
  { value: 3, text: 'Administrativo' },
  { value: 4, text: 'Área comum' },
  { value: 5, text: 'Serviço' },
];

const ref = {
  funcionario: {
    endpoint: '/funcionarios',
    params: { sort: 'nome' },
    label: (row) => (row.cargo ? `${row.nome} — ${row.cargo}` : row.nome),
  },
  morador: { endpoint: '/moradores', params: { sort: 'nome' } },
  solicitante: {
    endpoint: '/usuarios',
    params: { sort: 'nome' },
    label: (row) => `${row.nome} (${row.tipo_nome})`,
  },
  usuario: {
    endpoint: '/usuarios',
    params: { sort: 'nome' },
    label: (row) => `${row.nome} (${row.tipo_nome})`,
  },
  zona: { endpoint: '/zonas', params: { sort: 'nome' }, label: (row) => `${row.nome} — ${row.tipo_nome}` },
  setor: { endpoint: '/zonas', params: { sort: 'nome' }, label: (row) => `${row.nome} — ${row.tipo_nome}` },
  zonaResidencial: { endpoint: '/zonas', params: { tipo_zona_id: 1, sort: 'nome' } },
  zonaComercial: { endpoint: '/zonas', params: { tipo_zona_id: 2, sort: 'nome' } },
  unidade: {
    endpoint: '/unidades',
    params: { sort: 'identificador' },
    label: (row) => `${row.identificador} — ${row.zona_nome}`,
  },
  residencia: {
    endpoint: '/residencias',
    params: { sort: 'identificador' },
    label: (row) => `${row.identificador} — ${row.zona_nome}`,
  },
  sala: {
    endpoint: '/salas',
    params: { sort: 'identificador' },
    label: (row) => `${row.identificador} — ${row.zona_nome}`,
  },
  empresa: {
    endpoint: '/empresas',
    params: { sort: 'razao_social' },
    label: (row) => row.nome_fantasia || row.razao_social,
  },
  equipe: { endpoint: '/equipes', params: { sort: 'nome' } },
  servico: { endpoint: '/servicos', params: { sort: 'nome' } },
  prestador: {
    endpoint: '/prestadores',
    params: { sort: 'nome' },
    label: (row) => `${row.nome} — ${row.especialidade}`,
  },
  chamado: {
    endpoint: '/chamados',
    params: { sort: 'aberto_em', order: 'desc' },
    label: (row) => `#${row.id} ${row.titulo}`,
  },
  colaborador: { endpoint: '/colaboradores', params: { sort: 'nome' } },
};

function authorCell(row) {
  return main(
    row.autor_usuario_nome || 'Administração do condomínio',
    row.autor_admin_nome ? `Publicado por ${row.autor_admin_nome}` : null
  );
}

function main(text, sub) {
  return el(
    'div',
    {},
    el('div', { class: 'cell-main', text: text ?? '—' }),
    sub ? el('div', { class: 'cell-sub', text: sub }) : null
  );
}

function thumbCell(url, text, sub) {
  return el(
    'div',
    { class: 'd-flex align-items-center gap-2' },
    url ? el('img', { class: 'thumb', src: url, alt: '', loading: 'lazy' }) : null,
    main(text, sub)
  );
}

const portalColumn = {
  label: 'Portal',
  render: (row) => badge('portal_acesso', row.portal_acesso),
};

const portalFilter = {
  name: 'portal',
  label: 'Acesso ao portal',
  options: [
    { value: 'ativo', text: 'Ativo' },
    { value: 'desativado', text: 'Desativado' },
    { value: 'sem_acesso', text: 'Sem acesso' },
  ],
};

const portalSection = { title: 'Acesso ao portal', render: portalAccessSection };

const pessoaFields = (extra = []) => [
  { name: 'nome', label: 'Nome completo', required: true, maxlength: 120, col: 'col-md-8' },
  ...extra,
  { name: 'email', label: 'E-mail', type: 'email', maxlength: 160 },
  {
    name: 'telefone',
    label: 'Telefone',
    type: 'tel',
    maxlength: 20,
    placeholder: '(00) 00000-0000',
    inputmode: 'tel',
  },
  { name: 'documento', label: 'CPF', maxlength: 18, placeholder: '000.000.000-00', inputmode: 'numeric' },
  { name: 'data_nascimento', label: 'Data de nascimento', type: 'date' },
  {
    name: 'foto_arquivo_id',
    label: 'Foto (privada)',
    type: 'image',
    finalidade: 'foto',
    previewKey: 'foto_url',
    col: 'col-12',
  },
  { name: 'observacoes', label: 'Observações', type: 'textarea', maxlength: 2000, col: 'col-12', rows: 3 },
];

const moradores = {
  title: 'Moradores',
  singular: 'Morador',
  subtitle: 'Cadastro de moradores e seus vínculos com as residências.',
  endpoint: '/moradores',
  searchPlaceholder: 'Nome, e-mail, documento ou unidade…',
  defaultSort: 'nome',
  columns: [
    { label: 'Morador', sort: 'nome', render: (row) => main(row.nome, row.email) },
    { label: 'Telefone', key: 'telefone' },
    { label: 'Unidades', key: 'unidades_resumo' },
    portalColumn,
    { label: 'Cadastro', sort: 'criado_em', render: (row) => formatDate(row.criado_em) },
  ],
  detailFields: [
    { label: 'Nome', key: 'nome' },
    { label: 'E-mail', key: 'email' },
    { label: 'Telefone', key: 'telefone' },
    { label: 'CPF', key: 'documento' },
    { label: 'Nascimento', render: (row) => formatDate(row.data_nascimento) },
    { label: 'Unidades', key: 'unidades_resumo' },
    { label: 'Observações', key: 'observacoes' },
  ],
  filters: [{ name: 'unidade_id', label: 'Residência', ref: ref.residencia }, portalFilter],
  fields: pessoaFields(),
  detailSections: [portalSection, { title: 'Histórico do morador', render: historicoPessoa }],
};

const funcionarios = {
  title: 'Funcionários',
  singular: 'Funcionário',
  subtitle: 'Equipe operacional e administrativa do condomínio.',
  endpoint: '/funcionarios',
  searchPlaceholder: 'Nome, cargo ou setor…',
  defaultSort: 'nome',
  columns: [
    { label: 'Funcionário', sort: 'nome', render: (row) => main(row.nome, row.email) },
    { label: 'Cargo', sort: 'cargo', key: 'cargo' },
    { label: 'Setor', key: 'setor_nome' },
    { label: 'Equipes', key: 'equipes_resumo' },
  ],
  detailFields: [
    { label: 'Nome', key: 'nome' },
    { label: 'Cargo', key: 'cargo' },
    { label: 'Setor', key: 'setor_nome' },
    { label: 'E-mail', key: 'email' },
    { label: 'Telefone', key: 'telefone' },
    { label: 'Equipes', key: 'equipes_resumo' },
  ],
  filters: [
    { name: 'setor_zona_id', label: 'Setor', ref: ref.setor },
    { name: 'equipe_id', label: 'Equipe', ref: ref.equipe },
  ],
  fields: pessoaFields([
    { name: 'cargo', label: 'Cargo', maxlength: 80, col: 'col-md-4' },
    { name: 'setor_zona_id', label: 'Setor', type: 'ref', ref: ref.setor, currentLabel: 'setor_nome' },
  ]),
  detailSections: [{ title: 'Histórico', render: historicoPessoa }],
};

const colaboradores = {
  title: 'Colaboradores',
  singular: 'Colaborador',
  subtitle: 'Responsáveis e colaboradores das empresas instaladas.',
  endpoint: '/colaboradores',
  searchPlaceholder: 'Nome, cargo ou empresa…',
  defaultSort: 'nome',
  columns: [
    { label: 'Colaborador', sort: 'nome', render: (row) => main(row.nome, row.email) },
    { label: 'Tipo', render: (row) => row.tipo_nome },
    { label: 'Cargo', sort: 'cargo', key: 'cargo' },
    { label: 'Empresas', key: 'empresas_resumo' },
    portalColumn,
  ],
  filters: [
    {
      name: 'tipo',
      label: 'Tipo',
      options: [
        { value: 'responsavel_empresa', text: 'Responsável por empresa' },
        { value: 'colaborador_empresa', text: 'Colaborador' },
      ],
    },
    portalFilter,
  ],
  fields: pessoaFields([
    {
      name: 'tipo_usuario_id',
      label: 'Tipo',
      type: 'select',
      required: true,
      col: 'col-md-4',
      options: [
        { value: 3, text: 'Responsável por empresa' },
        { value: 4, text: 'Colaborador' },
      ],
      default: 4,
    },
    { name: 'cargo', label: 'Cargo', maxlength: 80 },
  ]),
  transform: (values) => ({
    ...values,
    tipo_usuario_id: values.tipo_usuario_id ? Number(values.tipo_usuario_id) : values.tipo_usuario_id,
  }),
  detailSections: [portalSection, { title: 'Histórico', render: historicoPessoa }],
};

const zonas = {
  title: 'Zonas e setores',
  singular: 'Zona',
  feminine: true,
  subtitle: 'Torres, blocos, áreas comuns, setores administrativos e de serviço.',
  endpoint: '/zonas',
  defaultSort: 'nome',
  columns: [
    { label: 'Zona', sort: 'nome', render: (row) => main(row.nome, row.descricao) },
    { label: 'Tipo', sort: 'tipo', key: 'tipo_nome' },
    { label: 'Responsável', key: 'responsavel_nome' },
    { label: 'Unidades', render: (row) => formatNumber(row.unidades_total) },
    { label: 'Equipes', render: (row) => formatNumber(row.equipes_total) },
  ],
  filters: [{ name: 'tipo_zona_id', label: 'Tipo', options: TIPO_ZONA_OPTIONS }],
  fields: [
    { name: 'nome', label: 'Nome', required: true, maxlength: 100 },
    { name: 'tipo_zona_id', label: 'Tipo', type: 'select', required: true, options: TIPO_ZONA_OPTIONS },
    {
      name: 'responsavel_usuario_id',
      label: 'Responsável',
      type: 'ref',
      ref: ref.funcionario,
      currentLabel: 'responsavel_nome',
    },
    { name: 'descricao', label: 'Descrição', type: 'textarea', maxlength: 2000, col: 'col-12', rows: 3 },
  ],
  transform: (values) => ({
    ...values,
    tipo_zona_id: values.tipo_zona_id ? Number(values.tipo_zona_id) : values.tipo_zona_id,
  }),
  detailSections: [{ title: 'Resumo do setor', render: zonaResumoSection }],
};

function unidadeConfig({ title, singular, endpoint, subtitle, tipo }) {
  const residencial = tipo === 'residencial';
  return {
    title,
    singular,
    feminine: true,
    subtitle,
    endpoint,
    defaultSort: 'identificador',
    searchPlaceholder: 'Identificador, bloco ou zona…',
    columns: [
      { label: 'Unidade', sort: 'identificador', render: (row) => main(row.identificador, row.zona_nome) },
      { label: 'Bloco', sort: 'bloco', key: 'bloco' },
      { label: 'Andar', sort: 'andar', key: 'andar' },
      { label: 'Situação', sort: 'status', render: (row) => badge('status_ocupacao', row.status_ocupacao) },
      residencial
        ? { label: 'Moradores', render: (row) => row.usuarios_resumo || formatNumber(row.usuarios_total) }
        : { label: 'Empresa', key: 'empresa_nome' },
    ],
    detailFields: [
      { label: 'Identificador', key: 'identificador' },
      { label: 'Zona', key: 'zona_nome' },
      { label: 'Bloco', key: 'bloco' },
      { label: 'Número', key: 'numero' },
      { label: 'Andar', key: 'andar' },
      { label: 'Área (m²)', key: 'area_m2' },
      { label: 'Situação', render: (row) => badge('status_ocupacao', row.status_ocupacao) },
      residencial
        ? { label: 'Moradores', key: 'usuarios_resumo' }
        : { label: 'Empresa', key: 'empresa_nome' },
      { label: 'Observações', key: 'observacoes' },
    ],
    filters: [
      {
        name: 'zona_id',
        label: residencial ? 'Torre / bloco' : 'Zona comercial',
        ref: residencial ? ref.zonaResidencial : ref.zonaComercial,
      },
      { name: 'status_ocupacao', label: 'Situação', options: 'status_ocupacao' },
    ],
    fields: [
      {
        name: 'identificador',
        label: 'Identificador',
        required: true,
        maxlength: 40,
        placeholder: residencial ? 'Apto 101' : 'Sala 1201',
      },
      {
        name: 'zona_id',
        label: residencial ? 'Torre / bloco' : 'Zona comercial',
        type: 'ref',
        required: true,
        ref: residencial ? ref.zonaResidencial : ref.zonaComercial,
        currentLabel: 'zona_nome',
      },
      { name: 'bloco', label: 'Bloco', maxlength: 30, col: 'col-md-4' },
      { name: 'numero', label: 'Número', maxlength: 15, col: 'col-md-4' },
      { name: 'andar', label: 'Andar', type: 'number', min: -5, max: 200, col: 'col-md-4' },
      { name: 'area_m2', label: 'Área (m²)', type: 'number', step: '0.01', min: 0, col: 'col-md-6' },
      {
        name: 'status_ocupacao',
        label: 'Situação',
        type: 'select',
        options: 'status_ocupacao',
        col: 'col-md-6',
        help: 'A ocupação é atualizada automaticamente pelos vínculos.',
      },
      {
        name: 'observacoes',
        label: 'Observações',
        type: 'textarea',
        maxlength: 2000,
        col: 'col-12',
        rows: 3,
      },
    ],
    detailSections: residencial
      ? [
          {
            title: 'Moradores vinculados',
            render: (record, { reload }) =>
              linkManager({
                path: `/unidades/${record.id}/usuarios`,
                emptyMessage: 'Nenhum morador vinculado.',
                onChange: reload,
                columns: [
                  { label: 'Morador', render: (row) => main(row.nome, row.email) },
                  { label: 'Vínculo', render: (row) => label('vinculo', row.vinculo) },
                  { label: 'Principal', render: (row) => (row.principal ? 'Sim' : 'Não') },
                ],
                fields: [
                  {
                    name: 'usuario_id',
                    label: 'Morador',
                    type: 'ref',
                    required: true,
                    ref: ref.morador,
                    col: 'col-md-4',
                  },
                  { name: 'vinculo', label: 'Vínculo', type: 'select', options: 'vinculo', col: 'col-md-3' },
                  { name: 'principal', label: 'Principal', type: 'boolean', col: 'col-md-2' },
                ],
              }),
          },
        ]
      : [],
  };
}

const empresas = {
  title: 'Empresas',
  singular: 'Empresa',
  feminine: true,
  subtitle: 'Empresas instaladas, salas ocupadas e colaboradores.',
  endpoint: '/empresas',
  defaultSort: 'razao_social',
  searchPlaceholder: 'Razão social, nome fantasia, CNPJ ou ramo…',
  titleOf: (row) => row.nome_fantasia || row.razao_social,
  columns: [
    {
      label: 'Empresa',
      sort: 'razao_social',
      render: (row) => thumbCell(row.logo_url, row.nome_fantasia || row.razao_social, row.razao_social),
    },
    { label: 'CNPJ', key: 'documento' },
    { label: 'Ramo', sort: 'ramo', key: 'ramo' },
    { label: 'Salas', key: 'unidades_resumo' },
    { label: 'Colaboradores', render: (row) => formatNumber(row.usuarios_total) },
  ],
  detailFields: [
    { label: 'Razão social', key: 'razao_social' },
    { label: 'Nome fantasia', key: 'nome_fantasia' },
    { label: 'CNPJ', key: 'documento' },
    { label: 'Ramo', key: 'ramo' },
    { label: 'Telefone', key: 'telefone' },
    { label: 'E-mail', key: 'email' },
    { label: 'Endereço', render: (row) => [row.endereco, row.cep].filter(Boolean).join(' · ') },
    { label: 'Responsável', key: 'responsavel_nome' },
  ],
  fields: [
    { name: 'razao_social', label: 'Razão social', required: true, maxlength: 150 },
    { name: 'nome_fantasia', label: 'Nome fantasia', maxlength: 120 },
    {
      name: 'documento',
      label: 'CNPJ',
      required: true,
      maxlength: 18,
      placeholder: '00.000.000/0000-00',
      inputmode: 'numeric',
    },
    { name: 'ramo', label: 'Ramo de atividade', maxlength: 80 },
    { name: 'telefone', label: 'Telefone', type: 'tel', maxlength: 20 },
    { name: 'email', label: 'E-mail', type: 'email', maxlength: 160 },
    {
      name: 'cep',
      label: 'CEP',
      maxlength: 9,
      placeholder: '00000-000',
      col: 'col-md-4',
      inputmode: 'numeric',
    },
    { name: 'endereco', label: 'Endereço', maxlength: 160, col: 'col-md-8' },
    {
      name: 'responsavel_usuario_id',
      label: 'Responsável',
      type: 'ref',
      ref: { endpoint: '/colaboradores', params: { tipo: 'responsavel_empresa', sort: 'nome' } },
      currentLabel: 'responsavel_nome',
    },
    {
      name: 'logo_arquivo_id',
      label: 'Logotipo',
      type: 'image',
      finalidade: 'empresa',
      previewKey: 'logo_url',
      col: 'col-12',
    },
  ],
  detailSections: [
    {
      title: 'Salas ocupadas',
      render: (record, { reload }) =>
        linkManager({
          path: `/empresas/${record.id}/unidades`,
          emptyMessage: 'Nenhuma sala vinculada.',
          onChange: reload,
          columns: [
            { label: 'Sala', render: (row) => main(row.identificador, row.zona_nome) },
            { label: 'Andar', key: 'andar' },
            { label: 'Desde', render: (row) => formatDate(row.inicio) },
          ],
          fields: [
            {
              name: 'unidade_id',
              label: 'Sala disponível',
              type: 'ref',
              required: true,
              ref: { ...ref.sala, params: { sort: 'identificador', status_ocupacao: 'disponivel' } },
              col: 'col-md-5',
            },
            { name: 'inicio', label: 'Início da ocupação', type: 'date', col: 'col-md-4' },
          ],
        }),
    },
    {
      title: 'Colaboradores',
      render: (record, { reload }) =>
        linkManager({
          path: `/empresas/${record.id}/usuarios`,
          emptyMessage: 'Nenhum colaborador vinculado.',
          onChange: reload,
          columns: [
            { label: 'Colaborador', render: (row) => main(row.nome, row.email) },
            { label: 'Cargo', key: 'cargo' },
            { label: 'Responsável', render: (row) => (row.responsavel ? 'Sim' : 'Não') },
          ],
          fields: [
            {
              name: 'usuario_id',
              label: 'Colaborador',
              type: 'ref',
              required: true,
              ref: ref.colaborador,
              col: 'col-md-4',
            },
            { name: 'cargo', label: 'Cargo', maxlength: 80, col: 'col-md-3' },
            { name: 'responsavel', label: 'Responsável', type: 'boolean', col: 'col-md-2' },
          ],
        }),
    },
  ],
};

const equipes = {
  title: 'Equipes',
  singular: 'Equipe',
  feminine: true,
  subtitle: 'Equipes de trabalho por setor e seus membros.',
  endpoint: '/equipes',
  defaultSort: 'nome',
  columns: [
    { label: 'Equipe', sort: 'nome', render: (row) => main(row.nome, row.descricao) },
    { label: 'Setor', sort: 'setor', key: 'zona_nome' },
    { label: 'Responsável', key: 'responsavel_nome' },
    { label: 'Membros', render: (row) => row.membros_resumo || formatNumber(row.membros_total) },
  ],
  filters: [{ name: 'zona_id', label: 'Setor', ref: ref.setor }],
  fields: [
    { name: 'nome', label: 'Nome', required: true, maxlength: 80 },
    {
      name: 'zona_id',
      label: 'Setor',
      type: 'ref',
      required: true,
      ref: ref.setor,
      currentLabel: 'zona_nome',
    },
    {
      name: 'responsavel_usuario_id',
      label: 'Responsável',
      type: 'ref',
      ref: ref.funcionario,
      currentLabel: 'responsavel_nome',
    },
    { name: 'descricao', label: 'Descrição', type: 'textarea', maxlength: 2000, col: 'col-12', rows: 3 },
  ],
  detailSections: [
    {
      title: 'Membros da equipe',
      render: (record, { reload }) =>
        linkManager({
          path: `/equipes/${record.id}/membros`,
          emptyMessage: 'Nenhum membro.',
          onChange: reload,
          columns: [
            { label: 'Funcionário', render: (row) => main(row.nome, row.cargo) },
            { label: 'Função', key: 'funcao' },
          ],
          fields: [
            {
              name: 'usuario_id',
              label: 'Funcionário',
              type: 'ref',
              required: true,
              ref: ref.funcionario,
              col: 'col-md-5',
            },
            { name: 'funcao', label: 'Função na equipe', maxlength: 60, col: 'col-md-4' },
          ],
        }),
    },
  ],
};

async function registrarSaida(row, { reload }) {
  const confirmed = await confirmDialog({
    title: 'Registrar saída',
    message: `Registrar a saída de ${row.visitante_nome} agora?`,
    confirmText: 'Registrar saída',
    tone: 'primary',
  });
  if (!confirmed) return;
  try {
    await api.post(tenantPath(`/visitas/${row.id}/saida`), {});
    toast('Saída registrada.');
    reload();
  } catch (error) {
    toastError(error);
  }
}

const visitas = {
  title: 'Visitas',
  singular: 'Visita',
  feminine: true,
  subtitle: 'Controle de acesso de visitantes, entregas e prestadores.',
  endpoint: '/visitas',
  defaultSort: 'entrada_em',
  defaultOrder: 'desc',
  searchPlaceholder: 'Visitante, documento, unidade ou motivo…',
  titleOf: (row) => `Visita de ${row.visitante_nome}`,
  columns: [
    { label: 'Visitante', sort: 'visitante_nome', render: (row) => main(row.visitante_nome, row.motivo) },
    {
      label: 'Destino',
      sort: 'unidade',
      render: (row) => main(row.unidade_identificador, row.empresa_nome || row.zona_nome),
    },
    { label: 'Tipo', render: (row) => label('tipo_visita', row.tipo) },
    { label: 'Entrada', sort: 'entrada_em', render: (row) => formatDateTime(row.entrada_em) },
    {
      label: 'Saída',
      sort: 'saida_em',
      render: (row) =>
        row.saida_em
          ? formatDateTime(row.saida_em)
          : el('span', { class: 'badge badge-soft text-bg-success', text: 'Presente' }),
    },
  ],
  detailFields: [
    { label: 'Visitante', key: 'visitante_nome' },
    { label: 'Documento', key: 'visitante_documento' },
    { label: 'Tipo', render: (row) => label('tipo_visita', row.tipo) },
    { label: 'Motivo', key: 'motivo' },
    { label: 'Unidade', key: 'unidade_identificador' },
    { label: 'Zona', key: 'zona_nome' },
    { label: 'Empresa', key: 'empresa_nome' },
    { label: 'Moradores da unidade', key: 'moradores_resumo' },
    { label: 'Entrada', render: (row) => formatDateTime(row.entrada_em) },
    { label: 'Saída', render: (row) => formatDateTime(row.saida_em) },
  ],
  filters: [
    { name: 'periodo_de', label: 'De', type: 'date' },
    { name: 'periodo_ate', label: 'Até', type: 'date' },
    { name: 'unidade_id', label: 'Unidade', ref: ref.unidade },
    { name: 'usuario_id', label: 'Morador', ref: ref.morador },
    { name: 'tipo', label: 'Tipo', options: 'tipo_visita' },
    {
      name: 'presentes',
      label: 'Presença',
      options: [{ value: 'true', text: 'Somente presentes' }],
      allLabel: 'Todas',
    },
  ],
  rowActions: [
    {
      label: 'Registrar saída',
      icon: 'box-arrow-right',
      tone: 'outline-primary',
      show: (row) => row.ativo && !row.saida_em,
      onClick: registrarSaida,
    },
  ],
  fields: [
    { name: 'visitante_nome', label: 'Nome do visitante', required: true, maxlength: 120 },
    { name: 'visitante_documento', label: 'Documento (RG/CPF)', required: true, maxlength: 20 },
    { name: 'tipo', label: 'Tipo', type: 'select', options: 'tipo_visita', default: 'pessoal' },
    { name: 'motivo', label: 'Motivo', maxlength: 160 },
    {
      name: 'unidade_id',
      label: 'Unidade de destino',
      type: 'ref',
      required: true,
      ref: ref.unidade,
      currentLabel: 'unidade_identificador',
    },
    {
      name: 'empresa_id',
      label: 'Empresa visitada',
      type: 'ref',
      ref: ref.empresa,
      currentLabel: 'empresa_nome',
      showIf: () => state.condominio?.tipo !== 'residencial',
    },
    { name: 'entrada_em', label: 'Entrada', type: 'datetime', required: true, default: nowLocalInput },
    { name: 'saida_em', label: 'Saída', type: 'datetime' },
  ],
};

const prestadores = {
  title: 'Prestadores de serviço',
  singular: 'Prestador',
  subtitle: 'Empresas e profissionais terceirizados.',
  endpoint: '/prestadores',
  defaultSort: 'nome',
  columns: [
    { label: 'Prestador', sort: 'nome', render: (row) => main(row.nome, row.email) },
    { label: 'Especialidade', sort: 'especialidade', key: 'especialidade' },
    { label: 'Tipo', render: (row) => row.tipo_pessoa },
    { label: 'Serviços', key: 'servicos_resumo' },
    { label: 'Atendimentos', render: (row) => formatNumber(row.atendimentos_total) },
  ],
  filters: [
    { name: 'tipo_pessoa', label: 'Tipo', options: 'tipo_pessoa' },
    { name: 'servico_id', label: 'Serviço', ref: ref.servico },
  ],
  fields: [
    { name: 'nome', label: 'Nome / razão social', required: true, maxlength: 150 },
    {
      name: 'tipo_pessoa',
      label: 'Tipo de pessoa',
      type: 'select',
      required: true,
      options: 'tipo_pessoa',
      default: 'PJ',
    },
    { name: 'documento', label: 'CPF / CNPJ', maxlength: 18 },
    { name: 'especialidade', label: 'Especialidade', required: true, maxlength: 80 },
    { name: 'telefone', label: 'Telefone', type: 'tel', maxlength: 20 },
    { name: 'email', label: 'E-mail', type: 'email', maxlength: 160 },
    { name: 'observacoes', label: 'Observações', type: 'textarea', maxlength: 2000, col: 'col-12', rows: 3 },
  ],
  detailSections: [{ title: 'Atendimentos', render: atendimentosPrestador }],
};

const servicos = {
  title: 'Serviços',
  singular: 'Serviço',
  subtitle: 'Catálogo de serviços, responsáveis e prestadores habilitados.',
  endpoint: '/servicos',
  defaultSort: 'nome',
  columns: [
    { label: 'Serviço', sort: 'nome', render: (row) => main(row.nome, row.categoria) },
    { label: 'Responsável', render: (row) => main(row.responsavel_nome, row.responsavel_cargo) },
    { label: 'Equipe', key: 'equipe_nome' },
    { label: 'Prestadores', render: (row) => row.prestadores.map((item) => item.nome).join(', ') },
    { label: 'Chamados', render: (row) => formatNumber(row.chamados_total) },
  ],
  filters: [
    { name: 'equipe_id', label: 'Equipe', ref: ref.equipe },
    { name: 'responsavel_usuario_id', label: 'Responsável', ref: ref.funcionario },
  ],
  fields: [
    { name: 'nome', label: 'Nome', required: true, maxlength: 100 },
    { name: 'categoria', label: 'Categoria', maxlength: 40 },
    {
      name: 'responsavel_usuario_id',
      label: 'Responsável',
      type: 'ref',
      ref: ref.funcionario,
      currentLabel: 'responsavel_nome',
    },
    { name: 'equipe_id', label: 'Equipe', type: 'ref', ref: ref.equipe, currentLabel: 'equipe_nome' },
    {
      name: 'prestador_ids',
      label: 'Prestadores habilitados',
      type: 'multiref',
      ref: ref.prestador,
      col: 'col-12',
      valueFrom: (record) => record.prestadores.map((item) => item.id),
      help: 'Use Ctrl/⌘ para selecionar mais de um.',
    },
    { name: 'descricao', label: 'Descrição', type: 'textarea', maxlength: 2000, col: 'col-12', rows: 3 },
  ],
};

const chamados = {
  title: 'Chamados',
  singular: 'Chamado',
  subtitle: 'Solicitações de manutenção e serviços com histórico de status.',
  endpoint: '/chamados',
  defaultSort: 'aberto_em',
  defaultOrder: 'desc',
  searchPlaceholder: 'Título, descrição, solicitante ou serviço…',
  titleOf: (row) => `Chamado #${row.id} — ${row.titulo}`,
  columns: [
    { label: 'Chamado', sort: 'titulo', render: (row) => main(`#${row.id} ${row.titulo}`, row.servico_nome) },
    { label: 'Solicitante', render: (row) => main(row.solicitante_nome, row.unidade_identificador) },
    { label: 'Prioridade', sort: 'prioridade', render: (row) => badge('prioridade', row.prioridade) },
    { label: 'Status', sort: 'status', render: (row) => badge('status_chamado', row.status_codigo) },
    { label: 'Aberto em', sort: 'aberto_em', render: (row) => formatDateTime(row.aberto_em) },
  ],
  detailFields: [
    { label: 'Título', key: 'titulo' },
    { label: 'Serviço', key: 'servico_nome' },
    { label: 'Solicitante', key: 'solicitante_nome' },
    { label: 'Unidade', key: 'unidade_identificador' },
    { label: 'Prestador', key: 'prestador_nome' },
    {
      label: 'Responsável administrativo',
      render: (row) => [row.responsavel_nome, row.equipe_nome].filter(Boolean).join(' · '),
    },
    { label: 'Prioridade', render: (row) => badge('prioridade', row.prioridade) },
    { label: 'Status', render: (row) => badge('status_chamado', row.status_codigo) },
    { label: 'Aberto em', render: (row) => formatDateTime(row.aberto_em) },
    { label: 'Encerrado em', render: (row) => formatDateTime(row.fechado_em) },
    { label: 'Descrição', key: 'descricao' },
  ],
  filters: [
    { name: 'status', label: 'Status', options: 'status_chamado' },
    { name: 'prioridade', label: 'Prioridade', options: 'prioridade' },
    { name: 'servico_id', label: 'Serviço', ref: ref.servico },
    { name: 'periodo_de', label: 'De', type: 'date' },
    { name: 'periodo_ate', label: 'Até', type: 'date' },
  ],
  fields: [
    { name: 'titulo', label: 'Título', required: true, maxlength: 120, col: 'col-md-8' },
    {
      name: 'prioridade',
      label: 'Prioridade',
      type: 'select',
      options: 'prioridade',
      default: 'media',
      col: 'col-md-4',
    },
    {
      name: 'usuario_id',
      label: 'Solicitante',
      type: 'ref',
      required: true,
      ref: ref.solicitante,
      currentLabel: 'solicitante_nome',
    },
    {
      name: 'servico_id',
      label: 'Serviço',
      type: 'ref',
      required: true,
      ref: ref.servico,
      currentLabel: 'servico_nome',
    },
    {
      name: 'unidade_id',
      label: 'Unidade',
      type: 'ref',
      ref: ref.unidade,
      currentLabel: 'unidade_identificador',
    },
    {
      name: 'prestador_id',
      label: 'Prestador',
      type: 'ref',
      ref: ref.prestador,
      currentLabel: 'prestador_nome',
    },
    {
      name: 'descricao',
      label: 'Descrição',
      type: 'textarea',
      required: true,
      maxlength: 5000,
      col: 'col-12',
    },
  ],
  detailSections: [
    { title: 'Alterar status', render: chamadoStatusSection },
    { title: 'Histórico de status', render: chamadoHistoricoSection },
    { title: 'Agendamentos', render: agendamentosDoChamado },
  ],
};

const agendamentos = {
  title: 'Agendamentos',
  singular: 'Agendamento',
  subtitle: 'Visitas técnicas e serviços agendados a partir dos chamados.',
  endpoint: '/agendamentos',
  defaultSort: 'inicio',
  defaultOrder: 'asc',
  searchPlaceholder: 'Chamado, serviço, solicitante ou observação…',
  titleOf: (row) => `Agendamento — ${row.chamado_titulo}`,
  columns: [
    {
      label: 'Data e hora',
      sort: 'inicio',
      render: (row) => main(formatDateTime(row.inicio), row.fim ? `até ${formatDateTime(row.fim)}` : null),
    },
    {
      label: 'Serviço',
      sort: 'servico',
      render: (row) => main(row.servico_nome, `#${row.chamado_id} ${row.chamado_titulo}`),
    },
    { label: 'Solicitante', render: (row) => main(row.solicitante_nome, row.unidade_identificador) },
    { label: 'Responsável', render: (row) => main(row.responsavel_nome, row.prestador_nome) },
    { label: 'Status', sort: 'status', render: (row) => badge('status_agendamento', row.status) },
  ],
  filters: [
    { name: 'periodo_de', label: 'De', type: 'date' },
    { name: 'periodo_ate', label: 'Até', type: 'date' },
    { name: 'servico_id', label: 'Serviço', ref: ref.servico },
    { name: 'status', label: 'Status', options: 'status_agendamento' },
  ],
  fields: [
    {
      name: 'chamado_id',
      label: 'Chamado',
      type: 'ref',
      required: true,
      col: 'col-12',
      ref: { ...ref.chamado, params: { sort: 'aberto_em', order: 'desc', status: '' } },
      currentLabel: 'chamado_titulo',
    },
    { name: 'inicio', label: 'Início', type: 'datetime', required: true },
    { name: 'fim', label: 'Término previsto', type: 'datetime' },
    { name: 'status', label: 'Status', type: 'select', options: 'status_agendamento', default: 'agendado' },
    { name: 'observacoes', label: 'Observações', type: 'textarea', maxlength: 2000, col: 'col-12', rows: 3 },
  ],
};

const alertas = {
  title: 'Alertas',
  singular: 'Alerta',
  subtitle: 'Ocorrências e ações administrativas por setor, com prioridade.',
  endpoint: '/alertas',
  defaultSort: 'ocorrido_em',
  defaultOrder: 'desc',
  titleOf: (row) => `Alerta — ${label('tipo_alerta', row.tipo)}`,
  columns: [
    { label: 'Alerta', sort: 'tipo', render: (row) => main(label('tipo_alerta', row.tipo), row.descricao) },
    { label: 'Setor', render: (row) => main(row.zona_nome, row.usuario_nome) },
    { label: 'Prioridade', sort: 'prioridade', render: (row) => badge('prioridade', row.prioridade) },
    { label: 'Status', sort: 'status', render: (row) => badge('status_alerta', row.status) },
    { label: 'Ocorrido em', sort: 'ocorrido_em', render: (row) => formatDateTime(row.ocorrido_em) },
  ],
  detailFields: [
    { label: 'Tipo', render: (row) => label('tipo_alerta', row.tipo) },
    { label: 'Prioridade', render: (row) => badge('prioridade', row.prioridade) },
    { label: 'Status', render: (row) => badge('status_alerta', row.status) },
    { label: 'Setor', key: 'zona_nome' },
    {
      label: 'Funcionário',
      render: (row) => [row.usuario_nome, row.usuario_cargo].filter(Boolean).join(' — '),
    },
    { label: 'Unidade', key: 'unidade_identificador' },
    { label: 'Chamado', key: 'chamado_titulo' },
    { label: 'Ocorrido em', render: (row) => formatDateTime(row.ocorrido_em) },
    { label: 'Registrado por', key: 'criado_por_nome' },
    { label: 'Descrição', key: 'descricao' },
  ],
  filters: [
    { name: 'prioridade', label: 'Prioridade', options: 'prioridade' },
    { name: 'status', label: 'Status', options: 'status_alerta' },
    { name: 'tipo', label: 'Tipo', options: 'tipo_alerta' },
    { name: 'zona_id', label: 'Setor', ref: ref.setor },
    { name: 'usuario_id', label: 'Funcionário', ref: ref.funcionario },
  ],
  fields: [
    { name: 'tipo', label: 'Tipo', type: 'select', required: true, options: 'tipo_alerta' },
    {
      name: 'prioridade',
      label: 'Prioridade',
      type: 'select',
      required: true,
      options: 'prioridade',
      default: 'media',
    },
    { name: 'status', label: 'Status', type: 'select', options: 'status_alerta', default: 'pendente' },
    { name: 'ocorrido_em', label: 'Ocorrido em', type: 'datetime', default: nowLocalInput },
    { name: 'zona_id', label: 'Setor', type: 'ref', ref: ref.setor, currentLabel: 'zona_nome' },
    {
      name: 'usuario_id',
      label: 'Funcionário',
      type: 'ref',
      ref: ref.funcionario,
      currentLabel: 'usuario_nome',
    },
    {
      name: 'unidade_id',
      label: 'Unidade',
      type: 'ref',
      ref: ref.unidade,
      currentLabel: 'unidade_identificador',
    },
    {
      name: 'chamado_id',
      label: 'Chamado relacionado',
      type: 'ref',
      ref: ref.chamado,
      currentLabel: 'chamado_titulo',
    },
    {
      name: 'descricao',
      label: 'Descrição',
      type: 'textarea',
      required: true,
      maxlength: 3000,
      col: 'col-12',
    },
  ],
};

function portalLink(path) {
  const slug = state.condominio?.slug;
  return slug
    ? el(
        'a',
        { href: `/blog/${slug}${path}`, target: '_blank', rel: 'noopener', class: 'small' },
        icon('box-arrow-up-right', 'me-1'),
        'Ver no portal'
      )
    : null;
}

const noticias = {
  title: 'Notícias',
  singular: 'Notícia',
  feminine: true,
  subtitle: 'Comunicados e notícias publicados no portal do condomínio.',
  endpoint: '/noticias',
  defaultSort: 'criado_em',
  defaultOrder: 'desc',
  titleOf: (row) => row.titulo,
  formSize: 'xl',
  columns: [
    {
      label: 'Notícia',
      sort: 'titulo',
      render: (row) => thumbCell(row.imagem_url, row.titulo, label('categoria_noticia', row.categoria)),
    },
    {
      label: 'Status',
      sort: 'status',
      render: (row) =>
        el(
          'div',
          { class: 'd-flex gap-1 flex-wrap' },
          badge('status_noticia', row.status),
          row.destaque
            ? el('span', { class: 'badge badge-soft text-bg-warning text-dark', text: 'Destaque' })
            : null
        ),
    },
    { label: 'Autor', render: authorCell },
    { label: 'Publicação', sort: 'publicado_em', render: (row) => formatDateTime(row.publicado_em) },
  ],
  detailFields: [
    { label: 'Título', key: 'titulo' },
    {
      label: 'Endereço',
      render: (row) =>
        el(
          'div',
          {},
          el('code', { text: row.slug }),
          el('div', {}, row.status === 'publicado' ? portalLink(`/noticias/${row.slug}`) : null)
        ),
    },
    { label: 'Categoria', render: (row) => label('categoria_noticia', row.categoria) },
    { label: 'Status', render: (row) => badge('status_noticia', row.status) },
    { label: 'Publicação', render: (row) => formatDateTime(row.publicado_em) },
    { label: 'Autor', render: authorCell },
    { label: 'Resumo', key: 'resumo' },
    {
      label: 'Imagem',
      render: (row) =>
        row.imagem_url ? el('img', { src: row.imagem_url, alt: '', class: 'img-fluid rounded-3' }) : null,
    },
  ],
  filters: [
    { name: 'status', label: 'Status', options: 'status_noticia' },
    { name: 'categoria', label: 'Categoria', options: 'categoria_noticia' },
    {
      name: 'destaque',
      label: 'Destaque',
      options: [{ value: 'true', text: 'Somente destaques' }],
      allLabel: 'Todas',
    },
  ],
  fields: [
    { name: 'titulo', label: 'Título', required: true, maxlength: 150, col: 'col-md-8' },
    {
      name: 'categoria',
      label: 'Categoria',
      type: 'select',
      required: true,
      options: 'categoria_noticia',
      col: 'col-md-4',
    },
    { name: 'resumo', label: 'Resumo', maxlength: 300, col: 'col-12' },
    {
      name: 'conteudo',
      label: 'Conteúdo',
      type: 'textarea',
      required: true,
      maxlength: 20000,
      rows: 10,
      col: 'col-12',
      help: 'Parágrafos separados por linha em branco.',
    },
    {
      name: 'status',
      label: 'Status',
      type: 'select',
      required: true,
      options: 'status_noticia',
      default: 'rascunho',
      col: 'col-md-4',
    },
    {
      name: 'publicado_em',
      label: 'Data de publicação',
      type: 'datetime',
      col: 'col-md-4',
      help: 'Vazio = agora, ao publicar.',
    },
    { name: 'destaque', label: 'Destacar no portal', type: 'boolean', col: 'col-md-4' },
    {
      name: 'autor_usuario_id',
      label: 'Autor (morador/funcionário)',
      type: 'ref',
      ref: ref.usuario,
      currentLabel: 'autor_usuario_nome',
      help: 'Assinatura exibida no portal. Vazio = “Administração do condomínio”.',
    },
    {
      name: 'slug',
      label: 'Endereço (slug)',
      maxlength: 160,
      help: 'Gerado a partir do título quando vazio.',
    },
    {
      name: 'imagem_arquivo_id',
      label: 'Imagem de capa',
      type: 'image',
      finalidade: 'noticia',
      previewKey: 'imagem_url',
      col: 'col-12',
    },
  ],
};

const eventos = {
  title: 'Eventos',
  singular: 'Evento',
  subtitle: 'Agenda de eventos e atividades do condomínio.',
  endpoint: '/eventos',
  defaultSort: 'inicio',
  defaultOrder: 'desc',
  titleOf: (row) => row.titulo,
  formSize: 'xl',
  columns: [
    {
      label: 'Evento',
      sort: 'titulo',
      render: (row) => thumbCell(row.imagem_url, row.titulo, row.zona_nome),
    },
    { label: 'Quando', sort: 'inicio', render: (row) => formatPeriodo(row.inicio, row.fim) },
    {
      label: 'Status',
      render: (row) =>
        el(
          'div',
          { class: 'd-flex gap-1 flex-wrap' },
          badge('status_evento', row.status),
          row.publico ? el('span', { class: 'badge badge-soft text-bg-light border', text: 'Público' }) : null
        ),
    },
    { label: 'Autor', render: authorCell },
  ],
  detailFields: [
    { label: 'Título', key: 'titulo' },
    { label: 'Local', key: 'zona_nome' },
    { label: 'Quando', render: (row) => formatPeriodo(row.inicio, row.fim) },
    { label: 'Status', render: (row) => badge('status_evento', row.status) },
    {
      label: 'Visibilidade',
      render: (row) =>
        el(
          'div',
          {},
          row.publico ? 'Público no portal' : 'Interno',
          row.publico ? el('div', {}, portalLink(`/eventos/${row.slug}`)) : null
        ),
    },
    { label: 'Descrição', key: 'descricao' },
  ],
  filters: [
    {
      name: 'quando',
      label: 'Período',
      options: [
        { value: 'futuros', text: 'Próximos' },
        { value: 'passados', text: 'Realizados' },
      ],
    },
    { name: 'zona_id', label: 'Local', ref: ref.zona },
    { name: 'status', label: 'Status', options: 'status_evento' },
  ],
  fields: [
    { name: 'titulo', label: 'Título', required: true, maxlength: 150, col: 'col-md-8' },
    {
      name: 'zona_id',
      label: 'Local / setor',
      type: 'ref',
      required: true,
      ref: ref.zona,
      currentLabel: 'zona_nome',
      col: 'col-md-4',
    },
    { name: 'inicio', label: 'Início', type: 'datetime', required: true, col: 'col-md-4' },
    { name: 'fim', label: 'Término', type: 'datetime', col: 'col-md-4' },
    {
      name: 'status',
      label: 'Status',
      type: 'select',
      options: 'status_evento',
      default: 'agendado',
      col: 'col-md-4',
    },
    {
      name: 'descricao',
      label: 'Descrição',
      type: 'textarea',
      required: true,
      maxlength: 10000,
      rows: 6,
      col: 'col-12',
    },
    { name: 'publico', label: 'Exibir no portal público', type: 'boolean', default: true },
    {
      name: 'autor_usuario_id',
      label: 'Organizador (morador/funcionário)',
      type: 'ref',
      ref: ref.usuario,
      currentLabel: 'autor_usuario_nome',
    },
    {
      name: 'imagem_arquivo_id',
      label: 'Imagem',
      type: 'image',
      finalidade: 'evento',
      previewKey: 'imagem_url',
      col: 'col-12',
    },
  ],
};

const enquetes = {
  title: 'Enquetes',
  singular: 'Enquete',
  feminine: true,
  subtitle: 'Consultas à comunidade com votação pelo portal e registro presencial pela administração.',
  endpoint: '/enquetes',
  defaultSort: 'inicio',
  defaultOrder: 'desc',
  titleOf: (row) => row.pergunta,
  formSize: 'xl',
  columns: [
    { label: 'Pergunta', sort: 'pergunta', render: (row) => main(row.pergunta, row.zona_nome) },
    { label: 'Período', sort: 'inicio', render: (row) => formatPeriodo(row.inicio, row.fim) },
    { label: 'Situação', render: (row) => badge('situacao_enquete', row.situacao) },
    {
      label: 'Votos',
      render: (row) =>
        main(
          formatNumber(row.total_votos),
          row.votos_portal ? `${formatNumber(row.votos_portal)} pelo portal` : null
        ),
    },
  ],
  detailFields: [
    { label: 'Pergunta', key: 'pergunta' },
    { label: 'Setor', key: 'zona_nome' },
    { label: 'Período', render: (row) => formatPeriodo(row.inicio, row.fim) },
    { label: 'Situação', render: (row) => badge('situacao_enquete', row.situacao) },
    { label: 'Público elegível', render: (row) => label('publico_elegivel', row.publico_elegivel) },
    {
      label: 'Participação',
      render: (row) =>
        `${formatNumber(row.total_votos)} votos · ${formatNumber(row.votos_portal)} pelo portal · ${formatNumber(row.total_votos - row.votos_portal)} pela administração`,
    },
    {
      label: 'Portal',
      render: (row) =>
        row.publica
          ? row.resultados_publicos
            ? 'Pública com resultados'
            : 'Pública sem resultados'
          : 'Interna',
    },
    { label: 'Autor', render: authorCell },
    { label: 'Descrição', key: 'descricao' },
  ],
  filters: [
    { name: 'situacao', label: 'Situação', options: 'situacao_enquete' },
    { name: 'zona_id', label: 'Setor', ref: ref.zona },
    { name: 'periodo_de', label: 'De', type: 'date' },
    { name: 'periodo_ate', label: 'Até', type: 'date' },
  ],
  fields: [
    { name: 'pergunta', label: 'Pergunta', required: true, maxlength: 200, col: 'col-12' },
    { name: 'descricao', label: 'Descrição', type: 'textarea', maxlength: 3000, rows: 3, col: 'col-12' },
    { name: 'inicio', label: 'Início', type: 'datetime', required: true, col: 'col-md-4' },
    { name: 'fim', label: 'Encerramento', type: 'datetime', required: true, col: 'col-md-4' },
    {
      name: 'status',
      label: 'Status',
      type: 'select',
      required: true,
      options: 'status_enquete',
      default: 'rascunho',
      col: 'col-md-4',
    },
    { name: 'zona_id', label: 'Setor relacionado', type: 'ref', ref: ref.zona, currentLabel: 'zona_nome' },
    {
      name: 'autor_usuario_id',
      label: 'Autor (morador/funcionário)',
      type: 'ref',
      ref: ref.usuario,
      currentLabel: 'autor_usuario_nome',
    },
    {
      name: 'publico_elegivel',
      label: 'Público elegível',
      type: 'select',
      options: [
        { value: 'todos', text: 'Moradores e colaboradores' },
        { value: 'moradores', text: 'Somente moradores' },
        { value: 'colaboradores', text: 'Somente colaboradores das empresas' },
      ],
      default: 'todos',
      showIf: () => state.condominio?.tipo === 'misto',
      help: 'Não pode ser alterado depois do primeiro voto.',
    },
    { name: 'publica', label: 'Exibir no portal', type: 'boolean', default: true },
    { name: 'resultados_publicos', label: 'Mostrar resultados no portal', type: 'boolean', default: true },
    {
      name: 'opcoes',
      label: 'Opções de resposta',
      type: 'options',
      col: 'col-12',
      help: 'De 2 a 10 opções. Não podem ser alteradas após o primeiro voto.',
    },
  ],
  detailSections: [
    { title: 'Resultado', render: enqueteResultadoSection },
    { title: 'Votos', render: enqueteVotosSection },
  ],
};

export const RESOURCE_PAGES = {
  moradores,
  funcionarios,
  colaboradores,
  visitas,
  zonas,
  residencias: unidadeConfig({
    title: 'Residências',
    singular: 'Residência',
    endpoint: '/residencias',
    subtitle: 'Apartamentos e unidades residenciais.',
    tipo: 'residencial',
  }),
  salas: unidadeConfig({
    title: 'Salas comerciais',
    singular: 'Sala',
    endpoint: '/salas',
    subtitle: 'Salas, lojas e escritórios disponíveis para empresas.',
    tipo: 'comercial',
  }),
  empresas,
  equipes,
  prestadores,
  servicos,
  chamados,
  agendamentos,
  alertas,
  noticias,
  eventos,
  enquetes,
};
