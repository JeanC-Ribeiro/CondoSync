import { pool } from '../config/database.js';
import {
  atividadesPorSetor,
  chamadosPorStatus,
  enquetesRecentesResultados,
  ocupacaoUnidades,
  resolvePeriod,
  servicosMaisAgendados,
  servicosMaisSolicitados,
  visitasPorSemana,
} from './chartService.js';

async function indicadores(condominioId) {
  const { rows } = await pool.query(
    `select
       (select count(*)::int from usuarios where condominio_id = $1 and ativo and tipo_usuario_id = 1) as moradores,
       (select count(*)::int from usuarios where condominio_id = $1 and ativo and tipo_usuario_id = 2) as funcionarios,
       (select count(*)::int from usuarios where condominio_id = $1 and ativo and tipo_usuario_id in (3, 4)) as colaboradores_empresas,
       (select count(*)::int from unidades where condominio_id = $1 and ativo) as unidades,
       (select count(*)::int from unidades where condominio_id = $1 and ativo and tipo = 'residencial') as unidades_residenciais,
       (select count(*)::int from unidades where condominio_id = $1 and ativo and tipo = 'comercial') as unidades_comerciais,
       (select count(*)::int from unidades where condominio_id = $1 and ativo and status_ocupacao = 'ocupada') as unidades_ocupadas,
       (select count(*)::int from unidades where condominio_id = $1 and ativo and status_ocupacao = 'disponivel') as unidades_disponiveis,
       (select count(*)::int from empresas where condominio_id = $1 and ativo) as empresas,
       (select count(*)::int from equipes where condominio_id = $1 and ativo) as equipes,
       (select count(*)::int from visitas where condominio_id = $1 and ativo and saida_em is null) as visitantes_presentes,
       (select count(*)::int from visitas where condominio_id = $1 and ativo and entrada_em >= now() - interval '7 days') as visitas_7_dias,
       (select count(*)::int from chamados where condominio_id = $1 and ativo and status_id = 1) as chamados_abertos,
       (select count(*)::int from chamados where condominio_id = $1 and ativo and status_id = 2) as chamados_em_andamento,
       (select count(*)::int from chamados where condominio_id = $1 and ativo and status_id = 3) as chamados_resolvidos,
       (select count(*)::int from agendamentos where condominio_id = $1 and ativo and status in ('agendado', 'confirmado')
          and inicio between now() and now() + interval '7 days') as agendamentos_proximos,
       (select count(*)::int from alertas where condominio_id = $1 and ativo and prioridade = 'alta' and status <> 'resolvido') as alertas_prioritarios,
       (select count(*)::int from noticias where condominio_id = $1 and ativo and status = 'publicado') as noticias_publicadas,
       (select count(*)::int from eventos where condominio_id = $1 and ativo and status = 'agendado' and inicio >= now()) as eventos_futuros,
       (select count(*)::int from enquetes where condominio_id = $1 and ativo and status = 'publicada' and now() between inicio and fim) as enquetes_ativas,
       (select count(*)::int from portal_contas where condominio_id = $1 and ativo) as contas_portal_ativas,
       (select count(*)::int from enquete_votos where condominio_id = $1 and ativo and origem = 'portal'
          and criado_em >= now() - interval '30 days') as votos_portal_30_dias`,
    [condominioId]
  );
  return rows[0];
}

async function listas(condominioId) {
  const [visitas, agendamentos, alertas, eventos] = await Promise.all([
    pool.query(
      `select v.id, v.visitante_nome, v.tipo, v.entrada_em, v.saida_em, un.identificador as unidade_identificador
         from visitas v join unidades un on un.id = v.unidade_id
        where v.condominio_id = $1 and v.ativo order by v.entrada_em desc limit 6`,
      [condominioId]
    ),
    pool.query(
      `select a.id, a.inicio, a.status, c.titulo, s.nome as servico_nome
         from agendamentos a join chamados c on c.id = a.chamado_id join servicos s on s.id = c.servico_id
        where a.condominio_id = $1 and a.ativo and a.status in ('agendado', 'confirmado') and a.inicio >= now()
        order by a.inicio limit 6`,
      [condominioId]
    ),
    pool.query(
      `select id, tipo, descricao, prioridade, status, ocorrido_em from alertas
        where condominio_id = $1 and ativo and status <> 'resolvido'
        order by array_position(array['alta','media','baixa']::text[], prioridade::text), ocorrido_em desc limit 6`,
      [condominioId]
    ),
    pool.query(
      `select ev.id, ev.titulo, ev.inicio, z.nome as zona_nome from eventos ev join zonas z on z.id = ev.zona_id
        where ev.condominio_id = $1 and ev.ativo and ev.status = 'agendado' and ev.inicio >= now()
        order by ev.inicio limit 5`,
      [condominioId]
    ),
  ]);
  return {
    visitas_recentes: visitas.rows,
    proximos_agendamentos: agendamentos.rows,
    alertas_prioritarios: alertas.rows,
    proximos_eventos: eventos.rows,
  };
}

export async function buildDashboard(condominio, query) {
  const periodo = resolvePeriod(query, 56);
  const [kpis, recentes, visitas, chamados, agendados, solicitados, setores, ocupacao, enquetes] =
    await Promise.all([
      indicadores(condominio.id),
      listas(condominio.id),
      visitasPorSemana(condominio.id, periodo),
      chamadosPorStatus(condominio.id, periodo),
      servicosMaisAgendados(condominio.id, periodo),
      servicosMaisSolicitados(condominio.id, periodo),
      atividadesPorSetor(condominio.id, periodo),
      ocupacaoUnidades(condominio.id),
      enquetesRecentesResultados(condominio.id),
    ]);
  return {
    condominio: { id: condominio.id, nome: condominio.nome, tipo: condominio.tipo, slug: condominio.slug },
    periodo,
    indicadores: kpis,
    ...recentes,
    graficos: {
      visitas_semana: visitas,
      chamados_status: chamados,
      servicos_agendados: agendados,
      servicos_solicitados: solicitados,
      atividades_setor: setores,
      ocupacao,
      enquetes,
    },
  };
}
