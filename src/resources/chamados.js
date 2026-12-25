import { z } from 'zod';
import { conflict, unprocessable } from '../utils/errors.js';
import {
  enumOf,
  id,
  optionalDateTime,
  optionalId,
  optionalText,
  requiredText,
  dateTime,
} from '../validators/common.js';
import { defineResource, enumFilter, idFilter, periodFilters, reference } from './shared.js';

export const STATUS_CHAMADO = { aberto: 1, em_andamento: 2, resolvido: 3, cancelado: 4 };
export const STATUS_CHAMADO_CODIGOS = Object.keys(STATUS_CHAMADO);
export const PRIORIDADES = ['baixa', 'media', 'alta'];
export const STATUS_AGENDAMENTO = ['agendado', 'confirmado', 'concluido', 'cancelado'];

export const TRANSICOES_CHAMADO = {
  aberto: ['em_andamento', 'resolvido', 'cancelado'],
  em_andamento: ['aberto', 'resolvido', 'cancelado'],
  resolvido: ['aberto'],
  cancelado: [],
};

const FINAL_STATUS_IDS = [STATUS_CHAMADO.resolvido, STATUS_CHAMADO.cancelado];

async function validateChamado(_db, _ctx, values, current) {
  if (current && FINAL_STATUS_IDS.includes(current.status_id)) {
    throw conflict('Chamados resolvidos ou cancelados não podem ser editados. Reabra o chamado antes.');
  }
  if (values.aberto_em && new Date(values.aberto_em).getTime() > Date.now() + 5 * 60 * 1000) {
    throw unprocessable('A data de abertura não pode estar no futuro.', [
      { campo: 'aberto_em', mensagem: 'Data futura.' },
    ]);
  }
}

async function afterSaveChamado(db, ctx, chamadoId, _virtual, current) {
  if (current) {
    return;
  }
  await db.query(
    `insert into chamado_historico (condominio_id, chamado_id, status_anterior_id, status_novo_id, observacao, admin_id)
     values ($1, $2, null, 1, 'Chamado registrado.', $3)`,
    [ctx.condominioId, chamadoId, ctx.admin.id]
  );
}

export const chamadosResource = defineResource({
  name: 'chamados',
  label: 'Chamado',
  table: 'chamados',
  alias: 'c',
  selectSql: `
    c.id, c.usuario_id, u.nome as solicitante_nome, c.servico_id, s.nome as servico_nome, c.unidade_id,
    un.identificador as unidade_identificador, c.prestador_id, p.nome as prestador_nome, c.titulo, c.descricao,
    c.prioridade, c.status_id, sc.codigo as status_codigo, sc.nome as status_nome, c.aberto_em, c.fechado_em,
    s.responsavel_usuario_id, r.nome as responsavel_nome, eq.nome as equipe_nome, c.ativo, c.criado_em, c.atualizado_em,
    (select count(*)::int from agendamentos a where a.chamado_id = c.id and a.ativo) as agendamentos_total`,
  fromSql: `chamados c
    join usuarios u on u.condominio_id = c.condominio_id and u.id = c.usuario_id
    join servicos s on s.condominio_id = c.condominio_id and s.id = c.servico_id
    join status_chamado sc on sc.id = c.status_id
    left join unidades un on un.condominio_id = c.condominio_id and un.id = c.unidade_id
    left join prestadores p on p.condominio_id = c.condominio_id and p.id = c.prestador_id
    left join usuarios r on r.condominio_id = s.condominio_id and r.id = s.responsavel_usuario_id
    left join equipes eq on eq.condominio_id = s.condominio_id and eq.id = s.equipe_id`,
  createSchema: z.strictObject({
    usuario_id: id,
    servico_id: id,
    unidade_id: optionalId,
    prestador_id: optionalId,
    titulo: requiredText(120, 5),
    descricao: requiredText(5000, 10),
    prioridade: enumOf(PRIORIDADES).optional(),
    aberto_em: optionalDateTime,
  }),
  prepareCreate: (_db, _ctx, values) => {
    const result = { ...values };
    if (!result.aberto_em) {
      delete result.aberto_em;
    }
    return result;
  },
  references: {
    usuario_id: reference.usuario('Solicitante'),
    servico_id: reference.servico(),
    unidade_id: reference.unidade(),
    prestador_id: reference.prestador(),
  },
  searchColumns: ['c.titulo', 'c.descricao', 'u.nome', 's.nome', 'un.identificador'],
  sortColumns: {
    aberto_em: 'c.aberto_em',
    titulo: 'c.titulo',
    prioridade: `array_position(array['alta','media','baixa']::text[], c.prioridade::text)`,
    status: 'sc.ordem',
    fechado_em: 'c.fechado_em',
  },
  defaultSort: 'aberto_em',
  defaultOrder: 'desc',
  filters: {
    ...periodFilters('c.aberto_em'),
    status: { schema: enumOf(STATUS_CHAMADO_CODIGOS), where: (p) => `sc.codigo = ${p}` },
    servico_id: idFilter('c.servico_id'),
    usuario_id: idFilter('c.usuario_id'),
    unidade_id: idFilter('c.unidade_id'),
    prestador_id: idFilter('c.prestador_id'),
    prioridade: enumFilter('c.prioridade', PRIORIDADES),
  },
  validate: validateChamado,
  afterSave: afterSaveChamado,
  beforeInactivate: (db, ctx, current) =>
    db.query('update agendamentos set ativo = false where condominio_id = $1 and chamado_id = $2 and ativo', [
      ctx.condominioId,
      current.id,
    ]),
});

