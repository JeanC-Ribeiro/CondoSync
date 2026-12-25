import { z } from 'zod';
import { pool, withTransaction } from '../config/database.js';
import { SITUACAO_ENQUETE_SQL } from '../resources/conteudo.js';
import { conflict, forbidden, notFound, unprocessable } from '../utils/errors.js';
import { recordAudit } from './auditService.js';
import { elegivelPara, perfisDe, perfisSql } from './portalIdentity.js';

const voteSchema = z.strictObject({
  opcao_id: z.coerce.number().int().positive(),
});

const PUBLICO_DESCRICAO = {
  todos: 'moradores e colaboradores',
  moradores: 'moradores',
  colaboradores: 'colaboradores das empresas',
};

async function loadPerfis(db, conta) {
  const { rows } = await db.query(
    `select ${perfisSql('u', 'c')}
       from usuarios u join condominios c on c.id = u.condominio_id
       join portal_contas pc on pc.condominio_id = u.condominio_id and pc.usuario_id = u.id
      where u.condominio_id = $1 and u.id = $2 and u.ativo and pc.ativo and c.ativo`,
    [conta.condominioId, conta.usuarioId]
  );
  if (!rows[0]) {
    throw forbidden('Conta do portal indisponível.');
  }
  return perfisDe(rows[0]);
}

function motivoInelegivel(enquete, perfis) {
  if (elegivelPara(enquete.publico_elegivel, perfis)) {
    return null;
  }
  return `Enquete destinada a ${PUBLICO_DESCRICAO[enquete.publico_elegivel]} com vínculo ativo.`;
}

function voterMatch(position) {
  const param = `$${position}`;
  return `(v.usuario_id = ${param} or v.eleitor_chave = (
      select case when nullif(regexp_replace(coalesce(u.documento, ''), '\\D', '', 'g'), '') is null
                  then 'usr:' || u.id
                  else 'doc:' || regexp_replace(u.documento, '\\D', '', 'g') end
        from usuarios u where u.condominio_id = $1 and u.id = ${param})
    or v.usuario_id in (
      select outro.id from usuarios eu
        join usuarios outro on outro.condominio_id = eu.condominio_id
       where eu.condominio_id = $1 and eu.id = ${param}
         and nullif(regexp_replace(coalesce(eu.documento, ''), '\\D', '', 'g'), '') is not null
         and regexp_replace(coalesce(outro.documento, ''), '\\D', '', 'g')
             = regexp_replace(eu.documento, '\\D', '', 'g')))`;
}

async function findVote(db, conta, enqueteId) {
  const { rows } = await db.query(
    `select v.criado_em, v.origem from enquete_votos v
      where v.condominio_id = $1 and v.enquete_id = $2 and v.ativo and ${voterMatch(3)}`,
    [conta.condominioId, enqueteId, conta.usuarioId]
  );
  return rows[0] ?? null;
}

export async function pollParticipation(auth, rawId) {
  const enqueteId = Number(rawId);
  if (!Number.isSafeInteger(enqueteId) || enqueteId <= 0) {
    throw notFound('Enquete não encontrada.');
  }
  const { rows } = await pool.query(
    `select eq.id, eq.publico_elegivel, ${SITUACAO_ENQUETE_SQL} as situacao
       from enquetes eq
      where eq.condominio_id = $1 and eq.id = $2 and eq.ativo and eq.publica and eq.status = 'publicada'`,
    [auth.conta.condominioId, enqueteId]
  );
  const enquete = rows[0];
  if (!enquete) {
    throw notFound('Enquete não encontrada.');
  }
  const perfis = await loadPerfis(pool, auth.conta);
  const voto = await findVote(pool, auth.conta, enqueteId);
  const motivo = motivoInelegivel(enquete, perfis);
  return {
    enquete_id: enquete.id,
    situacao: enquete.situacao,
    publico_elegivel: enquete.publico_elegivel,
    elegivel: motivo === null,
    motivo,
    votou: voto !== null,
    votado_em: voto?.criado_em ?? null,
    pode_votar:
      motivo === null && voto === null && enquete.situacao === 'aberta' && !auth.conta.trocaSenhaObrigatoria,
    troca_senha_obrigatoria: auth.conta.trocaSenhaObrigatoria,
  };
}

export async function castPortalVote(auth, rawId, input) {
  const enqueteId = Number(rawId);
  if (!Number.isSafeInteger(enqueteId) || enqueteId <= 0) {
    throw notFound('Enquete não encontrada.');
  }
  if (auth.conta.trocaSenhaObrigatoria) {
    throw forbidden('Defina uma nova senha antes de participar das enquetes.');
  }
  const { opcao_id: opcaoId } = voteSchema.parse(input);
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `select eq.id, eq.publico_elegivel, eq.status, eq.publica, eq.ativo,
              now() < eq.inicio as futura, now() > eq.fim as encerrada
         from enquetes eq where eq.condominio_id = $1 and eq.id = $2 for share`,
      [auth.conta.condominioId, enqueteId]
    );
    const enquete = rows[0];
    if (!enquete || !enquete.ativo || !enquete.publica || enquete.status !== 'publicada') {
      throw notFound('Enquete não encontrada.');
    }
    if (enquete.futura) {
      throw conflict('A votação desta enquete ainda não começou.');
    }
    if (enquete.encerrada) {
      throw conflict('A votação desta enquete foi encerrada.');
    }
    const option = await client.query(
      'select 1 from enquete_opcoes where condominio_id = $1 and enquete_id = $2 and id = $3 and ativo',
      [auth.conta.condominioId, enqueteId, opcaoId]
    );
    if (option.rowCount === 0) {
      throw unprocessable('Opção inválida para esta enquete.', [
        { campo: 'opcao_id', mensagem: 'Opção inválida.' },
      ]);
    }
    const perfis = await loadPerfis(client, auth.conta);
    const motivo = motivoInelegivel(enquete, perfis);
    if (motivo) {
      throw forbidden(motivo);
    }
    await client.query('savepoint voto_portal');
    let inserted;
    try {
      inserted = await client.query(
        `insert into enquete_votos (condominio_id, enquete_id, opcao_id, usuario_id, origem)
         values ($1, $2, $3, $4, 'portal') returning criado_em`,
        [auth.conta.condominioId, enqueteId, opcaoId, auth.conta.usuarioId]
      );
    } catch (error) {
      if (error.code === '23505') {
        await client.query('rollback to savepoint voto_portal');
        throw conflict('Você já participou desta enquete. O voto é definitivo.');
      }
      throw error;
    }
    await recordAudit(
      client,
      { condominioId: auth.conta.condominioId, admin: null },
      { entidade: 'enquetes', registroId: enqueteId, acao: 'votar', detalhes: { origem: 'portal' } }
    );
    return { enquete_id: enqueteId, votado_em: inserted.rows[0].criado_em };
  });
}

export async function participationHistory(auth) {
  const { rows } = await pool.query(
    `select eq.id as enquete_id, eq.pergunta, eq.inicio, eq.fim, ${SITUACAO_ENQUETE_SQL} as situacao,
            v.criado_em as votado_em, v.origem,
            (eq.publica and eq.status = 'publicada') as visivel_no_portal
       from enquete_votos v
       join enquetes eq on eq.condominio_id = v.condominio_id and eq.id = v.enquete_id and eq.ativo
      where v.condominio_id = $1 and v.ativo and ${voterMatch(2)}
      order by v.criado_em desc`,
    [auth.conta.condominioId, auth.conta.usuarioId]
  );
  return rows;
}
