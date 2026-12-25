import { config } from '../config/env.js';
import { tooManyRequests } from '../utils/errors.js';

export async function consumeDemoCreation(db, ctx, amount = 1) {
  if (!ctx.admin?.isDemo) {
    return;
  }
  const { rowCount } = await db.query(
    `update demo_sessoes set criacoes = criacoes + $2
      where id = $1 and criacoes + $2 <= $3 and expira_em > now()`,
    [ctx.admin.demoSessaoId, amount, config.demo.maxCreations]
  );
  if (rowCount === 0) {
    throw tooManyRequests(
      'Limite de novos registros do ambiente demonstrativo atingido. Restaure os dados para recomeçar.'
    );
  }
}

export async function consumeDemoUpload(db, ctx, bytes) {
  if (!ctx.admin?.isDemo) {
    return;
  }
  const { rowCount } = await db.query(
    `update demo_sessoes set uploads = uploads + 1, upload_bytes = upload_bytes + $2
      where id = $1 and uploads + 1 <= $3 and upload_bytes + $2 <= $4 and expira_em > now()`,
    [ctx.admin.demoSessaoId, bytes, config.demo.maxUploads, config.demo.maxUploadBytes]
  );
  if (rowCount === 0) {
    throw tooManyRequests('Limite de uploads do ambiente demonstrativo atingido.');
  }
}
