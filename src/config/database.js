import pg from 'pg';
import { config } from './env.js';
import { databaseSsl } from './ssl.js';

pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => Number(value));
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export function createPool(connectionString, max = config.database.poolMax) {
  const pool = new pg.Pool({
    connectionString,
    max,
    ssl: databaseSsl(),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    options: '-c timezone=UTC',
  });
  pool.on('error', (error) => {
    console.error(`[db] erro em conexão ociosa: ${error.message}`);
  });
  return pool;
}

export const pool = createPool(config.database.url);

export function query(text, params = []) {
  return pool.query(text, params);
}

export async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

export async function closePool() {
  await pool.end();
}
