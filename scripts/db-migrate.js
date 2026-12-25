import { config } from '../src/config/env.js';
import { migrateUp, migrationStatus } from '../src/db/migrator.js';
import { databaseNameFromUrl } from '../src/db/safety.js';

async function main() {
  const command = process.argv[2] || 'up';
  const url = config.database.migrationUrl;
  console.log(`Banco alvo: ${databaseNameFromUrl(url)}`);
  if (command === 'up') {
    await migrateUp(url);
    return;
  }
  if (command === 'status') {
    const status = await migrationStatus(url);
    for (const item of status) {
      const state = item.applied
        ? item.checksumMatches
          ? 'aplicada'
          : 'ALTERADA APÓS APLICAÇÃO'
        : 'pendente';
      console.log(`${item.name.padEnd(32)} ${state}`);
    }
    return;
  }
  console.log('Uso: node scripts/db-migrate.js up|status');
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
