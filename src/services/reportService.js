import { pool } from '../config/database.js';
import {
  addDays,
  formatDateBR,
  formatDateTimeBR,
  formatTimeBR,
  formatWeekdayBR,
  startOfWeek,
  todayInAppZone,
} from '../utils/dates.js';
import { badRequest } from '../utils/errors.js';
import { atividadesPorSetor, enqueteResultados, resolvePeriod } from './chartService.js';
import {
  barList,
  createReport,
  finalizeReport,
  keyValues,
  paragraph,
  sectionTitle,
  table,
} from './pdf/pdfDocument.js';

const LOCAL_DATE = (column) => `(${column} at time zone 'America/Sao_Paulo')::date`;

const PRIORIDADE_LABEL = { baixa: 'Baixa', media: 'Média', alta: 'Alta' };
const STATUS_AGENDAMENTO_LABEL = {
  agendado: 'Agendado',
  confirmado: 'Confirmado',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
};
const OCUPACAO_LABEL = { ocupada: 'Ocupada', disponivel: 'Disponível', manutencao: 'Manutenção' };
const ALERTA_LABEL = {
  acao_administrativa: 'Ação administrativa',
  mudanca_morador: 'Mudança de morador',
  alteracao_zona: 'Alteração de zona',
  seguranca: 'Segurança',
  manutencao: 'Manutenção',
  comunicado: 'Comunicado',
  outro: 'Outro',
};

function maskDocument(value) {
  const text = String(value ?? '');
  if (text.length <= 4) {
    return '***';
  }
  return `${'*'.repeat(Math.max(3, text.length - 4))}${text.slice(-4)}`;
}

function optionalId(raw, label) {
  if (raw === undefined || raw === '') {
    return null;
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw badRequest(`${label} inválido.`);
  }
  return value;
}

function groupBy(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const groupKey = row[key];
    if (!groups.has(groupKey)) {
      groups.set(groupKey, []);
    }
    groups.get(groupKey).push(row);
  }
  return groups;
}

async function visitasPorUnidade(condominio, query) {
  const periodo = resolvePeriod(query, 30);
  const unidadeId = optionalId(query.unidade_id, 'Unidade');
  const { rows } = await pool.query(
    `select v.id, v.visitante_nome, v.visitante_documento, v.tipo, v.motivo, v.entrada_em, v.saida_em,
            un.id as unidade_id, un.identificador, z.nome as zona_nome
       from visitas v
       join unidades un on un.condominio_id = v.condominio_id and un.id = v.unidade_id
       join zonas z on z.id = un.zona_id
      where v.condominio_id = $1 and v.ativo and ${LOCAL_DATE('v.entrada_em')} between $2::date and $3::date
        and ($4::bigint is null or v.unidade_id = $4)
      order by z.nome, un.identificador collate ordenacao_natural, v.entrada_em`,
    [condominio.id, periodo.de, periodo.ate, unidadeId]
  );
  const { doc, width } = createReport({ title: 'Relatório de visitas por unidade', condominio, periodo });
  const grupos = groupBy(rows, 'unidade_id');
  keyValues(
    doc,
    [
      ['Total de visitas', rows.length],
      ['Unidades visitadas', grupos.size],
      ['Visitantes presentes', rows.filter((row) => !row.saida_em).length],
    ],
    width
  );
  if (rows.length === 0) {
    paragraph(doc, 'Nenhuma visita registrada no período selecionado.', { muted: true });
  }
  for (const visitas of grupos.values()) {
    sectionTitle(
      doc,
      `${visitas[0].identificador} — ${visitas[0].zona_nome} (${visitas.length} visita${visitas.length > 1 ? 's' : ''})`
    );
    table(doc, {
      width,
      rows: visitas,
      columns: [
        { label: 'Visitante', weight: 2.2, value: (row) => row.visitante_nome },
        { label: 'Documento', weight: 1.3, value: (row) => maskDocument(row.visitante_documento) },
        { label: 'Tipo', weight: 1, value: (row) => row.tipo },
        { label: 'Entrada', weight: 1.5, value: (row) => formatDateTimeBR(row.entrada_em) },
        {
          label: 'Saída',
          weight: 1.5,
          value: (row) => (row.saida_em ? formatDateTimeBR(row.saida_em) : 'Presente'),
        },
      ],
    });
  }
  return doc;
}

