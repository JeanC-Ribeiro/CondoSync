import '../tests/setup-env.js';
import { config } from '../src/config/env.js';
import { migrateUp } from '../src/db/migrator.js';
import { assertTestDatabase } from '../src/db/safety.js';

async function main() {
  const name = assertTestDatabase(config.database.migrationUrl);
  assertTestDatabase(config.database.url);
  console.log(`Banco de testes: ${name}`);
  await migrateUp(config.database.migrationUrl);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
