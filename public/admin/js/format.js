export const TIME_ZONE = 'America/Sao_Paulo';

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  dateStyle: 'short',
  timeStyle: 'short',
});
const dateFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone: TIME_ZONE, dateStyle: 'short' });
const timeFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});
const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const numberFormatter = new Intl.NumberFormat('pt-BR');

export function formatDateTime(value) {
  return value ? dateTimeFormatter.format(new Date(value)) : '—';
}

export function formatDate(value) {
  if (!value) {
    return '—';
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-');
    return `${day}/${month}/${year}`;
  }
  return dateFormatter.format(new Date(value));
}

export function formatTime(value) {
  return value ? timeFormatter.format(new Date(value)) : '';
}

export function formatNumber(value) {
  return numberFormatter.format(Number(value ?? 0));
}

function zonedParts(value) {
  const parts = Object.fromEntries(
    partsFormatter.formatToParts(new Date(value)).map((part) => [part.type, part.value])
  );
  return parts;
}

export function toLocalInput(value) {
  if (!value) {
    return '';
  }
  const parts = zonedParts(value);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function todayLocal() {
  const parts = zonedParts(new Date());
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function nowLocalInput() {
  return toLocalInput(new Date());
}

export function addDaysIso(isoDate, days) {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function localDateKey(value) {
  const parts = zonedParts(value);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export const LABELS = {
  tipo_condominio: { residencial: 'Residencial', empresarial: 'Empresarial', misto: 'Misto' },
  prioridade: { baixa: 'Baixa', media: 'Média', alta: 'Alta' },
  status_chamado: {
    aberto: 'Aberto',
    em_andamento: 'Em andamento',
    resolvido: 'Resolvido',
    cancelado: 'Cancelado',
  },
  status_agendamento: {
    agendado: 'Agendado',
    confirmado: 'Confirmado',
    concluido: 'Concluído',
    cancelado: 'Cancelado',
  },
  status_alerta: { pendente: 'Pendente', lido: 'Lido', resolvido: 'Resolvido' },
  tipo_alerta: {
    acao_administrativa: 'Ação administrativa',
    mudanca_morador: 'Mudança de morador',
    alteracao_zona: 'Alteração de zona',
    seguranca: 'Segurança',
    manutencao: 'Manutenção',
    comunicado: 'Comunicado',
    outro: 'Outro',
  },
  status_ocupacao: { disponivel: 'Disponível', ocupada: 'Ocupada', manutencao: 'Manutenção' },
  tipo_unidade: { residencial: 'Residencial', comercial: 'Comercial' },
  tipo_visita: {
    pessoal: 'Pessoal',
    empresarial: 'Empresarial',
    prestador: 'Prestador de serviço',
    entrega: 'Entrega',
  },
  categoria_noticia: {
    comunicado: 'Comunicado',
    manutencao: 'Manutenção',
    seguranca: 'Segurança',
    eventos: 'Eventos',
    financeiro: 'Financeiro',
    comunidade: 'Comunidade',
    sustentabilidade: 'Sustentabilidade',
    negocios: 'Negócios',
  },
  status_noticia: { rascunho: 'Rascunho', publicado: 'Publicado' },
  status_evento: { agendado: 'Agendado', cancelado: 'Cancelado' },
  status_enquete: { rascunho: 'Rascunho', publicada: 'Publicada' },
  situacao_enquete: { rascunho: 'Rascunho', agendada: 'Agendada', aberta: 'Aberta', encerrada: 'Encerrada' },
  portal_acesso: { ativo: 'Ativo', desativado: 'Desativado', sem_acesso: 'Sem acesso' },
  publico_elegivel: {
    todos: 'Moradores e colaboradores',
    moradores: 'Somente moradores',
    colaboradores: 'Somente colaboradores',
  },
  tipo_pessoa: { PF: 'Pessoa física', PJ: 'Pessoa jurídica' },
  vinculo: {
    proprietario: 'Proprietário',
    inquilino: 'Inquilino',
    dependente: 'Dependente',
    responsavel: 'Responsável',
  },
  papel: { plataforma: 'Administrador geral', condominio: 'Síndico / administrador' },
  acao: {
    criar: 'Criação',
    atualizar: 'Atualização',
    inativar: 'Inativação',
    reativar: 'Reativação',
    vincular: 'Vínculo',
    desvincular: 'Desvínculo',
    status: 'Status',
    votar: 'Voto',
    upload: 'Upload',
    remover_arquivo: 'Remoção de arquivo',
  },
};

export function label(group, value) {
  return LABELS[group]?.[value] ?? value ?? '—';
}

export function options(group) {
  return Object.entries(LABELS[group]).map(([value, text]) => ({ value, text }));
}

export const TONES = {
  prioridade: { baixa: 'secondary', media: 'warning', alta: 'danger' },
  status_chamado: { aberto: 'info', em_andamento: 'warning', resolvido: 'success', cancelado: 'secondary' },
  status_agendamento: {
    agendado: 'warning',
    confirmado: 'info',
    concluido: 'success',
    cancelado: 'secondary',
  },
  status_alerta: { pendente: 'danger', lido: 'warning', resolvido: 'success' },
  tipo_alerta: {
    seguranca: 'danger',
    manutencao: 'warning',
    comunicado: 'info',
    acao_administrativa: 'primary',
    mudanca_morador: 'info',
    alteracao_zona: 'secondary',
    outro: 'secondary',
  },
  status_ocupacao: { disponivel: 'success', ocupada: 'info', manutencao: 'warning' },
  status_noticia: { rascunho: 'secondary', publicado: 'success' },
  status_evento: { agendado: 'info', cancelado: 'secondary' },
  situacao_enquete: { rascunho: 'secondary', agendada: 'info', aberta: 'success', encerrada: 'dark' },
  portal_acesso: { ativo: 'success', desativado: 'warning', sem_acesso: 'secondary' },
};
