import { parseArgs } from 'node:util';
import { closePool, pool } from '../src/config/database.js';
import { updateAdmin } from '../src/services/adminService.js';
import { canPrompt, promptNewPassword } from './lib/prompt.js';

const SYSTEM_ACTOR = { id: 0 };

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      reativar: { type: 'boolean', default: false },
    },
  });
  if (!values.email) {
    console.log('Uso: npm run admin:password -- --email admin@exemplo.com [--reativar]');
    console.log('A nova senha é digitada sem eco no terminal ou lida de ADMIN_PASSWORD.');
    process.exitCode = 1;
    return;
  }
  const { rows } = await pool.query(
    'select id, email, papel, ativo from administradores where lower(email) = lower($1) and demo_sessao_id is null',
    [values.email.trim()]
  );
  const admin = rows[0];
  if (!admin) {
    throw new Error('Administrador não encontrado (contas da demonstração não podem ser alteradas).');
  }
  let senha = process.env.ADMIN_PASSWORD;
  if (!senha) {
    if (!canPrompt()) {
      throw new Error('Terminal não interativo: defina ADMIN_PASSWORD para informar a nova senha.');
    }
    senha = await promptNewPassword();
  }
  await updateAdmin(SYSTEM_ACTOR, admin.id, { senha });
  if (values.reativar && !admin.ativo) {
    await pool.query('update administradores set ativo = true where id = $1', [admin.id]);
  }
  console.log(
    `Senha atualizada para ${admin.email} (${admin.papel}). Sessões abertas dessa conta foram encerradas.`
  );
  if (!admin.ativo && !values.reativar) {
    console.log('Atenção: a conta está inativa. Use --reativar para permitir o acesso.');
  }
}

main()
  .catch((error) => {
    console.error(`Falha ao alterar a senha: ${error.issues?.[0]?.message ?? error.message}`);
    process.exitCode = 1;
  })
  .finally(() => closePool().catch(() => {}));
