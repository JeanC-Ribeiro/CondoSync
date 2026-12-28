import pg from 'pg';

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const forbidden = {
  'criar tabela': 'create table public.teste_segregacao (id integer)',
  'alterar tabela': 'alter table public.condominios add column teste_segregacao integer',
  'assumir o papel do migrator': 'set role condosync_migrator',
  'assumir o papel do superusuário': 'set role condosync_bootstrap',
  'apagar a auditoria': 'delete from public.auditoria where false',
  'alterar o histórico de migrations': 'delete from public.schema_migrations where false',
};

try {
  const { rows } = await client.query('select current_user as papel');
  if (rows[0].papel !== 'condosync_app') {
    throw new Error('A aplicação não está conectada com o papel condosync_app.');
  }
  for (const [name, sql] of Object.entries(forbidden)) {
    await client.query('begin');
    const code = await client.query(sql).then(
      () => 'permitido',
      (error) => error.code
    );
    await client.query('rollback');
    if (code !== '42501') {
      throw new Error(`Operação não recusada por permissão: ${name} (${code}).`);
    }
    console.log(`OK    a aplicação não pode ${name}`);
  }
} finally {
  await client.end();
}
