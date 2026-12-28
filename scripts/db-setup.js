import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { assertNoExampleDatabasePasswords } from '../src/config/exampleCredentials.js';

const projectRoot = path.resolve(import.meta.dirname, '..');
const envPath = path.join(projectRoot, '.env');

const MIGRATOR_ROLE = 'condosync_migrator';
const APP_ROLE = 'condosync_app';
const DATABASES = ['condosync', 'condosync_teste'];

function parseArgs(argv) {
  return {
    writeEnv: argv.includes('--write-env'),
    help: argv.includes('--help'),
  };
}

function printHelp() {
  console.log(`Uso: npm run db:setup -- [--write-env]

Variáveis necessárias:
  PG_ADMIN_URL   URL de um usuário PostgreSQL com permissão CREATEROLE e CREATEDB.
                 Exemplo: postgres://postgres:SENHA@localhost:5432/postgres

Variáveis opcionais:
  CONDOSYNC_MIGRATOR_PASSWORD  senha do papel ${MIGRATOR_ROLE} (gerada se ausente)
  CONDOSYNC_APP_PASSWORD       senha do papel ${APP_ROLE} (gerada se ausente)

O script cria apenas recursos inexistentes. Nenhum banco ou papel existente é removido ou alterado,
exceto a concessão de privilégios do CondoSync nos bancos condosync e condosync_teste.`);
}

function generatePassword() {
  return crypto.randomBytes(24).toString('base64url');
}

function quoteIdent(value) {
  return `"${value.replace(/"/g, '""')}"`;
}

function quoteLiteral(value) {
  return `'${value.replace(/'/g, "''")}'`;
}

async function roleExists(client, role) {
  const { rowCount } = await client.query('select 1 from pg_roles where rolname = $1', [role]);
  return rowCount > 0;
}

async function databaseExists(client, database) {
  const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [database]);
  return rowCount > 0;
}

async function ensureRole(client, role, password) {
  if (await roleExists(client, role)) {
    console.log(`Papel ${role} já existe — mantido sem alterações.`);
    return false;
  }
  await client.query(
    `create role ${quoteIdent(role)} login password ${quoteLiteral(password)} nosuperuser nocreatedb nocreaterole noinherit`
  );
  console.log(`Papel ${role} criado.`);
  return true;
}

async function ensureDatabase(client, database) {
  if (await databaseExists(client, database)) {
    console.log(`Banco ${database} já existe — mantido sem alterações.`);
    return;
  }
  await client.query(
    `create database ${quoteIdent(database)} owner ${quoteIdent(MIGRATOR_ROLE)} encoding 'UTF8' template template0`
  );
  console.log(`Banco ${database} criado.`);
}

async function grantPrivileges(adminUrl, database) {
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    const { rows } = await client.query(
      'select pg_catalog.pg_get_userbyid(datdba) as owner from pg_database where datname = $1',
      [database]
    );
    if (rows[0]?.owner !== MIGRATOR_ROLE) {
      console.log(`Banco ${database} não pertence a ${MIGRATOR_ROLE} — privilégios não alterados.`);
      return;
    }
    await client.query(`revoke all on database ${quoteIdent(database)} from public`);
    await client.query(
      `grant connect, temporary on database ${quoteIdent(database)} to ${quoteIdent(APP_ROLE)}`
    );
    await client.query(`alter schema public owner to ${quoteIdent(MIGRATOR_ROLE)}`);
    await client.query(`revoke create on schema public from public`);
    await client.query(`grant usage on schema public to ${quoteIdent(APP_ROLE)}`);
    await client.query(
      `alter default privileges for role ${quoteIdent(MIGRATOR_ROLE)} in schema public grant select, insert, update, delete on tables to ${quoteIdent(APP_ROLE)}`
    );
    await client.query(
      `alter default privileges for role ${quoteIdent(MIGRATOR_ROLE)} in schema public grant usage, select on sequences to ${quoteIdent(APP_ROLE)}`
    );
    await client.query(
      `alter default privileges for role ${quoteIdent(MIGRATOR_ROLE)} in schema public grant execute on functions to ${quoteIdent(APP_ROLE)}`
    );
    console.log(`Privilégios do CondoSync aplicados em ${database}.`);
  } finally {
    await client.end();
  }
}

function buildUrl(adminUrl, role, password, database) {
  const url = new URL(adminUrl);
  url.username = role;
  url.password = password;
  url.pathname = `/${database}`;
  return url.toString();
}

function writeEnvFile(adminUrl, migratorPassword, appPassword) {
  if (fs.existsSync(envPath)) {
    console.log('.env já existe — não foi sobrescrito. Atualize as URLs manualmente se necessário.');
    return;
  }
  const template = fs.readFileSync(path.join(projectRoot, '.env.example'), 'utf8');
  const replacements = {
    DATABASE_URL: buildUrl(adminUrl, APP_ROLE, appPassword, 'condosync'),
    MIGRATION_DATABASE_URL: buildUrl(adminUrl, MIGRATOR_ROLE, migratorPassword, 'condosync'),
    TEST_DATABASE_URL: buildUrl(adminUrl, APP_ROLE, appPassword, 'condosync_teste'),
    TEST_MIGRATION_DATABASE_URL: buildUrl(adminUrl, MIGRATOR_ROLE, migratorPassword, 'condosync_teste'),
    SESSION_SECRET: crypto.randomBytes(48).toString('base64url'),
  };
  const content = template
    .split(/\r?\n/)
    .map((line) => {
      const key = line.split('=')[0];
      return key in replacements ? `${key}=${replacements[key]}` : line;
    })
    .join('\n');
  fs.writeFileSync(envPath, content, { mode: 0o600 });
  console.log('.env criado com as credenciais geradas (arquivo ignorado pelo Git).');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }
  const adminUrl = process.env.PG_ADMIN_URL;
  if (!adminUrl) {
    printHelp();
    process.exitCode = 1;
    return;
  }
  if (process.env.NODE_ENV === 'production') {
    assertNoExampleDatabasePasswords(process.env, [
      'PG_ADMIN_URL',
      'CONDOSYNC_MIGRATOR_PASSWORD',
      'CONDOSYNC_APP_PASSWORD',
    ]);
  }
  const migratorPassword = process.env.CONDOSYNC_MIGRATOR_PASSWORD || generatePassword();
  const appPassword = process.env.CONDOSYNC_APP_PASSWORD || generatePassword();

  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  let createdMigrator = false;
  let createdApp = false;
  try {
    createdMigrator = await ensureRole(client, MIGRATOR_ROLE, migratorPassword);
    createdApp = await ensureRole(client, APP_ROLE, appPassword);
    for (const database of DATABASES) {
      await ensureDatabase(client, database);
    }
  } finally {
    await client.end();
  }
  for (const database of DATABASES) {
    await grantPrivileges(adminUrl, database);
  }
  if (args.writeEnv) {
    if (createdMigrator && createdApp) {
      writeEnvFile(adminUrl, migratorPassword, appPassword);
    } else {
      console.log(
        'Papéis já existiam: as senhas atuais não são conhecidas pelo script e o .env não foi gerado.'
      );
    }
  }
}

main().catch((error) => {
  console.error(`Falha na preparação do banco: ${error.message}`);
  process.exitCode = 1;
});
