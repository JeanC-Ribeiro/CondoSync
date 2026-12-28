const EXAMPLE_SESSION_SECRETS = [
  'GERE_UM_VALOR_ALEATORIO_COM_PELO_MENOS_32_CARACTERES',
  'gere-um-valor-aleatorio-com-pelo-menos-32-caracteres',
];

const EXAMPLE_DATABASE_PASSWORDS = [
  'TROQUE_ESTA_SENHA',
  'defina-uma-senha-forte-para-o-superusuario-do-container',
  'defina-uma-senha-forte-para-o-migrator',
  'defina-uma-senha-forte-para-a-aplicacao',
];

export function isExampleSessionSecret(value) {
  return EXAMPLE_SESSION_SECRETS.includes(value);
}

export function assertNoExampleDatabasePasswords(values, names) {
  const rejected = names.filter((name) =>
    EXAMPLE_DATABASE_PASSWORDS.some((password) => values[name]?.includes(password))
  );
  if (rejected.length > 0) {
    throw new Error(`Senha de exemplo do banco não pode ser utilizada em produção: ${rejected.join(', ')}`);
  }
}
