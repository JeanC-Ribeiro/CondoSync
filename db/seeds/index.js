import { buildCondominioDataset, condominioRowFromTemplate, SHOWCASE_TEMPLATES } from './builder.js';

async function insertCondominio(db, values) {
  const columns = Object.keys(values);
  const { rows } = await db.query(
    `insert into condominios (${columns.join(', ')}) values (${columns.map((_, index) => `$${index + 1}`).join(', ')}) returning id`,
    columns.map((column) => values[column])
  );
  return rows[0].id;
}

export async function seedShowcase(db, { adminId = null, log = () => {} } = {}) {
  const created = [];
  for (const templateKey of SHOWCASE_TEMPLATES) {
    const row = condominioRowFromTemplate(templateKey, { origem: 'seed' });
    const existing = await db.query('select id from condominios where slug = $1', [row.slug]);
    if (existing.rowCount > 0) {
      log(`Condomínio "${row.nome}" já existe — mantido sem duplicação.`);
      continue;
    }
    await db.query('begin');
    try {
      const condominioId = await insertCondominio(db, row);
      await buildCondominioDataset(db, templateKey, condominioId, adminId);
      await db.query('commit');
      created.push({ id: condominioId, slug: row.slug });
      log(`Condomínio "${row.nome}" criado com dados fictícios.`);
    } catch (error) {
      await db.query('rollback');
      throw error;
    }
  }
  return created;
}

export async function refreshShowcase(db, { adminId = null, log = () => {} } = {}) {
  const { rows } = await db.query(`select id, nome from condominios where origem = 'seed'`);
  for (const row of rows) {
    await db.query('delete from condominios where id = $1 and origem = $2', [row.id, 'seed']);
    log(`Condomínio de demonstração "${row.nome}" removido para recriação.`);
  }
  return seedShowcase(db, { adminId, log });
}

export async function createDemoCondominios(db, { demoSessaoId, token, adminId }) {
  const ids = [];
  for (const templateKey of SHOWCASE_TEMPLATES) {
    const base = condominioRowFromTemplate(templateKey);
    const condominioId = await insertCondominio(db, {
      ...base,
      slug: `${base.slug}-demo-${token}`,
      origem: 'demo',
      demo_sessao_id: demoSessaoId,
    });
    await buildCondominioDataset(db, templateKey, condominioId, adminId);
    ids.push(condominioId);
  }
  return ids;
}
