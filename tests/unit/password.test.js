import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPassword, isStrongPassword, verifyPassword } from '../../src/services/passwordService.js';
import { hashToken } from '../../src/services/sessionService.js';

describe('senhas', () => {
  it('aplica a política de força', () => {
    assert.equal(isStrongPassword('SenhaSegura2026'), true);
    assert.equal(isStrongPassword('curta1'), false);
    assert.equal(isStrongPassword('somenteletrasaqui'), false);
    assert.equal(isStrongPassword('12345678901'), false);
    assert.equal(isStrongPassword(`a1${'x'.repeat(127)}`), false);
    assert.equal(isStrongPassword(undefined), false);
  });

  it('gera hash scrypt com sal aleatório e verifica corretamente', async () => {
    const first = await hashPassword('SenhaSegura2026');
    const second = await hashPassword('SenhaSegura2026');
    assert.match(first, /^scrypt\$/);
    assert.notEqual(first, second);
    assert.equal(first.includes('SenhaSegura2026'), false);
    assert.equal(await verifyPassword('SenhaSegura2026', first), true);
    assert.equal(await verifyPassword('SenhaErrada2026', first), false);
  });

  it('recusa hashes malformados sem lançar exceção', async () => {
    assert.equal(await verifyPassword('SenhaSegura2026', 'texto-qualquer'), false);
    assert.equal(await verifyPassword('SenhaSegura2026', null), false);
  });
});

describe('tokens de sessão', () => {
  it('armazena apenas um hash determinístico do token', () => {
    const hash = hashToken('token-de-exemplo');
    assert.match(hash, /^[0-9a-f]{64}$/);
    assert.equal(hash, hashToken('token-de-exemplo'));
    assert.notEqual(hash, hashToken('outro-token'));
  });
});
