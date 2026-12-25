import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertTestDatabase, databaseNameFromUrl, isTestDatabaseName } from '../../src/db/safety.js';
import { slugify } from '../../src/utils/slug.js';

describe('slug', () => {
  it('remove acentos, símbolos e hífens extras', () => {
    assert.equal(slugify('  Condomínio Ação & Cia!  '), 'condominio-acao-cia');
    assert.equal(slugify('Notícia: 2ª assembleia'), 'noticia-2-assembleia');
    assert.equal(slugify(null), '');
  });

  it('limita o tamanho sem terminar em hífen', () => {
    const slug = slugify(`${'a'.repeat(149)} b`);
    assert.ok(slug.length <= 150);
    assert.ok(!slug.endsWith('-'));
  });
});

describe('trava de banco de testes', () => {
  it('reconhece apenas bancos de teste do CondoSync', () => {
    assert.equal(isTestDatabaseName('condosync_teste'), true);
    assert.equal(isTestDatabaseName('condosync_test_ci'), true);
    assert.equal(isTestDatabaseName('condosync'), false);
    assert.equal(isTestDatabaseName('outroprojeto_teste'), false);
    assert.equal(isTestDatabaseName('condosync_teste; drop'), false);
  });

  it('extrai o nome do banco da URL de conexão', () => {
    assert.equal(databaseNameFromUrl('postgres://u:p@localhost:5433/condosync_teste'), 'condosync_teste');
    assert.equal(databaseNameFromUrl('inválida'), '');
  });

  it('recusa operações destrutivas fora do banco de teste', () => {
    assert.throws(
      () => assertTestDatabase('postgres://u:p@localhost:5433/condosync'),
      /Operação destrutiva recusada/
    );
    assert.equal(assertTestDatabase('postgres://u:p@localhost:5433/condosync_teste'), 'condosync_teste');
  });
});
