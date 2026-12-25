import { z } from 'zod';
import { isValidDateOnly, parseDateTimeInput } from '../utils/dates.js';
import { normalizeCpfOrCnpj, onlyDigits } from '../utils/documents.js';

z.config(z.locales.pt());

const ALLOWED_CONTROL_CODES = new Set([9, 10, 13]);

function isPrintable(char) {
  const code = char.charCodeAt(0);
  return ALLOWED_CONTROL_CODES.has(code) || (code >= 32 && code !== 127);
}

function cleanText(value) {
  if (typeof value !== 'string') {
    return value;
  }
  return Array.from(value).filter(isPrintable).join('').trim();
}

function emptyToNull(value) {
  const cleaned = cleanText(value);
  return cleaned === '' || cleaned === undefined ? null : cleaned;
}

export const requiredText = (max, min = 1) =>
  z.preprocess(
    cleanText,
    z
      .string({ error: 'Campo obrigatório.' })
      .min(1, 'Campo obrigatório.')
      .min(min, `Mínimo de ${min} caracteres.`)
      .max(max, `Máximo de ${max} caracteres.`)
  );

export const optionalText = (max) =>
  z.preprocess(emptyToNull, z.string().max(max, `Máximo de ${max} caracteres.`).nullable()).optional();

export const optionalEmail = z
  .preprocess((value) => {
    const cleaned = emptyToNull(value);
    return typeof cleaned === 'string' ? cleaned.toLowerCase() : cleaned;
  }, z.email('E-mail inválido.').max(160).nullable())
  .optional();

export const optionalPhone = z
  .preprocess(
    emptyToNull,
    z
      .string()
      .max(20)
      .refine((value) => {
        const digits = onlyDigits(value);
        return digits.length >= 10 && digits.length <= 13;
      }, 'Telefone inválido.')
      .nullable()
  )
  .optional();

export const optionalCep = z
  .preprocess(
    emptyToNull,
    z
      .string()
      .refine((value) => onlyDigits(value).length === 8, 'CEP inválido.')
      .transform((value) => {
        const digits = onlyDigits(value);
        return `${digits.slice(0, 5)}-${digits.slice(5)}`;
      })
      .nullable()
  )
  .optional();

export const cpfOrCnpj = z.preprocess(
  cleanText,
  z.string({ error: 'Documento obrigatório.' }).transform((value, context) => {
    const normalized = normalizeCpfOrCnpj(value);
    if (!normalized) {
      context.addIssue({ code: 'custom', message: 'CPF ou CNPJ inválido.' });
      return z.NEVER;
    }
    return normalized;
  })
);

export const optionalCpfOrCnpj = z.preprocess(emptyToNull, cpfOrCnpj.nullable()).optional();

const idNumber = z.coerce
  .number({ error: 'Identificador inválido.' })
  .int('Identificador inválido.')
  .positive('Identificador inválido.')
  .max(Number.MAX_SAFE_INTEGER, 'Identificador inválido.');
export const id = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z
    .any()
    .refine((value) => value !== undefined && value !== null, 'Campo obrigatório.')
    .pipe(idNumber)
);
export const optionalId = z.preprocess(emptyToNull, id.nullable()).optional();

export const dateOnly = z.string().refine(isValidDateOnly, 'Data inválida (use AAAA-MM-DD).');
export const optionalDateOnly = z.preprocess(emptyToNull, dateOnly.nullable()).optional();

export const dateTime = z.preprocess(
  (value) => parseDateTimeInput(value) ?? value,
  z.date({ error: 'Data e horário inválidos.' })
);
export const optionalDateTime = z.preprocess(emptyToNull, dateTime.nullable()).optional();

export const enumOf = (values, message = 'Valor inválido.') => z.enum(values, { error: message });

export const booleanField = z.boolean({ error: 'Valor booleano esperado.' });

export const queryBoolean = z.enum(['true', 'false']).transform((value) => value === 'true');

export const slugField = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Mínimo de 3 caracteres.')
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use apenas letras minúsculas, números e hífens.');

export function partialOf(schema) {
  return schema.partial().refine((value) => Object.keys(value).length > 0, 'Informe ao menos um campo.');
}