async function agendaSemanal(condominio, query) {
  const reference =
    query.semana && /^\d{4}-\d{2}-\d{2}$/.test(query.semana) ? query.semana : todayInAppZone();
  const inicio = startOfWeek(reference);
  const fim = addDays(inicio, 6);
  const servicoId = optionalId(query.servico_id, 'Serviço');
  const { rows } = await pool.query(
    `select a.id, a.inicio, a.fim, a.status, a.observacoes, c.titulo, s.nome as servico_nome, u.nome as solicitante_nome,
            un.identificador as unidade_identificador, r.nome as responsavel_nome, p.nome as prestador_nome,
            ${LOCAL_DATE('a.inicio')}::text as dia
       from agendamentos a
       join chamados c on c.condominio_id = a.condominio_id and c.id = a.chamado_id
       join servicos s on s.condominio_id = c.condominio_id and s.id = c.servico_id
       join usuarios u on u.condominio_id = c.condominio_id and u.id = c.usuario_id
       left join unidades un on un.condominio_id = c.condominio_id and un.id = c.unidade_id
       left join usuarios r on r.condominio_id = s.condominio_id and r.id = s.responsavel_usuario_id
       left join prestadores p on p.condominio_id = c.condominio_id and p.id = c.prestador_id
      where a.condominio_id = $1 and a.ativo and ${LOCAL_DATE('a.inicio')} between $2::date and $3::date
        and ($4::bigint is null or c.servico_id = $4)
      order by a.inicio`,
    [condominio.id, inicio, fim, servicoId]
  );
  const { doc, width } = createReport({
    title: 'Agenda semanal de atendimentos',
    condominio,
    periodo: { de: inicio, ate: fim },
  });
  keyValues(
    doc,
    [
      ['Agendamentos', rows.length],
      ['Confirmados', rows.filter((row) => row.status === 'confirmado').length],
      ['Concluídos', rows.filter((row) => row.status === 'concluido').length],
      ['Cancelados', rows.filter((row) => row.status === 'cancelado').length],
    ],
    width
  );
  const porDia = groupBy(rows, 'dia');
  for (let offset = 0; offset < 7; offset += 1) {
    const dia = addDays(inicio, offset);
    const itens = porDia.get(dia) ?? [];
    const weekday = formatWeekdayBR(`${dia}T12:00:00Z`);
    sectionTitle(doc, `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${formatDateBR(dia)}`);
    table(doc, {
      width,
      rows: itens,
      emptyMessage: 'Sem atendimentos agendados.',
      columns: [
        {
          label: 'Horário',
          weight: 0.9,
          value: (row) => `${formatTimeBR(row.inicio)}${row.fim ? `–${formatTimeBR(row.fim)}` : ''}`,
        },
        { label: 'Serviço', weight: 1.4, value: (row) => row.servico_nome },
        { label: 'Chamado', weight: 2, value: (row) => row.titulo },
        {
          label: 'Solicitante / unidade',
          weight: 1.7,
          value: (row) =>
            `${row.solicitante_nome}${row.unidade_identificador ? ` (${row.unidade_identificador})` : ''}`,
        },
        {
          label: 'Responsável',
          weight: 1.4,
          value: (row) => row.prestador_nome ?? row.responsavel_nome ?? '—',
        },
        { label: 'Status', weight: 0.9, value: (row) => STATUS_AGENDAMENTO_LABEL[row.status] },
      ],
    });
  }
  return doc;
}

