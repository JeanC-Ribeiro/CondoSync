import { z } from 'zod';
import { pool } from '../config/database.js';
import { addDays, startOfWeek, todayInAppZone } from '../utils/dates.js';
import { badRequest, notFound } from '../utils/errors.js';
import { dateOnly } from '../validators/common.js';

const LOCAL = (column) => `(${column} at time zone 'America/Sao_Paulo')`;

const periodSchema = z.object({
  periodo_de: dateOnly.optional(),
  periodo_ate: dateOnly.optional(),
});

export function resolvePeriod(rawQuery, defaultDays = 56) {
  const parsed = periodSchema.safeParse({
    periodo_de: rawQuery.periodo_de || undefined,
    periodo_ate: rawQuery.periodo_ate || undefined,
  });
  if (!parsed.success) {
    throw badRequest('Período inválido (use AAAA-MM-DD).');
  }
  const ate = parsed.data.periodo_ate ?? todayInAppZone();
  const de = parsed.data.periodo_de ?? addDays(ate, -defaultDays + 1);
  if (de > ate) {
    throw badRequest('A data inicial deve ser anterior ou igual à data final.');
  }
  if (addDays(de, 3660) < ate) {
    throw badRequest('O período máximo é de 10 anos.');
  }
  return { de, ate };
}

export async function visitasPorSemana(condominioId, { de, ate }) {
  const { rows } = await pool.query(
    `with semanas as (
       select generate_series($2::date, $3::date, interval '1 week')::date as semana
     )
     select s.semana, count(v.id)::int as total
       from semanas s
       left join visitas v on v.condominio_id = $1 and v.ativo
        and date_trunc('week', ${LOCAL('v.entrada_em')})::date = s.semana
      group by s.semana order by s.semana`,
    [condominioId, startOfWeek(de), startOfWeek(ate)]
  );
  return rows.map((row) => ({ semana: row.semana, total: row.total }));
}

export async function chamadosPorStatus(condominioId, { de, ate }) {
  const { rows } = await pool.query(
    `select sc.codigo, sc.nome, count(c.id)::int as total
       from status_chamado sc
       left join chamados c on c.status_id = sc.id and c.condominio_id = $1 and c.ativo
        and ${LOCAL('c.aberto_em')}::date between $2::date and $3::date
      group by sc.id order by sc.ordem`,
    [condominioId, de, ate]
  );
  return rows;
}

export async function servicosMaisAgendados(condominioId, { de, ate }, limit = 8) {
  const { rows } = await pool.query(
    `select s.id, s.nome, count(a.id)::int as total
       from agendamentos a
       join chamados c on c.condominio_id = a.condominio_id and c.id = a.chamado_id
       join servicos s on s.condominio_id = c.condominio_id and s.id = c.servico_id
      where a.condominio_id = $1 and a.ativo and ${LOCAL('a.inicio')}::date between $2::date and $3::date
      group by s.id order by total desc, s.nome limit $4`,
    [condominioId, de, ate, limit]
  );
  return rows;
}

export async function servicosMaisSolicitados(condominioId, { de, ate }, limit = 8) {
  const { rows } = await pool.query(
    `select s.id, s.nome, count(c.id)::int as total
       from chamados c join servicos s on s.condominio_id = c.condominio_id and s.id = c.servico_id
      where c.condominio_id = $1 and c.ativo and ${LOCAL('c.aberto_em')}::date between $2::date and $3::date
      group by s.id order by total desc, s.nome limit $4`,
    [condominioId, de, ate, limit]
  );
  return rows;
}

