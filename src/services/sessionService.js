import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { query } from '../config/database.js';

const TOUCH_INTERVAL_MS = 60 * 1000;

export function hashToken(token) {
  return crypto.createHmac('sha256', config.session.secret).update(token).digest('hex');
}

function minutesFromNow(minutes) {
  return new Date(Date.now() + minutes * 60 * 1000);
}

export async function createSession(adminId, { userAgent, absoluteLimit } = {}) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  let absolute = minutesFromNow(config.session.absoluteHours * 60);
  if (absoluteLimit && absoluteLimit < absolute) {
    absolute = absoluteLimit;
  }
  const idle = minutesFromNow(config.session.idleMinutes);
  const expires = idle < absolute ? idle : absolute;
  await query(
    `insert into sessoes (id, admin_id, csrf_token, expira_em, expira_absoluto_em, user_agent)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      hashToken(token),
      adminId,
      csrfToken,
      expires,
      absolute,
      userAgent ? String(userAgent).slice(0, 200) : null,
    ]
  );
  return { token, csrfToken, expiresAt: absolute };
}

export async function findSessionByToken(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) {
    return null;
  }
  const id = hashToken(token);
  const { rows } = await query(
    `select s.id as session_id, s.csrf_token, s.ultimo_acesso_em, s.expira_absoluto_em,
            a.id, a.nome, a.email, a.papel, a.demo_sessao_id, a.senha_alterada_em,
            d.expira_em as demo_expira_em
       from sessoes s
       join administradores a on a.id = s.admin_id
       left join demo_sessoes d on d.id = a.demo_sessao_id
      where s.id = $1 and s.expira_em > now() and s.expira_absoluto_em > now() and a.ativo`,
    [id]
  );
  const row = rows[0];
  if (!row) {
    return null;
  }
  if (Date.now() - new Date(row.ultimo_acesso_em).getTime() > TOUCH_INTERVAL_MS) {
    await query(
      `update sessoes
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
    admin: {
      id: row.id,
      nome: row.nome,
      email: row.email,
      papel: row.papel,
      demoSessaoId: row.demo_sessao_id,
      demoExpiraEm: row.demo_expira_em,
      isDemo: row.demo_sessao_id !== null,
    },
  };
}

export async function destroySession(sessionId) {
  await query('delete from sessoes where id = $1', [sessionId]);
}

export async function destroyAdminSessions(adminId, exceptSessionId = null) {
  await query('delete from sessoes where admin_id = $1 and ($2::text is null or id <> $2)', [
    adminId,
    exceptSessionId,
  ]);
}

export async function purgeExpiredSessions() {
  const { rowCount } = await query(
    'delete from sessoes where expira_em <= now() or expira_absoluto_em <= now()'
  );
  return rowCount;
}
