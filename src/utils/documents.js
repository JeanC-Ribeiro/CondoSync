export function onlyDigits(value) {
  return String(value ?? '').replace(/\D/g, '');
}

function allSameDigits(digits) {
  return /^(\d)\1+$/.test(digits);
}

function cpfCheckDigit(digits) {
  const length = digits.length;
  let sum = 0;
  for (let index = 0; index < length; index += 1) {
    sum += Number(digits[index]) * (length + 1 - index);
  }
  const rest = (sum * 10) % 11;
  return rest === 10 ? 0 : rest;
}

function cnpjCheckDigit(digits) {
  const weights =
    digits.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((total, weight, index) => total + Number(digits[index]) * weight, 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

function appendCheckDigits(base, checkDigit) {
  const first = checkDigit(base);
  const withFirst = `${base}${first}`;
  return `${withFirst}${checkDigit(withFirst)}`;
}

export function isValidCpf(value) {
  const digits = onlyDigits(value);
  return (
    digits.length === 11 &&
    !allSameDigits(digits) &&
    appendCheckDigits(digits.slice(0, 9), cpfCheckDigit) === digits
  );
}

export function isValidCnpj(value) {
  const digits = onlyDigits(value);
  return (
    digits.length === 14 &&
    !allSameDigits(digits) &&
    appendCheckDigits(digits.slice(0, 12), cnpjCheckDigit) === digits
  );
}

export function formatCpf(value) {
  const d = onlyDigits(value);
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
}

export function formatCnpj(value) {
  const d = onlyDigits(value);
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12, 14)}`;
}

export function normalizeCpfOrCnpj(value) {
  const digits = onlyDigits(value);
  if (isValidCpf(digits)) {
    return formatCpf(digits);
  }
  if (isValidCnpj(digits)) {
    return formatCnpj(digits);
  }
  return null;
}

export function fictionalCpf(seed) {
  const base = String(900000000 + (seed % 99999999)).slice(-9);
  return formatCpf(appendCheckDigits(base, cpfCheckDigit));
}

export function fictionalCnpj(seed) {
  const base = `${String(90000000 + (seed % 9999999)).slice(-8)}0001`;
  return formatCnpj(appendCheckDigits(base, cnpjCheckDigit));
}
