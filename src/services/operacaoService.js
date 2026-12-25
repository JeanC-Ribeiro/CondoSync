import { z } from 'zod';
import { pool, withTransaction } from '../config/database.js';
import { lockRecord } from '../repositories/crudRepository.js';
import { assertVisitTimes } from '../resources/visitas.js';
import { STATUS_CHAMADO, STATUS_CHAMADO_CODIGOS, TRANSICOES_CHAMADO } from '../resources/chamados.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';
import { enumOf, optionalDateTime, optionalText } from '../validators/common.js';
import { recordAudit } from './auditService.js';
import { elegivelPara, perfisDe, perfisSql } from './portalIdentity.js';

const STATUS_BY_ID = Object.fromEntries(
  Object.entries(STATUS_CHAMADO).map(([codigo, statusId]) => [statusId, codigo])
);

const statusChangeSchema = z.strictObject({
  status: enumOf(STATUS_CHAMADO_CODIGOS, 'Status inválido.'),
  observacao: optionalText(500),
});

export async function changeChamadoStatus(ctx, chamadoId, input) {
  const { status, observacao } = statusChangeSchema.parse(input);
  return withTransaction(async (client) => {
    const chamado = await lockRecord(client, 'chamados', ctx.condominioId, chamadoId);
    if (!chamado || !chamado.ativo) {
      throw notFound('Chamado não encontrado.');
    }
    const atual = STATUS_BY_ID[chamado.status_id];
    if (!TRANSICOES_CHAMADO[atual].includes(status)) {
      throw conflict(`Transição inválida: ${atual} → ${status}.`, { permitidas: TRANSICOES_CHAMADO[atual] });
    }
    const finaliza = status === 'resolvido' || status === 'cancelado';
    await client.query(
      `update chamados set status_id = $3, fechado_em = case when $4 then now() else null end
        where condominio_id = $1 and id = $2`,
      [ctx.condominioId, chamadoId, STATUS_CHAMADO[status], finaliza]
    );
    if (status === 'cancelado') {
      await client.query(
        `update agendamentos set status = 'cancelado'
          where condominio_id = $1 and chamado_id = $2 and ativo and status in ('agendado', 'confirmado')`,
        [ctx.condominioId, chamadoId]
      );
    }
    await client.query(
      `insert into chamado_historico (condominio_id, chamado_id, status_anterior_id, status_novo_id, observacao, admin_id)
       values ($1, $2, $3, $4, $5, $6)`,
      [
        ctx.condominioId,
        chamadoId,
        chamado.status_id,
        STATUS_CHAMADO[status],
        observacao ?? null,
        ctx.admin.id,
      ]
    );
    await recordAudit(client, ctx, {
      entidade: 'chamados',
      registroId: chamadoId,
      acao: 'status',
      detalhes: { de: atual, para: status },
    });
  });
}

export async function listChamadoHistorico(ctx, chamadoId) {
  const { rows } = await pool.query(
    `select h.id, h.criado_em, h.observacao, sa.codigo as status_anterior, sa.nome as status_anterior_nome,
            sn.codigo as status_novo, sn.nome as status_novo_nome, a.nome as admin_nome
       from chamado_historico h
       join chamados c on c.condominio_id = h.condominio_id and c.id = h.chamado_id
       left join status_chamado sa on sa.id = h.status_anterior_id
       join status_chamado sn on sn.id = h.status_novo_id
       left join administradores a on a.id = h.admin_id
      where h.condominio_id = $1 and h.chamado_id = $2
      order by h.criado_em, h.id`,
    [ctx.condominioId, chamadoId]
  );
  return rows;
}

const exitSchema = z.strictObject({ saida_em: optionalDateTime });

export async function registerVisitExit(ctx, visitaId, input) {
  const { saida_em: saidaEm } = exitSchema.parse(input ?? {});
  return withTransaction(async (client) => {
    const visita = await lockRecord(client, 'visitas', ctx.condominioId, visitaId);
    if (!visita || !visita.ativo) {
      throw notFound('Visita não encontrada.');
    }
    if (visita.saida_em) {
      throw conflict('A saída desta visita já foi registrada.');
    }
    const saida = saidaEm ?? new Date();
    assertVisitTimes(new Date(visita.entrada_em), saida);
    await client.query('update visitas set saida_em = $3 where condominio_id = $1 and id = $2', [
      ctx.condominioId,
      visitaId,
      saida,
    ]);
    await recordAudit(client, ctx, {
      entidade: 'visitas',
      registroId: visitaId,
      acao: 'atualizar',
      detalhes: { campos: ['saida_em'] },
    });
  });
}