async function atividadesAdministrativas(condominio, query) {
  const periodo = resolvePeriod(query, 30);
  const zonaId = optionalId(query.zona_id, 'Setor');
  const [setores, alertas, acoes] = await Promise.all([
    atividadesPorSetor(condominio.id, periodo),
    pool.query(
      `select al.tipo, al.descricao, al.prioridade, al.status, al.ocorrido_em, z.nome as zona_nome, u.nome as usuario_nome
         from alertas al
         left join zonas z on z.condominio_id = al.condominio_id and z.id = al.zona_id
         left join usuarios u on u.condominio_id = al.condominio_id and u.id = al.usuario_id
        where al.condominio_id = $1 and al.ativo and ${LOCAL_DATE('al.ocorrido_em')} between $2::date and $3::date
          and ($4::bigint is null or al.zona_id = $4)
        order by al.ocorrido_em desc`,
      [condominio.id, periodo.de, periodo.ate, zonaId]
    ),
    pool.query(
      `select au.entidade, au.acao, count(*)::int as total
         from auditoria au
        where au.condominio_id = $1 and ${LOCAL_DATE('au.criado_em')} between $2::date and $3::date
        group by au.entidade, au.acao order by total desc limit 30`,
      [condominio.id, periodo.de, periodo.ate]
    ),
  ]);
  const setoresFiltrados = zonaId ? setores.filter((setor) => setor.id === zonaId) : setores;
  const { doc, width } = createReport({
    title: 'Relatório de atividades administrativas',
    condominio,
    periodo,
  });
  keyValues(
    doc,
    [
      ['Alertas', alertas.rows.length],
      ['Alta prioridade', alertas.rows.filter((row) => row.prioridade === 'alta').length],
      ['Pendentes', alertas.rows.filter((row) => row.status === 'pendente').length],
      ['Ações registradas', acoes.rows.reduce((sum, row) => sum + row.total, 0)],
    ],
    width
  );
  sectionTitle(doc, 'Atividades por setor (alertas + chamados)');
  if (setoresFiltrados.length === 0) {
    paragraph(doc, 'Nenhum setor administrativo cadastrado.', { muted: true });
  } else {
    barList(doc, { items: setoresFiltrados, width, label: (item) => item.nome, value: (item) => item.total });
  }
  sectionTitle(doc, 'Alertas e notificações');
  table(doc, {
    width,
    rows: alertas.rows,
    columns: [
      { label: 'Data', weight: 1.2, value: (row) => formatDateTimeBR(row.ocorrido_em) },
      { label: 'Tipo', weight: 1.3, value: (row) => ALERTA_LABEL[row.tipo] },
      { label: 'Descrição', weight: 3, value: (row) => row.descricao },
      { label: 'Setor', weight: 1.2, value: (row) => row.zona_nome ?? '—' },
      { label: 'Prioridade', weight: 0.9, value: (row) => PRIORIDADE_LABEL[row.prioridade] },
      { label: 'Status', weight: 0.9, value: (row) => row.status },
    ],
  });
  sectionTitle(doc, 'Registro de ações no sistema');
  table(doc, {
    width,
    rows: acoes.rows,
    columns: [
      { label: 'Entidade', weight: 2, value: (row) => row.entidade },
      { label: 'Ação', weight: 1.5, value: (row) => row.acao },
      { label: 'Quantidade', weight: 1, align: 'right', value: (row) => row.total },
    ],
  });
  return doc;
}

