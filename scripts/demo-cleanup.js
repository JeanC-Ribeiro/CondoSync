import { closePool } from '../src/config/database.js';
import { cleanupExpiredDemos } from '../src/services/demoService.js';

async function main() {
  const result = await cleanupExpiredDemos();
  console.log(`Sessões demonstrativas expiradas removidas: ${result.demos}`);
  console.log(`Sessões de login expiradas removidas: ${result.sessions}`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(closePool);