const voteSchema = z.strictObject({
  usuario_id: z.coerce.number().int().positive(),
  opcao_id: z.coerce.number().int().positive(),
});

export async function registerVote(ctx, enqueteId, input) {
  const values = voteSchema.parse(input);
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `select id, status, inicio, fim, ativo, publico_elegivel from enquetes where condominio_id = $1 and id = $2 for update`,
      [ctx.condominioId, enqueteId]
    );
    const enquete = rows[0];
    if (!enquete || !enquete.ativo) {
      throw notFound('Enquete não encontrada.');
    }
    const now = Date.now();
    if (enquete.status !== 'publicada' || now < enquete.inicio.getTime() || now > enquete.fim.getTime()) {
      throw conflict('A enquete não está aberta para votação.');
    }
    const option = await client.query(
      'select 1 from enquete_opcoes where condominio_id = $1 and enquete_id = $2 and id = $3 and ativo',
      [ctx.condominioId, enqueteId, values.opcao_id]
    );
    if (option.rowCount === 0) {
      throw unprocessable('Opção inválida para esta enquete.', [
        { campo: 'opcao_id', mensagem: 'Opção inválida.' },
      ]);
    }
    const voter = await client.query(
      `select ${perfisSql('u', 'c')} from usuarios u join condominios c on c.id = u.condominio_id
        where u.condominio_id = $1 and u.id = $2 and u.ativo`,
      [ctx.condominioId, values.usuario_id]
    );
    if (voter.rowCount === 0 || !elegivelPara(enquete.publico_elegivel, perfisDe(voter.rows[0]))) {
      throw unprocessable(
        'Somente pessoas ativas com vínculo de morador ou de colaborador compatível com o público da enquete podem votar.',
        [{ campo: 'usuario_id', mensagem: 'Eleitor inválido.' }]
      );
    }
    await client.query('savepoint voto');
    try {
      await client.query(
        `insert into enquete_votos (condominio_id, enquete_id, opcao_id, usuario_id, registrado_por_admin_id)
         values ($1, $2, $3, $4, $5)`,
        [ctx.condominioId, enqueteId, values.opcao_id, values.usuario_id, ctx.admin.id]
      );
    } catch (error) {
      if (error.code === '23505') {
        await client.query('rollback to savepoint voto');
        throw conflict(
          'Esta pessoa já participou desta enquete (pelo portal ou por registro administrativo).'
        );
      }
      throw error;
    }
    await recordAudit(client, ctx, { entidade: 'enquetes', registroId: enqueteId, acao: 'votar' });
  });
}

export async function annulVote(ctx, enqueteId, votoId) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'select origem from enquete_votos where condominio_id = $1 and enquete_id = $2 and id = $3 and ativo for update',
      [ctx.condominioId, enqueteId, votoId]
    );
    if (!rows[0]) {
      throw notFound('Voto não encontrado.');
    }
    if (rows[0].origem === 'portal') {
      throw conflict('Votos registrados pelo portal são definitivos e não podem ser anulados.');
    }
    await client.query('update enquete_votos set ativo = false where id = $1', [votoId]);
    await recordAudit(client, ctx, {
      entidade: 'enquetes',
      registroId: enqueteId,
      acao: 'inativar',
      detalhes: { voto: votoId },
    });
  });
}

export async function listVotes(ctx, enqueteId) {
  const { rows } = await pool.query(
    `select v.id, v.criado_em, v.usuario_id, u.nome as usuario_nome, v.origem,
            case when v.origem = 'portal' then null else v.opcao_id end as opcao_id,
            case when v.origem = 'portal' then null else o.texto end as opcao_texto,
            a.nome as registrado_por_nome
       from enquete_votos v
       join usuarios u on u.condominio_id = v.condominio_id and u.id = v.usuario_id
       join enquete_opcoes o on o.id = v.opcao_id
       left join administradores a on a.id = v.registrado_por_admin_id
      where v.condominio_id = $1 and v.enquete_id = $2 and v.ativo
      order by v.criado_em desc`,
    [ctx.condominioId, enqueteId]
  );
  return rows;
}

