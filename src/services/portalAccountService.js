import crypto from 'node:crypto';
import { pool, withTransaction } from '../config/database.js';
import { notFound, unprocessable } from '../utils/errors.js';
import { recordAudit } from './auditService.js';
import { hashPassword } from './passwordService.js';
import { perfisDe, perfisSql } from './portalIdentity.js';
import { destroyPortalSessionsOf } from './portalSessionService.js';

const LETTERS = 'abcdefghjkmnpqrstuvwxyz';
const DIGITS = '23456789';

function randomFrom(alphabet, length) {
  return Array.from({ length }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
}

export function generateTemporaryPassword() {
  return [randomFrom(LETTERS, 4), randomFrom(DIGITS, 4), randomFrom(LETTERS + DIGITS, 4)].join('-');
}

async function loadPerson(db, ctx, usuarioId) {
  const { rows } = await db.query(
    `select u.id, u.nome, u.email, u.ativo, ${perfisSql('u', 'c')},
            pc.id as conta_id, pc.ativo as conta_ativa, pc.troca_senha_obrigatoria, pc.ultimo_login_em,
            pc.criado_em as conta_criada_em
       from usuarios u join condominios c on c.id = u.condominio_id
       left join portal_contas pc on pc.condominio_id = u.condominio_id and pc.usuario_id = u.id
      where u.condominio_id = $1 and u.id = $2`,
    [ctx.condominioId, usuarioId]
  );
  if (!rows[0]) {
    throw notFound('Pessoa não encontrada.');
  }
  return rows[0];
}

function describe(person) {
  return {
    usuario_id: person.id,
    email: person.email,
    perfis: perfisDe(person),
    situacao: person.conta_id ? (person.conta_ativa ? 'ativo' : 'desativado') : 'sem_acesso',
    troca_senha_obrigatoria: person.conta_id ? person.troca_senha_obrigatoria : null,
    ultimo_login_em: person.ultimo_login_em ?? null,
    habilitado_em: person.conta_criada_em ?? null,
  };
}

export async function getPortalAccess(ctx, usuarioId) {
  return describe(await loadPerson(pool, ctx, usuarioId));
}

export async function grantPortalAccess(ctx, usuarioId) {
  const senha = generateTemporaryPassword();
  const hash = await hashPassword(senha);
  return withTransaction(async (client) => {
    const person = await loadPerson(client, ctx, usuarioId);
    if (!person.ativo) {
      throw unprocessable('Pessoa inativa não pode acessar o portal.');
    }
    if (!person.email) {
      throw unprocessable('Cadastre um e-mail para a pessoa antes de habilitar o acesso ao portal.', [
        { campo: 'email', mensagem: 'E-mail obrigatório para o acesso ao portal.' },
      ]);
    }
    if (perfisDe(person).length === 0) {
      throw unprocessable(
        'O acesso ao portal exige vínculo ativo com uma unidade residencial ou com uma empresa do condomínio.'
      );
    }
    const { rows } = await client.query(
      `insert into portal_contas (condominio_id, usuario_id, senha_hash, troca_senha_obrigatoria, ativo, habilitado_por_admin_id)
       values ($1, $2, $3, true, true, $4)
       on conflict (condominio_id, usuario_id) do update
         set senha_hash = excluded.senha_hash, troca_senha_obrigatoria = true, ativo = true,
             habilitado_por_admin_id = excluded.habilitado_por_admin_id, senha_alterada_em = now()
       returning id`,
      [ctx.condominioId, usuarioId, hash, ctx.admin.id]
    );
    await destroyPortalSessionsOf(client, rows[0].id);
    await recordAudit(client, ctx, {
      entidade: 'usuarios',
      registroId: usuarioId,
      acao: 'acesso_portal',
      detalhes: { operacao: person.conta_id ? 'nova_senha' : 'habilitar' },
    });
    const updated = await loadPerson(client, ctx, usuarioId);
    return { ...describe(updated), senha_temporaria: senha };
  });
}

export async function revokePortalAccess(ctx, usuarioId) {
  return withTransaction(async (client) => {
    const person = await loadPerson(client, ctx, usuarioId);
    if (!person.conta_id || !person.conta_ativa) {
      throw notFound('Esta pessoa não possui acesso ativo ao portal.');
    }
    await client.query('update portal_contas set ativo = false where id = $1', [person.conta_id]);
    await destroyPortalSessionsOf(client, person.conta_id);
    await recordAudit(client, ctx, {
      entidade: 'usuarios',
      registroId: usuarioId,
      acao: 'acesso_portal',
      detalhes: { operacao: 'desativar' },
    });
    return describe(await loadPerson(client, ctx, usuarioId));
  });
}