async function validateAgendamento(db, ctx, values, current) {
  if (values.fim && new Date(values.fim) <= new Date(values.inicio)) {
    throw unprocessable('O término deve ser posterior ao início.', [
      { campo: 'fim', mensagem: 'Término inválido.' },
    ]);
  }
  const chamadoChanged = !current || current.chamado_id !== values.chamado_id;
  const activeStatus = ['agendado', 'confirmado'].includes(values.status ?? 'agendado');
  if (chamadoChanged && activeStatus) {
    const { rows } = await db.query('select status_id from chamados where condominio_id = $1 and id = $2', [
      ctx.condominioId,
      values.chamado_id,
    ]);
    if (rows[0] && FINAL_STATUS_IDS.includes(rows[0].status_id)) {
      throw unprocessable('Não é possível agendar atendimento para chamado resolvido ou cancelado.', [
        { campo: 'chamado_id', mensagem: 'Chamado finalizado.' },
      ]);
    }
  }
}

export const agendamentosResource = defineResource({
  name: 'agendamentos',
  label: 'Agendamento',
  table: 'agendamentos',
  alias: 'a',
  selectSql: `
    a.id, a.chamado_id, c.titulo as chamado_titulo, sc.codigo as chamado_status, c.servico_id, s.nome as servico_nome,
    c.usuario_id as solicitante_id, u.nome as solicitante_nome, un.identificador as unidade_identificador,
    s.responsavel_usuario_id, r.nome as responsavel_nome, eq.nome as equipe_nome, p.nome as prestador_nome,
    a.inicio, a.fim, a.status, a.observacoes, a.ativo, a.criado_em, a.atualizado_em`,
  fromSql: `agendamentos a
    join chamados c on c.condominio_id = a.condominio_id and c.id = a.chamado_id
    join status_chamado sc on sc.id = c.status_id
    join servicos s on s.condominio_id = c.condominio_id and s.id = c.servico_id
    join usuarios u on u.condominio_id = c.condominio_id and u.id = c.usuario_id
    left join unidades un on un.condominio_id = c.condominio_id and un.id = c.unidade_id
    left join usuarios r on r.condominio_id = s.condominio_id and r.id = s.responsavel_usuario_id
    left join equipes eq on eq.condominio_id = s.condominio_id and eq.id = s.equipe_id
    left join prestadores p on p.condominio_id = c.condominio_id and p.id = c.prestador_id`,
  createSchema: z.strictObject({
    chamado_id: id,
    inicio: dateTime,
    fim: optionalDateTime,
    status: enumOf(STATUS_AGENDAMENTO).optional(),
    observacoes: optionalText(2000),
  }),
  references: { chamado_id: reference.chamado() },
  searchColumns: ['c.titulo', 's.nome', 'u.nome', 'a.observacoes', 'p.nome'],
  sortColumns: { inicio: 'a.inicio', status: 'a.status', servico: 's.nome' },
  defaultSort: 'inicio',
  filters: {
    ...periodFilters('a.inicio'),
    servico_id: idFilter('c.servico_id'),
    chamado_id: idFilter('a.chamado_id'),
    status: enumFilter('a.status', STATUS_AGENDAMENTO),
    responsavel_usuario_id: idFilter('s.responsavel_usuario_id'),
  },
  validate: validateAgendamento,
});

