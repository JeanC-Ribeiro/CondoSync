import fs from 'node:fs';
import { config } from './env.js';

export function databaseSsl() {
  if (!config.database.ssl) {
    return false;
  }
  const options = { rejectUnauthorized: config.database.sslRejectUnauthorized };
  if (config.database.sslCaFile) {
    options.ca = fs.readFileSync(config.database.sslCaFile, 'utf8');
  }
  return options;
}
