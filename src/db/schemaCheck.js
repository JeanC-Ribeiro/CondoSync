import { listMigrationFiles } from './migrator.js';

export function compareMigrations(files, appliedRows) {
  const applied = new Map(appliedRows.map((row) => [row.version, row]));
  const known = new Set(files.map((file) => file.version));
  return {
    pending: files.filter((file) => !applied.has(file.version)).map((file) => file.name),
    divergent: files
      .filter((file) => applied.has(file.version) && applied.get(file.version).checksum !== file.checksum)
      .map((file) => file.name),
    unknown: appliedRows.filter((row) => !known.has(row.version)).map((row) => row.name),
  };
}

export async function inspectSchema(runQuery) {
  const { rows } = await runQuery("select to_regclass('public.schema_migrations') is not null as existe");
  const appliedRows = rows[0].existe
    ? (await runQuery('select version, name, checksum from schema_migrations order by version')).rows
    : [];
  const result = compareMigrations(listMigrationFiles(), appliedRows);
  return { ...result, ok: result.pending.length + result.divergent.length + result.unknown.length === 0 };
}

export function describeSchemaProblems(result) {
  const parts = [];
  if (result.pending.length) parts.push(`pendentes: ${result.pending.join(', ')}`);
  if (result.divergent.length) parts.push(`alteradas após aplicação: ${result.divergent.join(', ')}`);
  if (result.unknown.length)
    parts.push(`aplicadas no banco e ausentes no código: ${result.unknown.join(', ')}`);
  return parts.join('; ');
}
