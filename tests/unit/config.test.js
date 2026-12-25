import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