async function enqueteResultadosReport(condominio, query) {
  const enqueteId = optionalId(query.enquete_id, 'Enquete');
  if (!enqueteId) {
    throw badRequest('Informe enquete_id.');
  }
  const resultado = await enqueteResultados(condominio.id, enqueteId);
  const { doc, width } = createReport({
    title: 'Resultado consolidado da enquete',
    condominio,
    subtitle: `Votação de ${formatDateTimeBR(resultado.inicio)} a ${formatDateTimeBR(resultado.fim)}`,
  });
  sectionTitle(doc, resultado.pergunta);
  keyValues(
    doc,
    [
      ['Total de votos', resultado.total_votos],
      ['Votos pelo portal', resultado.votos_portal],
      ['Votos registrados pela administração', resultado.votos_administrativos],
      ['Opções', resultado.opcoes.length],
      [
        'Situação',
        resultado.status === 'rascunho'
          ? 'Rascunho'
          : new Date(resultado.fim) < new Date()
            ? 'Encerrada'
            : 'Em andamento',
      ],
    ],
    width
  );
  barList(doc, { items: resultado.opcoes, width, label: (item) => item.texto, value: (item) => item.votos });
  table(doc, {
    width,
    rows: resultado.opcoes,
    columns: [
      { label: 'Opção', weight: 3, value: (row) => row.texto },
      { label: 'Votos', weight: 1, align: 'right', value: (row) => row.votos },
      {
        label: 'Percentual',
        weight: 1,
        align: 'right',
        value: (row) =>
          `${resultado.total_votos ? ((row.votos / resultado.total_votos) * 100).toFixed(1).replace('.', ',') : '0,0'}%`,
      },
    ],
  });
  paragraph(
    doc,
    'Inclui votos registrados pela administração e votos secretos do portal de moradores e colaboradores; cada pessoa é contada uma única vez. Nenhuma escolha individual é identificada neste relatório.',
    { muted: true }
  );
  return doc;
}

async function moradoresPorUnidade(condominio) {
  const { rows } = await pool.query(
    `select un.id, un.identificador, un.status_ocupacao, z.nome as zona_nome, u.nome, uu.vinculo, uu.principal, u.telefone
       from unidades un
       join zonas z on z.id = un.zona_id
       left join unidade_usuarios uu on uu.unidade_id = un.id and uu.ativo
       left join usuarios u on u.id = uu.usuario_id and u.ativo
      where un.condominio_id = $1 and un.ativo and un.tipo = 'residencial'
      order by z.nome, un.identificador collate ordenacao_natural, uu.principal desc nulls last, u.nome`,
    [condominio.id]
  );
  const { doc, width } = createReport({ title: 'Moradores por unidade', condominio });
  const unidades = groupBy(rows, 'id');
  keyValues(
    doc,
    [
      ['Unidades residenciais', unidades.size],
      ['Moradores vinculados', rows.filter((row) => row.nome).length],
      ['Unidades sem moradores', [...unidades.values()].filter((items) => !items[0].nome).length],
    ],
    width
  );
  table(doc, {
    width,
    rows,
    columns: [
      { label: 'Zona', weight: 1.3, value: (row) => row.zona_nome },
      { label: 'Unidade', weight: 1, value: (row) => row.identificador },
      { label: 'Morador', weight: 2.2, value: (row) => row.nome ?? 'Sem moradores' },
      {
        label: 'Vínculo',
        weight: 1,
        value: (row) => (row.vinculo ? `${row.vinculo}${row.principal ? ' (principal)' : ''}` : '—'),
      },
      { label: 'Ocupação', weight: 1, value: (row) => OCUPACAO_LABEL[row.status_ocupacao] },
    ],
  });
  return doc;
}

async function empresasReport(condominio) {
  const { rows } = await pool.query(
    `select coalesce(e.nome_fantasia, e.razao_social) as nome, e.razao_social, e.documento, e.ramo, r.nome as responsavel_nome,
            (select count(*)::int from empresa_usuarios eu where eu.empresa_id = e.id and eu.ativo) as colaboradores,
            (select string_agg(un.identificador, ', ' order by un.identificador collate ordenacao_natural)
               from empresa_unidades eun join unidades un on un.id = eun.unidade_id
              where eun.empresa_id = e.id and eun.ativo) as salas
       from empresas e left join usuarios r on r.id = e.responsavel_usuario_id
      where e.condominio_id = $1 and e.ativo order by nome`,
    [condominio.id]
  );
  const { doc, width } = createReport({ title: 'Empresas do condomínio', condominio });
  keyValues(
    doc,
    [
      ['Empresas ativas', rows.length],
      ['Colaboradores', rows.reduce((sum, row) => sum + row.colaboradores, 0)],
    ],
    width
  );
  table(doc, {
    width,
    rows,
    columns: [
      { label: 'Empresa', weight: 2, value: (row) => row.nome },
      { label: 'CNPJ', weight: 1.5, value: (row) => row.documento ?? '—' },
      { label: 'Ramo', weight: 1.3, value: (row) => row.ramo ?? '—' },
      { label: 'Salas', weight: 1.4, value: (row) => row.salas ?? '—' },
      { label: 'Responsável', weight: 1.5, value: (row) => row.responsavel_nome ?? '—' },
      { label: 'Equipe', weight: 0.8, align: 'right', value: (row) => row.colaboradores },
    ],
  });
  return doc;
}

