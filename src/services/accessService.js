import { query } from '../config/database.js';

const CONDOMINIO_SUMMARY = `c.id, c.nome, c.slug, c.tipo, c.ativo, c.origem, c.demo_sessao_id`;

export async function findAccessibleCondominio(admin, condominioId) {
  if (admin.papel === 'plataforma') {
    const { rows } = await query(
      `select ${CONDOMINIO_SUMMARY} from condominios c where c.id = $1 and c.origem <> 'demo'`,
      [condominioId]
    );
    return rows[0] ?? null;
  }
  const { rows } = await query(
    `select ${CONDOMINIO_SUMMARY}
       from condominios c
       join admin_condominios ac on ac.condominio_id = c.id
      where c.id = $1 and ac.admin_id = $2`,
    [condominioId, admin.id]
  );
  return rows[0] ?? null;
}

export async function listAccessibleCondominios(admin, { includeInactive = false } = {}) {
  const activeFilter = includeInactive ? '' : 'and c.ativo';
  if (admin.papel === 'plataforma') {
    const { rows } = await query(
      `select ${CONDOMINIO_SUMMARY} from condominios c where c.origem <> 'demo' ${activeFilter} order by c.nome`
    );
    return rows;
  }
  const { rows } = await query(
    `select ${CONDOMINIO_SUMMARY}
       from condominios c
       join admin_condominios ac on ac.condominio_id = c.id
      where ac.admin_id = $1 ${activeFilter}
      order by c.nome`,
    [admin.id]
  );
  return rows;
}
