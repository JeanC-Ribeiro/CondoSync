import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { config } from '../../src/config/env.js';
import { assertTestDatabase } from '../../src/db/safety.js';
import { compareMigrations } from '../../src/db/schemaCheck.js';

assertTestDatabase(config.database.url);
assertTestDatabase(config.database.migrationUrl);

const migrator = new pg.Client({ connectionString: config.database.migrationUrl });

before(() => migrator.connect());
after(() => migrator.end());

function freePort() {
  return new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function startServer(nodeEnv, onStarted = async () => null) {
  const port = await freePort();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['src/server.js'], {
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        CONDOSYNC_SKIP_DOTENV: '1',
        NODE_ENV: nodeEnv,
        HOST: '127.0.0.1',
        PORT: String(port),
        DATABASE_URL: config.database.url,
        SESSION_SECRET: 'segredo-exclusivo-do-teste-de-inicializacao-0123456789',
        DEMO_ENABLED: 'false',
        LOG_LEVEL: 'info',
        STORAGE_LOCAL_DIR: 'storage/tmp/test-uploads',
      },
    });
    let output = '';
    const timer = setTimeout(() => finish('timeout'), 20000);
    let finished = false;
    async function finish(state) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const probe =
        state === 'started' ? await onStarted(`http://127.0.0.1:${port}`).catch((error) => error) : null;
      child.kill();
      resolve({ state, output, probe });
    }
    const collect = (chunk) => {
      output += chunk;
      if (output.includes('servidor_iniciado')) finish('started');
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('exit', (code) => finish(`exit:${code}`));
  });
}

async function withTamperedMigration(sql, work) {
  const { rows } = await migrator.query(
    'select version, name, checksum from schema_migrations order by version desc limit 1'
  );
  const original = rows[0];
  await migrator.query(sql, [original.version]);
  try {
    return await work(original);
  } finally {
    await migrator.query(
      `insert into schema_migrations (version, name, checksum) values ($1, $2, $3)
       on conflict (version) do update set checksum = excluded.checksum`,
      [original.version, original.name, original.checksum]
    );
  }
}

describe('verificação das migrations na inicialização', () => {
  it('classifica migrations pendentes, alteradas e desconhecidas', () => {
    const files = [
      { version: '001', name: '001_a.sql', checksum: 'x' },
      { version: '002', name: '002_b.sql', checksum: 'y' },
      { version: '003', name: '003_c.sql', checksum: 'z' },
    ];
    const result = compareMigrations(files, [
      { version: '001', name: '001_a.sql', checksum: 'x' },
      { version: '002', name: '002_b.sql', checksum: 'outro' },
      { version: '009', name: '009_futura.sql', checksum: 'w' },
    ]);
    assert.deepEqual(result, {
      pending: ['003_c.sql'],
      divergent: ['002_b.sql'],
      unknown: ['009_futura.sql'],
    });
  });

  it('inicia em produção quando o banco está atualizado e exige revalidação dos arquivos do aplicativo', async () => {
    const result = await startServer('production', async (origin) => {
      const headers = {};
      for (const path of [
        '/blog/js/portal.js',
        '/admin/js/app.js',
        '/assets/css/tokens.css',
        '/vendor/bootstrap/css/bootstrap.min.css',
      ]) {
        const response = await fetch(origin + path);
        headers[path] = [response.status, response.headers.get('cache-control')];
      }
      return headers;
    });
    assert.equal(result.state, 'started', result.output);
    assert.deepEqual(result.probe['/blog/js/portal.js'], [200, 'public, max-age=0']);
    assert.deepEqual(result.probe['/admin/js/app.js'], [200, 'public, max-age=0']);
    assert.deepEqual(result.probe['/assets/css/tokens.css'], [200, 'public, max-age=0']);
    assert.deepEqual(result.probe['/vendor/bootstrap/css/bootstrap.min.css'], [200, 'public, max-age=86400']);
  });

  it('recusa iniciar em produção com migration pendente', async () => {
    await withTamperedMigration('delete from schema_migrations where version = $1', async (original) => {
      const result = await startServer('production');
      assert.equal(result.state, 'exit:1', result.output);
      assert.match(result.output, /migrations_inconsistentes/);
      assert.ok(result.output.includes(`pendentes: ${original.name}`));
    });
  });

  it('recusa iniciar em produção com migration alterada depois de aplicada', async () => {
    await withTamperedMigration(
      `update schema_migrations set checksum = repeat('0', 64) where version = $1`,
      async (original) => {
        const result = await startServer('production');
        assert.equal(result.state, 'exit:1', result.output);
        assert.ok(result.output.includes(`alteradas após aplicação: ${original.name}`));
      }
    );
  });

  it('em desenvolvimento inicia e apresenta o diagnóstico', async () => {
    await withTamperedMigration('delete from schema_migrations where version = $1', async (original) => {
      const result = await startServer('development');
      assert.equal(result.state, 'started', result.output);
      assert.match(result.output, /"level":"warn","message":"migrations_inconsistentes"/);
      assert.ok(result.output.includes(original.name));
    });
  });
});