async function chamadosPeriodo(condominio, query) {
  const periodo = resolvePeriod(query, 30);
  const { rows } = await pool.query(
    `select c.id, c.titulo, c.prioridade, c.aberto_em, c.fechado_em, sc.nome as status_nome, sc.codigo as status_codigo,
            s.nome as servico_nome, u.nome as solicitante_nome
       from chamados c join status_chamado sc on sc.id = c.status_id
       join servicos s on s.id = c.servico_id join usuarios u on u.id = c.usuario_id
      where c.condominio_id = $1 and c.ativo and ${LOCAL_DATE('c.aberto_em')} between $2::date and $3::date
      order by c.aberto_em desc`,
    [condominio.id, periodo.de, periodo.ate]
  );
  const { doc, width } = createReport({ title: 'Chamados por período', condominio, periodo });
  const count = (codigo) => rows.filter((row) => row.status_codigo === codigo).length;
  keyValues(
    doc,
    [
      ['Abertos', count('aberto')],
      ['Em andamento', count('em_andamento')],
      ['Resolvidos', count('resolvido')],
      ['Cancelados', count('cancelado')],
    ],
    width
  );
  table(doc, {
    width,
    rows,
    columns: [
      { label: '#', weight: 0.5, value: (row) => row.id },
      { label: 'Título', weight: 2.4, value: (row) => row.titulo },
      { label: 'Serviço', weight: 1.4, value: (row) => row.servico_nome },
      { label: 'Solicitante', weight: 1.5, value: (row) => row.solicitante_nome },
      { label: 'Abertura', weight: 1.2, value: (row) => formatDateTimeBR(row.aberto_em) },
      { label: 'Status', weight: 1, value: (row) => row.status_nome },
      { label: 'Prioridade', weight: 0.9, value: (row) => PRIORIDADE_LABEL[row.prioridade] },
    ],
  });
  return doc;
}

async function servicosRealizados(condominio, query) {
  const periodo = resolvePeriod(query, 90);
  const { rows } = await pool.query(
    `select s.nome, s.categoria, r.nome as responsavel_nome,
            (select count(*)::int from chamados c
              where c.servico_id = s.id and c.ativo and c.status_id = 3
                and ${LOCAL_DATE('c.fechado_em')} between $2::date and $3::date) as resolvidos,
            (select count(*)::int from agendamentos a join chamados c on c.id = a.chamado_id
              where c.servico_id = s.id and a.ativo and a.status = 'concluido'
                and ${LOCAL_DATE('a.inicio')} between $2::date and $3::date) as atendimentos,
            (select avg(extract(epoch from (c.fechado_em - c.aberto_em)) / 3600) from chamados c
              where c.servico_id = s.id and c.ativo and c.status_id = 3
                and ${LOCAL_DATE('c.fechado_em')} between $2::date and $3::date) as horas_medias
       from servicos s
       left join usuarios r on r.id = s.responsavel_usuario_id
      where s.condominio_id = $1 and s.ativo
      order by resolvidos desc, s.nome`,
    [condominio.id, periodo.de, periodo.ate]
  );
  const { doc, width } = createReport({ title: 'Serviços realizados', condominio, periodo });
  keyValues(
    doc,
    [
      ['Chamados resolvidos', rows.reduce((sum, row) => sum + row.resolvidos, 0)],
      ['Atendimentos concluídos', rows.reduce((sum, row) => sum + row.atendimentos, 0)],
    ],
    width
  );
  table(doc, {
    width,
    rows,
    columns: [
      { label: 'Serviço', weight: 2, value: (row) => row.nome },
      { label: 'Categoria', weight: 1.2, value: (row) => row.categoria ?? '—' },
      { label: 'Responsável', weight: 1.6, value: (row) => row.responsavel_nome ?? '—' },
      { label: 'Resolvidos', weight: 0.9, align: 'right', value: (row) => row.resolvidos },
      { label: 'Atendimentos', weight: 1, align: 'right', value: (row) => row.atendimentos },
      {
        label: 'Tempo médio',
        weight: 1,
        align: 'right',
        value: (row) =>
          row.horas_medias === null ? '—' : `${Number(row.horas_medias).toFixed(1).replace('.', ',')} h`,
      },
    ],
  });
  return doc;
}

