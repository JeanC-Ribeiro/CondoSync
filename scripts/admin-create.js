import crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import { closePool, pool } from '../src/config/database.js';
import { createAdmin } from '../src/services/adminService.js';
import { canPrompt, promptNewPassword } from './lib/prompt.js';

function generatePassword() {
  return `Cs${crypto.randomBytes(12).toString('base64url')}9`;
}

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      nome: { type: 'string' },
      papel: { type: 'string', default: 'plataforma' },
      condominios: { type: 'string', default: '' },
      'gerar-senha': { type: 'boolean', default: false },
    },
  });
  if (!values.email || !values.nome) {
    console.log(
      'Uso: npm run admin:create -- --email admin@exemplo.com --nome "Nome" [--papel plataforma|condominio] [--condominios slug1,slug2] [--gerar-senha]'
    );
    console.log(
      'Senha: digitada sem eco no terminal; em execução não interativa use ADMIN_PASSWORD ou --gerar-senha (exibida uma única vez).'
    );
    process.exitCode = 1;
    return;
  }
  const slugs = values.condominios
    .split(',')
    .map((slug) => slug.trim())
    .filter(Boolean);
  let condominioIds = [];
  if (slugs.length > 0) {
    const { rows } = await pool.query(
      `select id, slug from condominios where slug = any($1::text[]) and origem <> 'demo'`,
      [slugs]
    );
    const missing = slugs.filter((slug) => !rows.some((row) => row.slug === slug));
    if (missing.length > 0) {
      throw new Error(`Condomínios não encontrados: ${missing.join(', ')}`);
    }
    condominioIds = rows.map((row) => row.id);
  }
  let senha = process.env.ADMIN_PASSWORD;
  let generated = false;
  if (!senha && canPrompt() && !values['gerar-senha']) {
    senha = await promptNewPassword();
  }
  if (!senha) {
    senha = generatePassword();
    generated = true;
  }
  const admin = await createAdmin({
    nome: values.nome,
    email: values.email,
    papel: values.papel,
    senha,
    condominio_ids: condominioIds,
  });
  console.log(`Administrador criado: ${admin.email} (${admin.papel}).`);
  if (generated) {
    console.log(`Senha gerada (anote agora, ela não será exibida novamente): ${senha}`);
  }
}

main()
  .catch((error) => {
    console.error(`Falha ao criar administrador: ${error.issues?.[0]?.message ?? error.message}`);
    process.exitCode = 1;
  })
  .finally(() => closePool().catch(() => {}));
