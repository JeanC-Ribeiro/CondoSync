import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { describe, it } from 'node:test';

const SCRIPT = `
const { databaseSsl } = await import('./src/config/ssl.js');
console.log(JSON.stringify(databaseSsl()));
`;

function loadConfig(overrides) {
  const env = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    CONDOSYNC_SKIP_DOTENV: '1',
    DATABASE_URL: 'postgres://usuario:senha@localhost:5432/condosync',
    SESSION_SECRET: 'segredo-de-teste-com-mais-de-trinta-e-dois-caracteres',
    ...overrides,
  };
  return spawnSync(process.execPath, ['--input-type=module', '-e', SCRIPT], { env, encoding: 'utf8' });
}

function templateValues(file) {
  return Object.fromEntries(
    fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.includes('='))
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])
  );
}

function runSetup(overrides) {
  return spawnSync(process.execPath, ['scripts/db-setup.js'], {
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      NODE_ENV: 'production',
      PG_ADMIN_URL: 'postgres://administrador:valor-ficticio@127.0.0.1:1/postgres',
      CONDOSYNC_MIGRATOR_PASSWORD: 'valor-ficticio-do-migrator',
      CONDOSYNC_APP_PASSWORD: 'valor-ficticio-da-aplicacao',
      ...overrides,
    },
    encoding: 'utf8',
  });
}

describe('credenciais do banco em produção', () => {
  const local = templateValues('.env.example');
  const compose = templateValues('docker/compose.env.example');

  it('carrega a configuração sem as credenciais de migrations', () => {
    const result = loadConfig({ NODE_ENV: 'production' });
    assert.equal(result.status, 0, result.stderr);
  });

  it('recusa as senhas de exemplo nas URLs de conexão sem exibi-las', () => {
    const passwords = [
      new URL(local.DATABASE_URL).password,
      compose.POSTGRES_PASSWORD,
      compose.CONDOSYNC_MIGRATOR_PASSWORD,
      compose.CONDOSYNC_APP_PASSWORD,
    ];
    for (const password of passwords) {
      for (const name of ['DATABASE_URL', 'MIGRATION_DATABASE_URL']) {
        const url = `postgres://usuario:${password}@localhost:5432/condosync`;
        const result = loadConfig({ NODE_ENV: 'production', [name]: url });
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, new RegExp(`Senha de exemplo do banco.*: ${name}`));
        assert.ok(!result.stderr.includes(password));
      }
    }
  });

  it('aceita as senhas de exemplo fora de produção', () => {
    const result = loadConfig({ DATABASE_URL: local.DATABASE_URL });
    assert.equal(result.status, 0, result.stderr);
  });

  it('recusa as senhas de exemplo na preparação do banco antes de conectar', () => {
    const cases = {
      PG_ADMIN_URL: `postgres://administrador:${compose.POSTGRES_PASSWORD}@127.0.0.1:1/postgres`,
      CONDOSYNC_MIGRATOR_PASSWORD: compose.CONDOSYNC_MIGRATOR_PASSWORD,
      CONDOSYNC_APP_PASSWORD: compose.CONDOSYNC_APP_PASSWORD,
    };
    for (const [name, value] of Object.entries(cases)) {
      const result = runSetup({ [name]: value });
      assert.equal(result.status, 1);
      assert.match(result.stderr, new RegExp(`Senha de exemplo do banco.*: ${name}`));
      assert.ok(!result.stderr.includes(value));
    }
    assert.doesNotMatch(runSetup({}).stderr, /Senha de exemplo/);
  });
});

describe('configuração de TLS do PostgreSQL', () => {
  it('não usa TLS quando DATABASE_SSL está desligado', () => {
    const result = loadConfig({});
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'false');
  });

  it('valida o certificado por padrão quando DATABASE_SSL está ligado', () => {
    const result = loadConfig({ DATABASE_SSL: 'true', NODE_ENV: 'production' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { rejectUnauthorized: true });
  });

  it('recusa desativar a validação do certificado em produção', () => {
    const result = loadConfig({
      DATABASE_SSL: 'true',
      DATABASE_SSL_REJECT_UNAUTHORIZED: 'false',
      NODE_ENV: 'production',
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /certificado do PostgreSQL/);
  });

  it('recusa os segredos de sessão de exemplo em produção', () => {
    for (const secret of [
      'GERE_UM_VALOR_ALEATORIO_COM_PELO_MENOS_32_CARACTERES',
      'gere-um-valor-aleatorio-com-pelo-menos-32-caracteres',
    ]) {
      const result = loadConfig({ NODE_ENV: 'production', SESSION_SECRET: secret });
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /SESSION_SECRET padrão/);
    }
  });

  it('mantém o ambiente demonstrativo ligado quando a variável não é informada', () => {
    const result = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "const { config } = await import('./src/config/env.js'); console.log(JSON.stringify([config.demo.enabled, config.database.ssl]));",
      ],
      {
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          CONDOSYNC_SKIP_DOTENV: '1',
          DATABASE_URL: 'postgres://usuario:senha@localhost:5432/condosync',
          SESSION_SECRET: 'segredo-de-teste-com-mais-de-trinta-e-dois-caracteres',
        },
        encoding: 'utf8',
      }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), [true, false]);
  });
});
