import { z } from 'zod';
import { pool, withTransaction } from '../config/database.js';
import { unauthorized, unprocessable } from '../utils/errors.js';
import {
  consumeDummyVerification,
  hashPassword,
  isStrongPassword,
  PASSWORD_RULES,
  verifyPassword,
} from './passwordService.js';
import { createPortalSession, destroyPortalSessionsOf } from './portalSessionService.js';

const loginSchema = z.strictObject({
  email: z.string().trim().toLowerCase().max(160),
  senha: z.string().min(1).max(200),
});

const passwordChangeSchema = z.strictObject({
  senha_atual: z.string().min(1).max(200),
  nova_senha: z.string().max(200),
});

const INVALID_CREDENTIALS = 'E-mail ou senha inválidos.';

export async function portalLogin(slug, input, { userAgent }) {
  const { email, senha } = loginSchema.parse(input);
  const { rows } = await pool.query(
    `select pc.id, pc.condominio_id, pc.senha_hash, d.expira_em as demo_expira_em
       from portal_contas pc
       join usuarios u on u.condominio_id = pc.condominio_id and u.id = pc.usuario_id
       join condominios c on c.id = pc.condominio_id
       left join demo_sessoes d on d.id = c.demo_sessao_id
      where c.slug = $1 and c.ativo and lower(u.email) = $2 and u.ativo and pc.ativo
        and (c.demo_sessao_id is null or d.expira_em > now())`,
    [slug, email]
  );
  const conta = rows[0];
  if (!conta) {
    await consumeDummyVerification(senha);
    throw unauthorized(INVALID_CREDENTIALS);
  }
  if (!(await verifyPassword(senha, conta.senha_hash))) {
    throw unauthorized(INVALID_CREDENTIALS);
  }
  await pool.query('update portal_contas set ultimo_login_em = now() where id = $1', [conta.id]);
  return createPortalSession(conta, { userAgent, absoluteLimit: conta.demo_expira_em ?? undefined });
}

export function describePortalSession(auth) {
  const { conta } = auth;
  return {
    conta: {
      nome: conta.nome,
      primeiro_nome: conta.nome.split(' ')[0],
      email: conta.email,
      perfis: conta.perfis,
      troca_senha_obrigatoria: conta.trocaSenhaObrigatoria,
      demo: conta.isDemo,
      demo_expira_em: conta.demoExpiraEm ?? null,
    },
    condominio: { slug: conta.condominioSlug, nome: conta.condominioNome, tipo: conta.condominioTipo },
    csrfToken: auth.csrfToken,
    sessao_expira_em: auth.expiresAt,
  };
}

export async function changePortalPassword(auth, input) {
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
  const { rows } = await pool.query('select senha_hash from portal_contas where id = $1 and ativo', [
    auth.conta.id,
  ]);
  if (!rows[0] || !(await verifyPassword(atual, rows[0].senha_hash))) {
    throw unprocessable('Senha atual incorreta.', [{ campo: 'senha_atual', mensagem: 'Senha incorreta.' }]);
  }
  const hash = await hashPassword(nova);
  await withTransaction(async (client) => {
    await client.query(
      `update portal_contas set senha_hash = $2, senha_alterada_em = now(), troca_senha_obrigatoria = false
        where id = $1`,
      [auth.conta.id, hash]
    );
    await destroyPortalSessionsOf(client, auth.conta.id, auth.sessionId);
  });
}