export const TIPOS_ALERTA = [
  'acao_administrativa',
  'mudanca_morador',
  'alteracao_zona',
  'seguranca',
  'manutencao',
  'comunicado',
  'outro',
];
export const STATUS_ALERTA = ['pendente', 'lido', 'resolvido'];

export const alertasResource = defineResource({
  name: 'alertas',
  label: 'Alerta',
  table: 'alertas',
  alias: 'al',
  selectSql: `
    al.id, al.tipo, al.descricao, al.prioridade, al.status, al.usuario_id, u.nome as usuario_nome, u.cargo as usuario_cargo,
    al.unidade_id, un.identificador as unidade_identificador, al.chamado_id, c.titulo as chamado_titulo,
    al.zona_id, z.nome as zona_nome, al.ocorrido_em, al.criado_por_admin_id, adm.nome as criado_por_nome,
    al.ativo, al.criado_em, al.atualizado_em`,
  fromSql: `alertas al
    left join usuarios u on u.condominio_id = al.condominio_id and u.id = al.usuario_id
    left join unidades un on un.condominio_id = al.condominio_id and un.id = al.unidade_id
    left join chamados c on c.condominio_id = al.condominio_id and c.id = al.chamado_id
    left join zonas z on z.condominio_id = al.condominio_id and z.id = al.zona_id
    left join administradores adm on adm.id = al.criado_por_admin_id`,
  createSchema: z.strictObject({
    tipo: enumOf(TIPOS_ALERTA),
    descricao: requiredText(3000, 5),
    prioridade: enumOf(PRIORIDADES),
    status: enumOf(STATUS_ALERTA).optional(),
    usuario_id: optionalId,
    unidade_id: optionalId,
    chamado_id: optionalId,
    zona_id: optionalId,
    ocorrido_em: optionalDateTime,
  }),
  prepareCreate: (_db, ctx, values) => {
    const result = { ...values, criado_por_admin_id: ctx.admin.id };
    if (!result.ocorrido_em) {
      delete result.ocorrido_em;
    }
    return result;
  },
  references: {
    usuario_id: reference.usuario(),
    unidade_id: reference.unidade(),
    chamado_id: reference.chamado(),
    zona_id: reference.zona('Setor'),
  },
  searchColumns: ['al.descricao', 'u.nome', 'z.nome', 'un.identificador', 'c.titulo'],
  sortColumns: {
    ocorrido_em: 'al.ocorrido_em',
    prioridade: `array_position(array['alta','media','baixa']::text[], al.prioridade::text)`,
    status: 'al.status',
    tipo: 'al.tipo',
  },
  defaultSort: 'ocorrido_em',
  defaultOrder: 'desc',
  filters: {
    ...periodFilters('al.ocorrido_em'),
    prioridade: enumFilter('al.prioridade', PRIORIDADES),
    status: enumFilter('al.status', STATUS_ALERTA),
    tipo: enumFilter('al.tipo', TIPOS_ALERTA),
    zona_id: idFilter('al.zona_id'),
    usuario_id: idFilter('al.usuario_id'),
    unidade_id: idFilter('al.unidade_id'),
  },
});
