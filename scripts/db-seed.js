import { closePool, pool } from '../src/config/database.js';
import { config } from '../src/config/env.js';
import { databaseNameFromUrl } from '../src/db/safety.js';
import { refreshShowcase, seedShowcase } from '../db/seeds/index.js';
import { hashPassword, isStrongPassword, PASSWORD_RULES } from '../src/services/passwordService.js';

async function ensureSeedAdmin(client) {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    return null;
  }
  if (!isStrongPassword(password)) {
    throw new Error(`SEED_ADMIN_PASSWORD inválida. ${PASSWORD_RULES.description}`);
  }
  const existing = await client.query('select id from administradores where lower(email) = $1', [email]);
  if (existing.rowCount > 0) {
    console.log('Administrador geral de seed já existe — mantido.');
    return existing.rows[0].id;
  }
  const { rows } = await client.query(
    `insert into administradores (nome, email, senha_hash, papel) values ($1, $2, $3, 'plataforma') returning id`,
    [
      process.env.SEED_ADMIN_NAME?.trim() || 'Administrador da Plataforma',
      email,
      await hashPassword(password),
    ]
  );
  console.log('Administrador geral criado a partir de SEED_ADMIN_EMAIL.');
  return rows[0].id;
}

async function main() {
  const refresh = process.argv.includes('--refresh');
  console.log(`Banco alvo: ${databaseNameFromUrl(config.database.url)}`);
  const client = await pool.connect();
  try {
    const adminId = await ensureSeedAdmin(client);
    const action = refresh ? refreshShowcase : seedShowcase;
    const created = await action(client, { adminId, log: console.log });
    console.log(`Seed concluída. Condomínios criados nesta execução: ${created.length}.`);
  } finally {
    client.release();
    await closePool();
  }
}

main().catch(async (error) => {
  console.error(`Falha na seed: ${error.message}`);
  process.exitCode = 1;
  await closePool().catch(() => {});
});
