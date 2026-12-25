import pg from 'pg';
import { config } from '../src/config/env.js';
import { databaseSsl } from '../src/config/ssl.js';
import { migrationStatus } from '../src/db/migrator.js';
import { databaseNameFromUrl } from '../src/db/safety.js';

const GLOBAL_TABLES = new Set([
  'schema_migrations',
  'tipos_usuario',
  'tipos_zona',
  'status_chamado',
  'demo_sessoes',
  'condominios',
  'administradores',
  'admin_condominios',
  'sessoes',
]);

const TENANT_EXCEPTIONS = new Set(['arquivo_conteudos']);

const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
}

async function verifyMigrations() {
  const status = await migrationStatus(config.database.migrationUrl);
  const pending = status.filter((item) => !item.applied).map((item) => item.name);
  const changed = status.filter((item) => item.applied && !item.checksumMatches).map((item) => item.name);
  check('Migrations aplicadas', pending.length === 0, pending.join(', '));
  check('Checksums das migrations', changed.length === 0, changed.join(', '));
}

async function verifyTenantColumns(client) {
  const { rows } = await client.query(`
    select t.table_name,
           exists (select 1 from information_schema.columns c
                    where c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = 'condominio_id') as has_tenant,
           exists (select 1 from information_schema.columns c
                    where c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = 'id') as has_id,
           exists (select 1 from pg_constraint k
                    join pg_class r on r.oid = k.conrelid
                   where r.relname = t.table_name and k.contype in ('u', 'p')
                     and (select array_agg(a.attname::text order by a.attname)
                            from unnest(k.conkey) as key(attnum)
                            join pg_attribute a on a.attrelid = k.conrelid and a.attnum = key.attnum) @> array['condominio_id', 'id']) as has_composite_key
      from information_schema.tables t
     where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
     order by t.table_name`);
  for (const row of rows.filter(
    (item) => !GLOBAL_TABLES.has(item.table_name) && !TENANT_EXCEPTIONS.has(item.table_name)
  )) {
    check(`Tabela ${row.table_name} possui condominio_id`, row.has_tenant);
  }
  const referenced = await client.query(`
    select distinct dst.relname as tabela
      from pg_constraint k join pg_class dst on dst.oid = k.confrelid
     where k.contype = 'f' and dst.relnamespace = 'public'::regnamespace`);
  const referencedTables = new Set(referenced.rows.map((item) => item.tabela));
  for (const row of rows.filter(
    (item) => referencedTables.has(item.table_name) && item.has_tenant && item.has_id
  )) {
    check(`Tabela referenciada ${row.table_name} possui unique (condominio_id, id)`, row.has_composite_key);
  }
}

async function verifyCompositeForeignKeys(client) {
  const { rows } = await client.query(`
    select src.relname as tabela, dst.relname as referencia, k.conname,
           (select array_agg(a.attname::text) from unnest(k.conkey) key(attnum)
              join pg_attribute a on a.attrelid = k.conrelid and a.attnum = key.attnum) as colunas
      from pg_constraint k
      join pg_class src on src.oid = k.conrelid
      join pg_class dst on dst.oid = k.confrelid
     where k.contype = 'f' and src.relnamespace = 'public'::regnamespace`);
  const singleColumnTenantRefs = rows.filter(
    (row) =>
      !GLOBAL_TABLES.has(row.tabela) &&
      !TENANT_EXCEPTIONS.has(row.tabela) &&
      !GLOBAL_TABLES.has(row.referencia) &&
      row.referencia !== 'administradores' &&
      !row.colunas.includes('condominio_id')
  );
  check(
    'FKs entre entidades de negócio são compostas por condominio_id',
    singleColumnTenantRefs.length === 0,
    singleColumnTenantRefs.map((row) => `${row.tabela}.${row.conname}`).join(', ')
  );
}

const VOTE_TRIGGERS = ['enquete_votos_eleitor_chave', 'enquete_votos_protecao', 'enquete_votos_exclusao'];

async function verifyVoteTriggers(client) {
  const { rows } = await client.query(
    `select tgname from pg_trigger where tgrelid = 'enquete_votos'::regclass and not tgisinternal and tgenabled <> 'D'`
  );
  const active = new Set(rows.map((row) => row.tgname));
  const missing = VOTE_TRIGGERS.filter((name) => !active.has(name));
  check('Gatilhos de integridade dos votos ativos', missing.length === 0, missing.join(', '));
}

async function verifyAppRole() {
  const appClient = new pg.Client({ connectionString: config.database.url, ssl: databaseSsl() });
  await appClient.connect();
  try {
    const { rows } = await appClient.query(`
      select current_user as usuario,
             has_database_privilege(current_database(), 'CREATE') as pode_criar_schema,
             has_schema_privilege('public', 'CREATE') as pode_criar_tabela,
             (select rolsuper from pg_roles where rolname = current_user) as superusuario,
             has_table_privilege('auditoria', 'UPDATE') or has_table_privilege('auditoria', 'DELETE') as altera_auditoria,
             has_table_privilege('schema_migrations', 'INSERT') or has_table_privilege('schema_migrations', 'UPDATE')
               or has_table_privilege('schema_migrations', 'DELETE') as altera_migrations,
             (select count(*)::int from information_schema.tables t
               where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
                 and pg_get_userbyid((select relowner from pg_class where oid = ('public.' || quote_ident(t.table_name))::regclass)) = current_user) as tabelas_proprias`);
    const role = rows[0];
    check(`Papel da aplicação (${role.usuario}) não é superusuário`, !role.superusuario);
    check('Papel da aplicação não cria objetos no schema public', !role.pode_criar_tabela);
    check('Papel da aplicação não é dono de tabelas', role.tabelas_proprias === 0);
    check('Papel da aplicação não altera nem apaga a auditoria', !role.altera_auditoria);
    check('Papel da aplicação não altera o histórico de migrations', !role.altera_migrations);
  } finally {
    await appClient.end();
  }
}

async function main() {
  console.log(`Banco verificado: ${databaseNameFromUrl(config.database.migrationUrl)}`);
  await verifyMigrations();
  const client = new pg.Client({ connectionString: config.database.migrationUrl, ssl: databaseSsl() });
  await client.connect();
  try {
    await verifyTenantColumns(client);
    await verifyCompositeForeignKeys(client);
    await verifyVoteTriggers(client);
  } finally {
    await client.end();
  }
  await verifyAppRole();
  for (const result of results) {
    console.log(
      `${result.ok ? 'OK   ' : 'FALHA'} ${result.name}${result.detail ? ` — ${result.detail}` : ''}`
    );
  }
  const failures = results.filter((result) => !result.ok).length;
  console.log(`\n${results.length - failures}/${results.length} verificações aprovadas.`);
  if (failures > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
