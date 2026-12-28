import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { assertNoExampleDatabasePasswords, isExampleSessionSecret } from './exampleCredentials.js';

const projectRoot = path.resolve(import.meta.dirname, '..', '..');

function loadDotEnv() {
  const envFile = path.join(projectRoot, '.env');
  if (process.env.CONDOSYNC_SKIP_DOTENV !== '1' && fs.existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
}

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const integer = (fallback) => z.coerce.number().int().nonnegative().default(fallback);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: integer(3001),
  HOST: z.string().default('127.0.0.1'),
  TRUST_PROXY: z.string().default('0'),
  PUBLIC_URL: z.string().url().default('http://localhost:3001'),
  ADMIN_URL: z.string().url().default('http://localhost:3001/admin'),
  ALLOWED_ORIGINS: z.string().default('http://localhost:3001,http://127.0.0.1:3001'),
  DATABASE_URL: z.string().min(1),
  MIGRATION_DATABASE_URL: z.string().optional(),
  TEST_DATABASE_URL: z.string().optional(),
  TEST_MIGRATION_DATABASE_URL: z.string().optional(),
  DATABASE_SSL: booleanString.default(false),
  DATABASE_SSL_REJECT_UNAUTHORIZED: booleanString.default(true),
  DATABASE_SSL_CA_FILE: z.string().optional(),
  DATABASE_POOL_MAX: integer(10),
  SESSION_SECRET: z.string().min(32),
  SESSION_IDLE_MINUTES: integer(120),
  SESSION_ABSOLUTE_HOURS: integer(12),
  STORAGE_DRIVER: z.enum(['local', 'database']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('storage/uploads'),
  UPLOAD_MAX_BYTES: integer(3 * 1024 * 1024),
  DEMO_ENABLED: booleanString.default(true),
  DEMO_SESSION_MINUTES: integer(120),
  DEMO_MAX_ACTIVE_SESSIONS: integer(60),
  DEMO_MAX_CREATIONS: integer(150),
  DEMO_MAX_UPLOADS: integer(12),
  DEMO_MAX_UPLOAD_BYTES: integer(15 * 1024 * 1024),
  DEMO_CLEANUP_INTERVAL_MINUTES: integer(10),
  RATE_LIMIT_MULTIPLIER: z.coerce.number().int().min(1).max(1000).default(1),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
});

function resolveTestDatabase(values) {
  if (values.NODE_ENV !== 'test') {
    return values;
  }
  if (!values.TEST_DATABASE_URL) {
    throw new Error('TEST_DATABASE_URL é obrigatório quando NODE_ENV=test.');
  }
  return {
    ...values,
    DATABASE_URL: values.TEST_DATABASE_URL,
    MIGRATION_DATABASE_URL: values.TEST_MIGRATION_DATABASE_URL || values.TEST_DATABASE_URL,
  };
}

function parseTrustProxy(raw) {
  if (/^\d+$/.test(raw)) {
    return Number(raw);
  }
  if (raw === 'true') {
    return true;
  }
  if (raw === 'false') {
    return false;
  }
  return raw;
}

function buildConfig() {
  loadDotEnv();
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Configuração inválida. Verifique as variáveis: ${fields}`);
  }
  const values = resolveTestDatabase(parsed.data);
  const isProduction = values.NODE_ENV === 'production';
  if (isProduction && isExampleSessionSecret(values.SESSION_SECRET)) {
    throw new Error('SESSION_SECRET padrão não pode ser utilizado em produção.');
  }
  if (isProduction) {
    assertNoExampleDatabasePasswords(values, ['DATABASE_URL', 'MIGRATION_DATABASE_URL']);
  }
  if (isProduction && values.DATABASE_SSL && !values.DATABASE_SSL_REJECT_UNAUTHORIZED) {
    throw new Error('A validação do certificado do PostgreSQL não pode ser desativada em produção.');
  }
  if (isProduction && values.RATE_LIMIT_MULTIPLIER !== 1) {
    throw new Error('RATE_LIMIT_MULTIPLIER só pode ser alterado fora de produção.');
  }
  return Object.freeze({
    env: values.NODE_ENV,
    isProduction,
    isTest: values.NODE_ENV === 'test',
    port: values.PORT,
    rateLimitMultiplier: values.RATE_LIMIT_MULTIPLIER,
    host: values.HOST,
    trustProxy: parseTrustProxy(values.TRUST_PROXY),
    publicUrl: values.PUBLIC_URL.replace(/\/$/, ''),
    adminUrl: values.ADMIN_URL.replace(/\/$/, ''),
    allowedOrigins: values.ALLOWED_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    database: {
      url: values.DATABASE_URL,
      migrationUrl: values.MIGRATION_DATABASE_URL || values.DATABASE_URL,
      ssl: values.DATABASE_SSL,
      sslRejectUnauthorized: values.DATABASE_SSL_REJECT_UNAUTHORIZED,
      sslCaFile: values.DATABASE_SSL_CA_FILE ? path.resolve(projectRoot, values.DATABASE_SSL_CA_FILE) : null,
      poolMax: values.DATABASE_POOL_MAX,
    },
    session: {
      secret: values.SESSION_SECRET,
      idleMinutes: values.SESSION_IDLE_MINUTES,
      absoluteHours: values.SESSION_ABSOLUTE_HOURS,
      cookieName: isProduction ? '__Host-condosync_sid' : 'condosync_sid',
      portalCookieName: isProduction ? '__Host-condosync_portal_sid' : 'condosync_portal_sid',
    },
    storage: {
      driver: values.STORAGE_DRIVER,
      localDir: path.resolve(projectRoot, values.STORAGE_LOCAL_DIR),
      maxBytes: values.UPLOAD_MAX_BYTES,
    },
    demo: {
      enabled: values.DEMO_ENABLED,
      sessionMinutes: values.DEMO_SESSION_MINUTES,
      maxActiveSessions: values.DEMO_MAX_ACTIVE_SESSIONS,
      maxCreations: values.DEMO_MAX_CREATIONS,
      maxUploads: values.DEMO_MAX_UPLOADS,
      maxUploadBytes: values.DEMO_MAX_UPLOAD_BYTES,
      cleanupIntervalMinutes: values.DEMO_CLEANUP_INTERVAL_MINUTES,
    },
    logLevel: values.LOG_LEVEL,
    projectRoot,
  });
}

export const config = buildConfig();