export async function atividadesPorSetor(condominioId, { de, ate }) {
  const { rows } = await pool.query(
    `select z.id, z.nome,
            (select count(*)::int from alertas al
              where al.condominio_id = $1 and al.zona_id = z.id and al.ativo
                and ${LOCAL('al.ocorrido_em')}::date between $2::date and $3::date) as alertas,
            (select count(*)::int from chamados c
               join servicos s on s.condominio_id = c.condominio_id and s.id = c.servico_id
               join equipes eq on eq.condominio_id = s.condominio_id and eq.id = s.equipe_id
              where c.condominio_id = $1 and eq.zona_id = z.id and c.ativo
                and ${LOCAL('c.aberto_em')}::date between $2::date and $3::date) as chamados,
            (select count(*)::int from auditoria au
               join alertas al2 on al2.id = au.registro_id and au.entidade = 'alertas'
              where au.condominio_id = $1 and al2.zona_id = z.id
                and ${LOCAL('au.criado_em')}::date between $2::date and $3::date) as acoes_registradas
       from zonas z
      where z.condominio_id = $1 and z.ativo and z.tipo_zona_id in (3, 4, 5)
      order by z.nome`,
    [condominioId, de, ate]
  );
  return rows.map((row) => ({ ...row, total: row.alertas + row.chamados }));
}

export async function ocupacaoUnidades(condominioId) {
  const { rows } = await pool.query(
    `select un.tipo, un.status_ocupacao, count(*)::int as total
       from unidades un where un.condominio_id = $1 and un.ativo
      group by un.tipo, un.status_ocupacao order by un.tipo, un.status_ocupacao`,
    [condominioId]
  );
  return rows;
}

export async function enqueteResultados(condominioId, enqueteId) {
  const { rows } = await pool.query(
    `select eq.id, eq.pergunta, eq.inicio, eq.fim, eq.status, eq.publico_elegivel,
            (select count(*)::int from enquete_votos v where v.enquete_id = eq.id and v.ativo and v.origem = 'portal') as votos_portal,
            (select count(*)::int from enquete_votos v where v.enquete_id = eq.id and v.ativo and v.origem = 'administrativo') as votos_administrativos,
            coalesce(json_agg(json_build_object('id', o.id, 'texto', o.texto, 'votos',
              (select count(*)::int from enquete_votos v where v.opcao_id = o.id and v.ativo)) order by o.ordem)
              filter (where o.id is not null), '[]'::json) as opcoes
       from enquetes eq
       left join enquete_opcoes o on o.enquete_id = eq.id and o.ativo
      where eq.condominio_id = $1 and eq.id = $2 and eq.ativo
      group by eq.id`,
    [condominioId, enqueteId]
  );
  if (!rows[0]) {
    throw notFound('Enquete não encontrada.');
  }
  const total = rows[0].opcoes.reduce((sum, option) => sum + option.votos, 0);
  return { ...rows[0], total_votos: total };
}

export async function enquetesRecentesResultados(condominioId, limit = 3) {
  const { rows } = await pool.query(
    `select id from enquetes where condominio_id = $1 and ativo and status = 'publicada'
      order by (now() between inicio and fim) desc, inicio desc limit $2`,
    [condominioId, limit]
  );
  return Promise.all(rows.map((row) => enqueteResultados(condominioId, row.id)));
}

export const CHARTS = {
  'visitas-semana': (condominioId, query) => visitasPorSemana(condominioId, resolvePeriod(query)),
  'chamados-status': (condominioId, query) => chamadosPorStatus(condominioId, resolvePeriod(query, 365)),
  'servicos-agendados': (condominioId, query) =>
    servicosMaisAgendados(condominioId, resolvePeriod(query, 365)),
  'servicos-solicitados': (condominioId, query) =>
    servicosMaisSolicitados(condominioId, resolvePeriod(query, 365)),
  'atividades-setor': (condominioId, query) => atividadesPorSetor(condominioId, resolvePeriod(query, 90)),
  ocupacao: (condominioId) => ocupacaoUnidades(condominioId),
  enquete: (condominioId, query) => {
    const enqueteId = Number(query.enquete_id);
    if (!Number.isSafeInteger(enqueteId) || enqueteId <= 0) {
      throw badRequest('Informe enquete_id.');
    }
    return enqueteResultados(condominioId, enqueteId);
  },
};
