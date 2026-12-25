import { createApp } from './app.js';
import { config } from './config/env.js';
import { closePool, query } from './config/database.js';
import { describeSchemaProblems, inspectSchema } from './db/schemaCheck.js';
import { cleanupExpiredDemos } from './services/demoService.js';
import { logger } from './utils/logger.js';

async function verifySchema() {
  try {
    const result = await inspectSchema(query);
    if (result.ok) {
      return true;
    }
    const detail = describeSchemaProblems(result);
    if (config.isProduction) {
      logger.error('migrations_inconsistentes', { detalhe: detail, acao: 'execute npm run db:migrate' });
      return false;
    }
    logger.warn('migrations_inconsistentes', { detalhe: detail, acao: 'execute npm run db:migrate' });
    return true;
  } catch (error) {
    if (config.isProduction) {
      logger.error('falha_verificacao_schema', { error: error.message });
      return false;
    }
    logger.warn('falha_verificacao_schema', { error: error.message });
    return true;
  }
}

async function runCleanup() {
  try {
    const result = await cleanupExpiredDemos();
    if (result.demos > 0 || result.sessions > 0) {
      logger.info('limpeza_concluida', result);
    }
  } catch (error) {
    logger.error('falha_limpeza', { error: error.message });
  }
}

async function start() {
  if (!(await verifySchema())) {
    await closePool().catch(() => {});
    process.exitCode = 1;
    return;
  }

  const app = createApp({ rateLimitMultiplier: config.rateLimitMultiplier });
  const server = app.listen(config.port, config.host, () => {
    logger.info('servidor_iniciado', {
      url: `http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`,
      ambiente: config.env,
    });
  });

  const cleanupTimer = setInterval(runCleanup, Math.max(1, config.demo.cleanupIntervalMinutes) * 60000);
  cleanupTimer.unref();
  runCleanup();

  let closing = false;
  function shutdown(signal) {
    if (closing) {
      return;
    }
    closing = true;
    logger.info('encerrando', { signal });
    clearInterval(cleanupTimer);
    server.close(async () => {
      await closePool().catch(() => {});
      process.exit(0);
    });
    server.closeIdleConnections();
    setTimeout(() => process.exit(1), 10000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start();