async function ocupacaoReport(condominio) {
  const { rows } = await pool.query(
    `select z.nome as zona_nome, un.tipo,
            count(*)::int as total,
            count(*) filter (where un.status_ocupacao = 'ocupada')::int as ocupadas,
            count(*) filter (where un.status_ocupacao = 'disponivel')::int as disponiveis,
            count(*) filter (where un.status_ocupacao = 'manutencao')::int as manutencao
       from unidades un join zonas z on z.id = un.zona_id
      where un.condominio_id = $1 and un.ativo
      group by z.nome, un.tipo order by z.nome`,
    [condominio.id]
  );
  const { doc, width } = createReport({ title: 'Ocupação das unidades', condominio });
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const ocupadas = rows.reduce((sum, row) => sum + row.ocupadas, 0);
  keyValues(
    doc,
    [
      ['Unidades', total],
      ['Ocupadas', ocupadas],
      ['Disponíveis', rows.reduce((sum, row) => sum + row.disponiveis, 0)],
      ['Taxa de ocupação', `${total ? Math.round((ocupadas / total) * 100) : 0}%`],
    ],
    width
  );
  table(doc, {
    width,
    rows,
    columns: [
      { label: 'Zona / conjunto', weight: 2, value: (row) => row.zona_nome },
      {
        label: 'Tipo',
        weight: 1,
        value: (row) => (row.tipo === 'residencial' ? 'Residencial' : 'Comercial'),
      },
      { label: 'Total', weight: 0.8, align: 'right', value: (row) => row.total },
      { label: 'Ocupadas', weight: 0.9, align: 'right', value: (row) => row.ocupadas },
      { label: 'Disponíveis', weight: 0.9, align: 'right', value: (row) => row.disponiveis },
      { label: 'Manutenção', weight: 0.9, align: 'right', value: (row) => row.manutencao },
    ],
  });
  return doc;
}

export const REPORTS = {
  'visitas-por-unidade': { title: 'Visitas por unidade', build: visitasPorUnidade },
  'agenda-semanal': { title: 'Agenda semanal', build: agendaSemanal },
  'atividades-administrativas': { title: 'Atividades administrativas', build: atividadesAdministrativas },
  'enquete-resultados': { title: 'Resultado de enquete', build: enqueteResultadosReport },
  'moradores-por-unidade': { title: 'Moradores por unidade', build: moradoresPorUnidade },
  empresas: { title: 'Empresas', build: empresasReport },
  'chamados-periodo': { title: 'Chamados por período', build: chamadosPeriodo },
  'servicos-realizados': { title: 'Serviços realizados', build: servicosRealizados },
  'ocupacao-unidades': { title: 'Ocupação das unidades', build: ocupacaoReport },
};

export async function generateReport(name, condominio, query) {
  const report = REPORTS[name];
  if (!report) {
    return null;
  }
  const doc = await report.build(condominio, query);
  return finalizeReport(doc);
}
