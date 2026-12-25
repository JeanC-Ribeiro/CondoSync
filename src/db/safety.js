export function databaseNameFromUrl(connectionString) {
  try {
    return decodeURIComponent(new URL(connectionString).pathname.replace(/^\//, ''));
  } catch {
    return '';
  }
}

export function isTestDatabaseName(name) {
  return /^condosync_(teste|test)(_[a-z0-9]+)?$/.test(name);
}

export function assertTestDatabase(connectionString) {
  const name = databaseNameFromUrl(connectionString);
  if (!isTestDatabaseName(name)) {
    throw new Error(`Operação destrutiva recusada: "${name}" não é um banco de testes do CondoSync.`);
  }
  return name;
}
