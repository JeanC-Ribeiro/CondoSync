import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config/env.js';
import { pool } from '../config/database.js';

const STATIC_DIR = path.join(config.projectRoot, 'public', 'assets', 'seed');
const KEY_PATTERN = /^[a-z0-9-]+\.(webp|jpg|png)$/;

function safePath(baseDir, key) {
  if (!KEY_PATTERN.test(key)) {
    throw new Error('Chave de armazenamento inválida.');
  }
  const resolved = path.resolve(baseDir, key);
  if (!resolved.startsWith(path.resolve(baseDir) + path.sep)) {
    throw new Error('Caminho de armazenamento fora do diretório permitido.');
  }
  return resolved;
}

const localDriver = {
  name: 'local',
  async put(key, buffer, visibility) {
    const dir = path.join(config.storage.localDir, visibility);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(safePath(dir, key), buffer, { flag: 'wx' });
  },
  async get(key, visibility) {
    return fs.readFile(safePath(path.join(config.storage.localDir, visibility), key));
  },
  async remove(key, visibility) {
    await fs.rm(safePath(path.join(config.storage.localDir, visibility), key), { force: true });
  },
};

const databaseDriver = {
  name: 'database',
  async put(_key, buffer, _visibility, { db, arquivoId }) {
    await db.query('insert into arquivo_conteudos (arquivo_id, dados) values ($1, $2)', [arquivoId, buffer]);
  },
  async get(_key, _visibility, arquivoId) {
    const { rows } = await pool.query('select dados from arquivo_conteudos where arquivo_id = $1', [
      arquivoId,
    ]);
    if (!rows[0]) {
      throw new Error('Conteúdo do arquivo ausente.');
    }
    return rows[0].dados;
  },
  async remove() {},
};

const staticDriver = {
  name: 'static',
  async put() {
    throw new Error('O armazenamento estático é somente leitura.');
  },
  async get(key) {
    return fs.readFile(safePath(STATIC_DIR, key));
  },
  async remove() {},
};

const DRIVERS = { local: localDriver, database: databaseDriver, static: staticDriver };

export function storageDriver(name = config.storage.driver) {
  const driver = DRIVERS[name];
  if (!driver) {
    throw new Error(`Driver de armazenamento desconhecido: ${name}`);
  }
  return driver;
}

export async function readStoredFile(arquivo) {
  return storageDriver(arquivo.driver).get(arquivo.chave, arquivo.visibilidade, arquivo.id);
}

export async function removeStoredFile(arquivo) {
  await storageDriver(arquivo.driver).remove(arquivo.chave, arquivo.visibilidade);
}

export function staticSeedPath(key) {
  return safePath(STATIC_DIR, key);
}
