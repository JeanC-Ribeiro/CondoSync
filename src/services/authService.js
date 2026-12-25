import { z } from 'zod';
import { query } from '../config/database.js';
import { forbidden, unauthorized, unprocessable } from '../utils/errors.js';
import { listAccessibleCondominios } from './accessService.js';
import {
  consumeDummyVerification,
  hashPassword,
  isStrongPassword,
  PASSWORD_RULES,
  verifyPassword,
} from './passwordService.js';
import { createSession, destroyAdminSessions } from './sessionService.js';

const loginSchema = z.strictObject({
  email: z.string().trim().toLowerCase().max(160),
  senha: z.string().min(1).max(200),
});

const passwordChangeSchema = z.strictObject({
  senha_atual: z.string().min(1).max(200),
  nova_senha: z.string().max(200),
});

export async function login(input, { userAgent }) {
  const { email, senha } = loginSchema.parse(input);
  const { rows } = await query(
    `select a.id, a.senha_hash, d.expira_em as demo_expira_em
       from administradores a left join demo_sessoes d on d.id = a.demo_sessao_id
      where lower(a.email) = $1 and a.ativo`,
    [email]
  );
  const admin = rows[0];
  if (!admin) {
    await consumeDummyVerification(senha);
    throw unauthorized('E-mail ou senha inválidos.');
  }
  if (!(await verifyPassword(senha, admin.senha_hash))) {
    throw unauthorized('E-mail ou senha inválidos.');
  }
  await query('update administradores set ultimo_login_em = now() where id = $1', [admin.id]);
  return createSession(admin.id, { userAgent, absoluteLimit: admin.demo_expira_em ?? undefined });
}

export async function describeSession(auth) {
  const condominios = await listAccessibleCondominios(auth.admin);
  return {
    admin: {
      id: auth.admin.id,
      nome: auth.admin.nome,
      email: auth.admin.email,
      papel: auth.admin.papel,
      demo: auth.admin.isDemo,
      demo_expira_em: auth.admin.demoExpiraEm ?? null,
    },
    csrfToken: auth.csrfToken,
    sessao_expira_em: auth.expiresAt,
    condominios,
  };
}

export async function changePassword(auth, input) {
  if (auth.admin.isDemo) {
    throw forbidden('A senha da conta demonstrativa não pode ser alterada.');
  }
  const { senha_atual: atual, nova_senha: nova } = passwordChangeSchema.parse(input);
  if (!isStrongPassword(nova)) {
    throw unprocessable(PASSWORD_RULES.description, [
      { campo: 'nova_senha', mensagem: PASSWORD_RULES.description },
    ]);
  }
  if (atual === nova) {
    throw unprocessable('A nova senha deve ser diferente da atual.', [
      { campo: 'nova_senha', mensagem: 'Senha repetida.' },
    ]);
  }
  const { rows } = await query('select senha_hash from administradores where id = $1', [auth.admin.id]);
  if (!rows[0] || !(await verifyPassword(atual, rows[0].senha_hash))) {
    throw unprocessable('Senha atual incorreta.', [{ campo: 'senha_atual', mensagem: 'Senha incorreta.' }]);
  }
  await query('update administradores set senha_hash = $2, senha_alterada_em = now() where id = $1', [
    auth.admin.id,
    await hashPassword(nova),
  ]);
  await destroyAdminSessions(auth.admin.id, auth.sessionId);
}
