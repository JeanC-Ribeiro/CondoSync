import { api, downloadFile } from '../api.js';
import { el, icon, setChildren } from '../dom.js';
import { addDaysIso, todayLocal } from '../format.js';
import { buildForm } from '../forms.js';
import { supportsBusiness, supportsResidential, tenantPath, unitTerms } from '../state.js';
import { pageHeader, setBusy, toast, toastError } from '../ui.js';

const periodFields = () => [
  { name: 'periodo_de', label: 'De', type: 'date', default: addDaysIso(todayLocal(), -29), col: 'col-6' },
  { name: 'periodo_ate', label: 'Até', type: 'date', default: todayLocal(), col: 'col-6' },
];

const resolveText = (value) => (typeof value === 'function' ? value() : value);

const REPORTS = [
  {
    nome: 'visitas-por-unidade',
    titulo: () => `Visitas por ${unitTerms().singular.toLowerCase()}`,
    descricao: () =>
      `Visitas agrupadas por ${unitTerms().singular.toLowerCase()} com documentos mascarados e totais do período.`,
    iconName: 'person-walking',
    tone: 'teal',
    fields: () => [
      ...periodFields(),
      {
        name: 'unidade_id',
        label: 'Unidade (opcional)',
        type: 'ref',
        ref: {
          endpoint: '/unidades',
          params: { sort: 'identificador' },
          label: (row) => `${row.identificador} — ${row.zona_nome}`,
        },
        col: 'col-12',
      },
    ],
  },
  {
    nome: 'agenda-semanal',
    titulo: 'Agenda semanal',
    descricao: 'Agendamentos da semana com serviço, horário, responsável e status.',
    iconName: 'calendar-week',
    tone: 'violet',
    fields: () => [
      { name: 'semana', label: 'Semana de referência', type: 'date', default: todayLocal(), col: 'col-6' },
      {
        name: 'servico_id',
        label: 'Serviço (opcional)',
        type: 'ref',
        ref: { endpoint: '/servicos', params: { sort: 'nome' } },
        col: 'col-6',
      },
    ],
  },
  {
    nome: 'atividades-administrativas',
    titulo: 'Atividades administrativas',
    descricao: 'Alertas, chamados e ações administrativas por setor e por funcionário.',
    iconName: 'clipboard-data',
    tone: 'navy',
    fields: () => [
      ...periodFields(),
      {
        name: 'zona_id',
        label: 'Setor (opcional)',
        type: 'ref',
        ref: { endpoint: '/zonas', params: { sort: 'nome' } },
        col: 'col-12',
      },
    ],
  },
  {
    nome: 'enquete-resultados',
    titulo: 'Resultado de enquetes',
    descricao:
      'Votos consolidados por opção, com percentuais e participação pelo portal e pela administração.',
    iconName: 'bar-chart-line',
    tone: 'amber',
    fields: () => [
      {
        name: 'enquete_id',
        label: 'Enquete',
        type: 'ref',
        required: true,
        ref: {
          endpoint: '/enquetes',
          params: { sort: 'inicio', order: 'desc' },
          label: (row) => row.pergunta,
        },
        col: 'col-12',
      },
    ],
  },
  {
    nome: 'moradores-por-unidade',
    titulo: 'Moradores por unidade',
    descricao: 'Relação de residências com moradores vinculados e contatos.',
    iconName: 'house-door',
    tone: 'teal',
    when: supportsResidential,
    fields: () => [],
  },
  {
    nome: 'empresas',
    titulo: 'Empresas e salas',
    descricao: 'Empresas instaladas, salas ocupadas e colaboradores.',
    iconName: 'buildings',
    tone: 'navy',
    when: supportsBusiness,
    fields: () => [],
  },
  {
    nome: 'chamados-periodo',
    titulo: 'Chamados por período',
    descricao: 'Chamados abertos no período, com status, prioridade e serviço.',
    iconName: 'tools',
    tone: 'coral',
    fields: periodFields,
  },
  {
    nome: 'servicos-realizados',
    titulo: 'Serviços realizados',
    descricao: 'Chamados resolvidos e agendamentos concluídos por serviço.',
    iconName: 'check2-circle',
    tone: 'teal',
    fields: periodFields,
  },
  {
    nome: 'ocupacao-unidades',
    titulo: () => `Ocupação das ${unitTerms().pluralLower}`,
    descricao: () => `Situação de ocupação por zona e tipo de ${unitTerms().singular.toLowerCase()}.`,
    iconName: 'grid-3x3-gap',
    tone: 'violet',
    fields: () => [],
  },
];

function reportCard(report) {
  const { form, readValues, showErrors } = buildForm(report.fields());
  const submit = el(
    'button',
    { type: 'submit', class: 'btn btn-primary w-100 mt-3' },
    el('span', { class: 'spinner-border spinner-border-sm me-2 d-none', 'aria-hidden': 'true' }),
    icon('download', 'me-1'),
    'Gerar PDF'
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setBusy(submit, true);
    try {
      await downloadFile(tenantPath(`/relatorios/${report.nome}.pdf`), readValues(), `${report.nome}.pdf`);
      toast('Relatório gerado.');
    } catch (error) {
      showErrors(error.details);
      toastError(error);
    } finally {
      setBusy(submit, false);
    }
  });
  return el(
    'div',
    { class: 'col-xl-4 col-md-6' },
    el(
      'section',
      { class: 'surface report-card p-3' },
      el('span', { class: `report-icon tone-${report.tone}` }, icon(report.iconName)),
      el('h2', { class: 'h6 fw-bold mb-1', text: resolveText(report.titulo) }),
      el('p', { class: 'small text-body-secondary', text: resolveText(report.descricao) }),
      el('div', { class: 'mt-auto' }, form, submit)
    )
  );
}

export async function renderRelatoriosPage(container, { signal }) {
  const available = new Set(
    (
      await api
        .get(tenantPath('/relatorios'), undefined, { signal })
        .catch(() => ({ data: REPORTS.map((report) => ({ nome: report.nome })) }))
    ).data.map((item) => item.nome)
  );
  if (signal.aborted) return;
  const cards = REPORTS.filter((report) => available.has(report.nome) && (!report.when || report.when())).map(
    reportCard
  );
  setChildren(
    container,
    pageHeader('Relatórios', 'Relatórios em PDF gerados no servidor com os dados do condomínio selecionado.'),
    el('div', { class: 'row g-3' }, cards)
  );
}
