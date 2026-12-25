import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import {
  cpfOrCnpj,
  dateTime,
  id,
  optionalCep,
  optionalEmail,
  optionalId,
  optionalPhone,
  partialOf,
  requiredText,
  slugField,
} from '../../src/validators/common.js';

function firstMessage(schema, value) {
  const result = schema.safeParse(value);
  return result.success ? null : result.error.issues[0].message;
}

describe('validadores compartilhados', () => {
  it('normaliza texto, removendo caracteres de controle', () => {
    assert.equal(requiredText(20).parse('  Nome\u0000 Válido  '), 'Nome Válido');
    assert.equal(firstMessage(requiredText(20), '   '), 'Campo obrigatório.');
    assert.equal(firstMessage(requiredText(5), 'muito longo'), 'Máximo de 5 caracteres.');
  });

  it('distingue identificador ausente de inválido', () => {
    assert.equal(firstMessage(id, ''), 'Campo obrigatório.');
    assert.equal(firstMessage(id, undefined), 'Campo obrigatório.');
    assert.equal(firstMessage(id, 'abc'), 'Identificador inválido.');
    assert.equal(firstMessage(id, -3), 'Identificador inválido.');
    assert.equal(id.parse('42'), 42);
    assert.equal(optionalId.parse(''), null);
  });

  it('valida contatos e endereço', () => {
    assert.equal(optionalEmail.parse('Pessoa@Example.COM'), 'pessoa@example.com');
    assert.equal(firstMessage(optionalEmail, 'sem-arroba'), 'E-mail inválido.');
    assert.equal(optionalPhone.parse('(11) 95555-1220'), '(11) 95555-1220');
    assert.equal(firstMessage(optionalPhone, '123'), 'Telefone inválido.');
    assert.equal(optionalCep.parse('80000000'), '80000-000');
    assert.equal(optionalEmail.parse(''), null);
  });

  it('valida e formata CPF ou CNPJ', () => {
    assert.equal(cpfOrCnpj.parse('52998224725'), '529.982.247-25');
    assert.equal(firstMessage(cpfOrCnpj, '11111111111'), 'CPF ou CNPJ inválido.');
  });

  it('converte data e hora local para UTC', () => {
    assert.equal(dateTime.parse('2026-05-01T08:00').toISOString(), '2026-05-01T11:00:00.000Z');
    assert.equal(firstMessage(dateTime, '01/05/2026'), 'Data e horário inválidos.');
  });

  it('restringe slugs', () => {
    assert.equal(slugField.parse('Residencial-Aurora'), 'residencial-aurora');
    assert.ok(firstMessage(slugField, 'com espaço'));
    assert.ok(firstMessage(slugField, '-inicio'));
  });

  it('exige ao menos um campo em atualizações parciais e bloqueia campos extras', () => {
    const schema = z.strictObject({ nome: requiredText(20) });
    assert.equal(firstMessage(partialOf(schema), {}), 'Informe ao menos um campo.');
    assert.equal(partialOf(schema).safeParse({ condominio_id: 2 }).success, false);
  });
});
