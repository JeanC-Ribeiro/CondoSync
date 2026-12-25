import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { databaseSsl } from '../config/ssl.js';

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '..', '..', 'db', 'migrations');
const LOCK_KEY = 74_210_031;

export function listMigrationFiles() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => /^\d{3}_[a-z0-9_]+\.sql$/.test(file))
    .sort()
    .map((file) => {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      return {
        version: file.slice(0, 3),
        name: file,
        sql,
        checksum: crypto.createHash('sha256').update(sql).digest('hex'),
      };
    });
}

async function ensureMigrationsTable(client) {
  await client.query(`
    create table if not exists schema_migrations (
      version char(3) primary key,
      name varchar(120) not null,
      checksum char(64) not null,
      applied_at timestamptz not null default now()
    )
  `);
}

async function appliedMigrations(client) {
  const { rows } = await client.query(
    'select version, name, checksum, applied_at from schema_migrations order by version'
  );
  return new Map(rows.map((row) => [row.version, row]));
}

export async function migrationStatus(connectionString) {
  const client = new pg.Client({ connectionString, ssl: databaseSsl() });
  await client.connect();
  try {
    await ensureMigrationsTable(client);
    const applied = await appliedMigrations(client);
    return listMigrationFiles().map((migration) => {
      const record = applied.get(migration.version);
      return {
        name: migration.name,
        applied: Boolean(record),
        appliedAt: record?.applied_at ?? null,
        checksumMatches: record ? record.checksum === migration.checksum : null,
      };
    });
  } finally {
    await client.end();
  }
}

export async function migrateUp(connectionString, log = console.log) {
  const client = new pg.Client({ connectionString, ssl: databaseSsl() });
  await client.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [LOCK_KEY]);
    await ensureMigrationsTable(client);
    const applied = await appliedMigrations(client);
    const pending = [];
    for (const migration of listMigrationFiles()) {
      const record = applied.get(migration.version);
      if (record && record.checksum !== migration.checksum) {
        throw new Error(`A migration ${migration.name} foi alterada depois de aplicada.`);
      }
      if (!record) {
        pending.push(migration);
      }
    }
    for (const migration of pending) {
      await client.query('begin');
      try {
        await client.query(migration.sql);
        await client.query('insert into schema_migrations (version, name, checksum) values ($1, $2, $3)', [
          migration.version,
          migration.name,
          migration.checksum,
        ]);
        await client.query('commit');
        log(`Aplicada: ${migration.name}`);
      } catch (error) {
        await client.query('rollback');
        throw new Error(`Falha em ${migration.name}: ${error.message}`, { cause: error });
      }
    }
    if (pending.length === 0) {
      log('Nenhuma migration pendente.');
    }
    return pending.map((migration) => migration.name);
  } finally {
    await client.query('select pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    await client.end();
  }
}
