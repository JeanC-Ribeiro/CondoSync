import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = path.resolve(import.meta.dirname, '..');
const localDir = path.join(projectRoot, '.local');
const dataDir = path.join(localDir, 'pgdata');
const logFile = path.join(localDir, 'pg.log');
const port = process.env.LOCAL_PG_PORT || '5433';
const binDir = process.env.PG_BIN || 'C:\\Program Files\\PostgreSQL\\18\\bin';
const executable = process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl';
const pgCtl = path.join(binDir, executable);

function run(args) {
  const result = spawnSync(pgCtl, args, { stdio: 'inherit' });
  process.exitCode = result.status ?? 1;
}

function main() {
  const command = process.argv[2];
  if (!fs.existsSync(dataDir)) {
    console.log(
      `Cluster local não encontrado em ${dataDir}. Consulte docs/deploy.md (seção "Cluster local").`
    );
    process.exitCode = 1;
    return;
  }
  if (command === 'start') {
    run([
      '-D',
      dataDir,
      '-l',
      logFile,
      '-o',
      `-p ${port} -c listen_addresses=localhost -c timezone=UTC`,
      '-w',
      'start',
    ]);
  } else if (command === 'stop') {
    run(['-D', dataDir, '-m', 'fast', 'stop']);
  } else if (command === 'status') {
    run(['-D', dataDir, 'status']);
  } else {
    console.log('Uso: node scripts/local-cluster.js start|stop|status');
    process.exitCode = 1;
  }
}

main();
