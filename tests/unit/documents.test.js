import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  fictionalCnpj,
  fictionalCpf,
  formatCnpj,
  formatCpf,
  isValidCnpj,
  isValidCpf,
  normalizeCpfOrCnpj,
  onlyDigits,
} from '../../src/utils/documents.js';

describe('documentos', () => {
  it('extrai apenas dígitos', () => {
    assert.equal(onlyDigits('529.982.247-25'), '52998224725');
    assert.equal(onlyDigits(null), '');
  });

  it('valida CPF pelos dígitos verificadores', () => {
    assert.equal(isValidCpf('529.982.247-25'), true);
    assert.equal(isValidCpf('529.982.247-24'), false);
    assert.equal(isValidCpf('111.111.111-11'), false);
    assert.equal(isValidCpf('1234'), false);
  });

  it('valida CNPJ pelos dígitos verificadores', () => {
    assert.equal(isValidCnpj('11.222.333/0001-81'), true);
    assert.equal(isValidCnpj('11.222.333/0001-80'), false);
    assert.equal(isValidCnpj('00.000.000/0000-00'), false);
  });

  it('formata e normaliza documentos', () => {
    assert.equal(formatCpf('52998224725'), '529.982.247-25');
    assert.equal(formatCnpj('11222333000181'), '11.222.333/0001-81');
    assert.equal(normalizeCpfOrCnpj('52998224725'), '529.982.247-25');
    assert.equal(normalizeCpfOrCnpj('11222333000181'), '11.222.333/0001-81');
    assert.equal(normalizeCpfOrCnpj('123'), null);
  });

  it('gera documentos fictícios válidos e determinísticos', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      assert.equal(isValidCpf(fictionalCpf(seed)), true);
      assert.equal(isValidCnpj(fictionalCnpj(seed)), true);
    }
    assert.equal(fictionalCpf(7), fictionalCpf(7));
    assert.notEqual(fictionalCpf(7), fictionalCpf(8));
  });
});