export async function usuarioHistorico(ctx, usuarioId) {
  const exists = await pool.query('select 1 from usuarios where condominio_id = $1 and id = $2', [
    ctx.condominioId,
    usuarioId,
  ]);
  if (exists.rowCount === 0) {
    throw notFound('Usuário não encontrado.');
  }
  const params = [ctx.condominioId, usuarioId];
  const [chamados, visitas, alertas, unidades, equipes, empresas] = await Promise.all([
    pool.query(
      `select c.id, c.titulo, sc.codigo as status_codigo, sc.nome as status_nome, c.prioridade, c.aberto_em, c.fechado_em,
              s.nome as servico_nome
         from chamados c join status_chamado sc on sc.id = c.status_id
         join servicos s on s.id = c.servico_id
        where c.condominio_id = $1 and c.usuario_id = $2 and c.ativo
        order by c.aberto_em desc limit 50`,
      params
    ),
    pool.query(
      `select v.id, v.visitante_nome, v.tipo, v.entrada_em, v.saida_em, un.identificador as unidade_identificador
         from visitas v join unidades un on un.id = v.unidade_id
        where v.condominio_id = $1 and v.ativo and v.unidade_id in (
          select unidade_id from unidade_usuarios where condominio_id = $1 and usuario_id = $2 and ativo)
        order by v.entrada_em desc limit 50`,
      params
    ),
    pool.query(
      `select id, tipo, descricao, prioridade, status, ocorrido_em from alertas
        where condominio_id = $1 and usuario_id = $2 and ativo order by ocorrido_em desc limit 50`,
      params
    ),
    pool.query(
      `select un.id, un.identificador, un.tipo, uu.vinculo, uu.principal, z.nome as zona_nome
         from unidade_usuarios uu join unidades un on un.id = uu.unidade_id join zonas z on z.id = un.zona_id
        where uu.condominio_id = $1 and uu.usuario_id = $2 and uu.ativo order by un.identificador collate ordenacao_natural`,
      params
    ),
    pool.query(
      `select e.id, e.nome, eu.funcao, z.nome as setor_nome
         from equipe_usuarios eu join equipes e on e.id = eu.equipe_id join zonas z on z.id = e.zona_id
        where eu.condominio_id = $1 and eu.usuario_id = $2 and eu.ativo order by e.nome`,
      params
    ),
    pool.query(
      `select e.id, coalesce(e.nome_fantasia, e.razao_social) as nome, eu.cargo, eu.responsavel
         from empresa_usuarios eu join empresas e on e.id = eu.empresa_id
        where eu.condominio_id = $1 and eu.usuario_id = $2 and eu.ativo order by nome`,
      params
    ),
  ]);
  return {
    chamados: chamados.rows,
    visitas: visitas.rows,
    alertas: alertas.rows,
    unidades: unidades.rows,
    equipes: equipes.rows,
    empresas: empresas.rows,
  };
}

export async function zonaResumo(ctx, zonaId) {
  const exists = await pool.query('select 1 from zonas where condominio_id = $1 and id = $2', [
    ctx.condominioId,
    zonaId,
  ]);
  if (exists.rowCount === 0) {
    throw notFound('Zona não encontrada.');
  }
  const params = [ctx.condominioId, zonaId];
  const [equipes, funcionarios, eventos, enquetes, alertas] = await Promise.all([
    pool.query(
      'select id, nome from equipes where condominio_id = $1 and zona_id = $2 and ativo order by nome',
      params
    ),
    pool.query(
      'select id, nome, cargo from usuarios where condominio_id = $1 and setor_zona_id = $2 and ativo order by nome',
      params
    ),
    pool.query(
      `select id, titulo, inicio, status from eventos where condominio_id = $1 and zona_id = $2 and ativo
        order by inicio desc limit 20`,
      params
    ),
    pool.query(
      `select id, pergunta, inicio, fim, status from enquetes where condominio_id = $1 and zona_id = $2 and ativo
        order by inicio desc limit 20`,
      params
    ),
    pool.query(
      `select prioridade, count(*)::int as total from alertas where condominio_id = $1 and zona_id = $2 and ativo
        group by prioridade`,
      params
    ),
  ]);
  return {
    equipes: equipes.rows,
    funcionarios: funcionarios.rows,
    eventos: eventos.rows,
    enquetes: enquetes.rows,
    alertas_por_prioridade: alertas.rows,
  };
}

export async function prestadorAtendimentos(ctx, prestadorId) {
  const { rows } = await pool.query(
    `select c.id, c.titulo, sc.nome as status_nome, sc.codigo as status_codigo, c.aberto_em, c.fechado_em, s.nome as servico_nome
       from chamados c join status_chamado sc on sc.id = c.status_id join servicos s on s.id = c.servico_id
      where c.condominio_id = $1 and c.prestador_id = $2 and c.ativo
      order by c.aberto_em desc limit 100`,
    [ctx.condominioId, prestadorId]
  );
  return rows;
}
