import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { query } from '../config/database.js';
import { hashToken } from './sessionService.js';
import { perfisDe, perfisSql } from './portalIdentity.js';

const TOUCH_INTERVAL_MS = 60 * 1000;

function minutesFromNow(minutes) {
  return new Date(Date.now() + minutes * 60 * 1000);
}

function portalTokenHash(token) {
  return hashToken(`portal:${token}`);
}

export async function createPortalSession(conta, { userAgent, absoluteLimit } = {}) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  let absolute = minutesFromNow(config.session.absoluteHours * 60);
  if (absoluteLimit && absoluteLimit < absolute) {
    absolute = absoluteLimit;
  }
  const idle = minutesFromNow(config.session.idleMinutes);
  await query(
    `insert into portal_sessoes (id, condominio_id, conta_id, csrf_token, expira_em, expira_absoluto_em, user_agent)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      portalTokenHash(token),
      conta.condominio_id,
      conta.id,
      csrfToken,
      idle < absolute ? idle : absolute,
      absolute,
      userAgent ? String(userAgent).slice(0, 200) : null,
    ]
  );
  return { token, csrfToken, expiresAt: absolute };
}

export async function findPortalSession(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) {
    return null;
  }
  const id = portalTokenHash(token);
  const { rows } = await query(
    `select s.id as session_id, s.csrf_token, s.ultimo_acesso_em, s.expira_absoluto_em,
            pc.id as conta_id, pc.troca_senha_obrigatoria, pc.ultimo_login_em,
            u.id as usuario_id, u.nome, u.email, u.condominio_id,
            c.slug as condominio_slug, c.nome as condominio_nome, c.tipo as condominio_tipo, c.origem,
            d.expira_em as demo_expira_em,
            ${perfisSql('u', 'c')}
       from portal_sessoes s
       join portal_contas pc on pc.condominio_id = s.condominio_id and pc.id = s.conta_id
       join usuarios u on u.condominio_id = pc.condominio_id and u.id = pc.usuario_id
       join condominios c on c.id = pc.condominio_id
       left join demo_sessoes d on d.id = c.demo_sessao_id
      where s.id = $1 and s.expira_em > now() and s.expira_absoluto_em > now()
        and pc.ativo and u.ativo and c.ativo`,
    [id]
  );
  const row = rows[0];
  if (!row) {
    return null;
  }
  if (Date.now() - new Date(row.ultimo_acesso_em).getTime() > TOUCH_INTERVAL_MS) {
    await query(
      `update portal_sessoes
          set ultimo_acesso_em = now(),
              expira_em = least(now() + make_interval(mins => $2), expira_absoluto_em)
        where id = $1`,
      [id, config.session.idleMinutes]
    );
  }
  return {
    sessionId: row.session_id,
    csrfToken: row.csrf_token,
    expiresAt: row.expira_absoluto_em,
    conta: {
      id: row.conta_id,
      usuarioId: row.usuario_id,
      nome: row.nome,
      email: row.email,
      condominioId: row.condominio_id,
      condominioSlug: row.condominio_slug,
      condominioNome: row.condominio_nome,
      condominioTipo: row.condominio_tipo,
      trocaSenhaObrigatoria: row.troca_senha_obrigatoria,
      isDemo: row.origem === 'demo',
      demoExpiraEm: row.demo_expira_em,
      perfis: perfisDe(row),
    },
  };
}

export async function destroyPortalSession(sessionId) {
  await query('delete from portal_sessoes where id = $1', [sessionId]);
}

export async function destroyPortalSessionsOf(db, contaId, exceptSessionId = null) {
  await db.query('delete from portal_sessoes where conta_id = $1 and ($2::text is null or id <> $2)', [
    contaId,
    exceptSessionId,
  ]);
}

export async function purgeExpiredPortalSessions() {
  const { rowCount } = await query(
    'delete from portal_sessoes where expira_em <= now() or expira_absoluto_em <= now()'
  );
  return rowCount;
}
