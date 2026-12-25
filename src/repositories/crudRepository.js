const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

function assertIdentifier(name) {
  if (!IDENTIFIER.test(name)) {
    throw new Error(`Identificador SQL inválido: ${name}`);
  }
  return name;
}

export class ParamList {
  constructor(initial = []) {
    this.values = [...initial];
  }

  add(value) {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

function escapeLike(term) {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function buildWhere(def, condominioId, options, params) {
  const clauses = [`${def.alias}.condominio_id = ${params.add(condominioId)}`];
  if (options.activeState === 'ativos') {
    clauses.push(`${def.alias}.ativo`);
  } else if (options.activeState === 'inativos') {
    clauses.push(`not ${def.alias}.ativo`);
  }
  for (const scope of def.scopes ?? []) {
    clauses.push(scope(params));
  }
  if (options.search && def.searchColumns?.length) {
    const placeholder = params.add(`%${escapeLike(options.search)}%`);
    const searchable = def.searchColumns.map((column) => `coalesce(${column}::text, '')`).join(` || ' ' || `);
    clauses.push(`(${searchable}) ilike ${placeholder}`);
  }
  for (const [name, value] of Object.entries(options.filters ?? {})) {
    const filter = def.filters?.[name];
    if (filter && value !== undefined) {
      clauses.push(filter.where(params.add(value), params));
    }
  }
  return clauses.join(' and ');
}

export async function listRecords(db, def, condominioId, options) {
  const params = new ParamList();
  const where = buildWhere(def, condominioId, options, params);
  const sortColumn = def.sortColumns[options.sort] ?? def.sortColumns[def.defaultSort];
  const direction = options.order === 'desc' ? 'desc' : 'asc';
  const countResult = await db.query(
    `select count(*)::int as total from ${def.fromSql} where ${where}`,
    params.values
  );
  const limit = params.add(options.pageSize);
  const offset = params.add((options.page - 1) * options.pageSize);
  const { rows } = await db.query(
    `select ${def.selectSql} from ${def.fromSql} where ${where}
      order by ${sortColumn} ${direction} nulls last, ${def.alias}.id ${direction}
      limit ${limit} offset ${offset}`,
    params.values
  );
  return { rows, total: countResult.rows[0].total };
}

export async function findRecord(db, def, condominioId, id, { includeInactive = false } = {}) {
  const params = new ParamList([condominioId, id]);
  const scopes = (def.scopes ?? []).map((scope) => `and ${scope(params)}`).join(' ');
  const active = includeInactive ? '' : `and ${def.alias}.ativo`;
  const { rows } = await db.query(
    `select ${def.selectSql} from ${def.fromSql}
      where ${def.alias}.condominio_id = $1 and ${def.alias}.id = $2 ${active} ${scopes}`,
    params.values
  );
  return rows[0] ?? null;
}

export async function insertRecord(db, table, condominioId, data) {
  const columns = Object.keys(data).map(assertIdentifier);
  const params = new ParamList([condominioId]);
  const placeholders = columns.map((column) => params.add(data[column]));
  const { rows } = await db.query(
    `insert into ${assertIdentifier(table)} (condominio_id${columns.map((c) => `, ${c}`).join('')})
     values ($1${placeholders.map((p) => `, ${p}`).join('')}) returning id`,
    params.values
  );
  return rows[0].id;
}

export async function updateRecord(db, table, condominioId, id, data) {
  const columns = Object.keys(data).map(assertIdentifier);
  if (columns.length === 0) {
    return true;
  }
  const params = new ParamList([condominioId, id]);
  const assignments = columns.map((column) => `${column} = ${params.add(data[column])}`);
  const { rowCount } = await db.query(
    `update ${assertIdentifier(table)} set ${assignments.join(', ')} where condominio_id = $1 and id = $2`,
    params.values
  );
  return rowCount > 0;
}

export async function setRecordActive(db, table, condominioId, id, active) {
  const { rowCount } = await db.query(
    `update ${assertIdentifier(table)} set ativo = $3 where condominio_id = $1 and id = $2 and ativo <> $3`,
    [condominioId, id, active]
  );
  return rowCount > 0;
}

export async function lockRecord(db, table, condominioId, id) {
  const { rows } = await db.query(
    `select * from ${assertIdentifier(table)} where condominio_id = $1 and id = $2 for update`,
    [condominioId, id]
  );
  return rows[0] ?? null;
}

export async function referenceIsActive(db, reference, condominioId, id) {
  const extra = reference.where ? `and ${reference.where}` : '';
  const active = reference.activeColumn === false ? '' : 'and ativo';
  const { rowCount } = await db.query(
    `select 1 from ${assertIdentifier(reference.table)} where condominio_id = $1 and id = $2 ${active} ${extra}`,
    [condominioId, id]
  );
  return rowCount > 0;
}
