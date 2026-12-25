import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const PARAMS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 64;

export const PASSWORD_RULES = {
  minLength: 10,
  maxLength: 128,
  pattern: /^(?=.*[A-Za-z])(?=.*\d).+$/,
  description: 'A senha deve ter entre 10 e 128 caracteres, com letras e números.',
};

export function isStrongPassword(password) {
  return (
    typeof password === 'string' &&
    password.length >= PASSWORD_RULES.minLength &&
    password.length <= PASSWORD_RULES.maxLength &&
    PASSWORD_RULES.pattern.test(password)
  );
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH, PARAMS);
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, n, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(String(password), Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: PARAMS.maxmem,
  });
  return crypto.timingSafeEqual(key, expected);
}

const DUMMY_HASH_PROMISE = hashPassword(crypto.randomBytes(16).toString('hex'));

export async function consumeDummyVerification(password) {
  await verifyPassword(password, await DUMMY_HASH_PROMISE);
  return false;
}
