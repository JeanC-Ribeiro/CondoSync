import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { closePool } from '../../src/config/database.js';
import { buildTwoTenants, createBasics, createTestApp, tenantUrl } from '../helpers/context.js';

const app = createTestApp();

after(closePool);

describe('CRUD genérico com exclusão lógica', () => {
  let ctx;
  let data;
  const url = (path) => tenantUrl(ctx.condoA, path);

  before(async () => {
    ctx = await buildTwoTenants(app);
    data = await createBasics(ctx.adminA, ctx.condoA);
  });

  it('cria, consulta, atualiza, inativa e reativa um registro', async () => {
    const created = await ctx.adminA.post(url('/prestadores'), {
      nome: 'Oficina Fictícia de Reparos',
      tipo_pessoa: 'PJ',
      documento: '11.222.333/0001-81',
      especialidade: 'Serralheria',
      telefone: '(41) 3333-4444',
    });
    assert.equal(created.status, 201);
    const id = created.body.data.id;
    const fetched = await ctx.adminA.get(url(`/prestadores/${id}`));
    assert.equal(fetched.body.data.especialidade, 'Serralheria');
    const updated = await ctx.adminA.patch(url(`/prestadores/${id}`), {
      especialidade: 'Serralheria e solda',
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.especialidade, 'Serralheria e solda');
    assert.ok(new Date(updated.body.data.atualizado_em) >= new Date(created.body.data.atualizado_em));
    const inactivated = await ctx.adminA.delete(url(`/prestadores/${id}`));
    assert.equal(inactivated.body.data.ativo, false);
    const list = await ctx.adminA.get(url('/prestadores'));
    assert.ok(list.body.data.every((item) => item.id !== id));
    const inactiveList = await ctx.adminA.get(url('/prestadores?ativo=inativos'));
    assert.ok(inactiveList.body.data.some((item) => item.id === id));
    const editInactive = await ctx.adminA.patch(url(`/prestadores/${id}`), { especialidade: 'Outra' });
    assert.equal(editInactive.status, 409);
    const reactivated = await ctx.adminA.post(url(`/prestadores/${id}/reativar`));
    assert.equal(reactivated.body.data.ativo, true);
  });

  it('valida campos obrigatórios, formatos e documentos', async () => {
    const missing = await ctx.adminA.post(url('/moradores'), {});
    assert.equal(missing.status, 400);
    assert.ok(missing.body.error.details.some((detail) => detail.campo === 'nome'));
    const badEmail = await ctx.adminA.post(url('/moradores'), { nome: 'Pessoa Fictícia', email: 'invalido' });
    assert.equal(badEmail.status, 400);
    const badCpf = await ctx.adminA.post(url('/moradores'), {
      nome: 'Pessoa Fictícia',
      documento: '123.456.789-00',
    });
    assert.equal(badCpf.status, 400);
    const cnpjForResident = await ctx.adminA.post(url('/moradores'), {
      nome: 'Pessoa Fictícia',
      documento: '11.222.333/0001-81',
    });
    assert.equal(cnpjForResident.status, 422);
    const futureBirth = await ctx.adminA.post(url('/moradores'), {
      nome: 'Pessoa Fictícia',
      data_nascimento: '2999-01-01',
    });
    assert.equal(futureBirth.status, 422);
    const badId = await ctx.adminA.get(url('/moradores/abc'));
    assert.equal(badId.status, 400);
  });

  it('retorna 404 para registros inexistentes', async () => {
    assert.equal((await ctx.adminA.get(url('/zonas/999999'))).status, 404);
    assert.equal((await ctx.adminA.patch(url('/zonas/999999'), { nome: 'Nada' })).status, 404);
    assert.equal((await ctx.adminA.delete(url('/zonas/999999'))).status, 404);
    assert.equal((await ctx.adminA.get(url('/recurso-inexistente'))).status, 404);
  });

  it('rejeita relacionamentos inexistentes ou inativos', async () => {
    const response = await ctx.adminA.post(url('/unidades'), {
      tipo: 'residencial',
      zona_id: 999999,
      identificador: 'Apto 999',
    });
    assert.equal(response.status, 422);
    const wrongZoneType = await ctx.adminA.post(url('/unidades'), {
      tipo: 'residencial',
      zona_id: data.zonaComercial.id,
      identificador: 'Apto 998',
    });
    assert.equal(wrongZoneType.status, 422);
  });

  it('retorna 409 para duplicidades entre registros ativos', async () => {
    const duplicateZone = await ctx.adminA.post(url('/zonas'), {
      tipo_zona_id: 1,
      nome: data.zona.nome.toUpperCase(),
    });
    assert.equal(duplicateZone.status, 409);
    const duplicateDoc = await ctx.adminA.post(url('/moradores'), {
      nome: 'Outra Pessoa',
      documento: data.morador.documento,
    });
    assert.equal(duplicateDoc.status, 409);
    const otherTenant = await ctx.adminB.post(tenantUrl(ctx.condoB, '/zonas'), {
      tipo_zona_id: 1,
      nome: data.zona.nome,
    });
    assert.equal(otherTenant.status, 201);
  });

  it('pagina, busca, filtra e ordena', async () => {
    for (let index = 0; index < 7; index += 1) {
      const response = await ctx.adminA.post(url('/funcionarios'), {
        nome: `Colaborador ${String.fromCharCode(65 + index)} Fictício`,
        cargo: index % 2 === 0 ? 'Porteiro' : 'Vigilante',
        setor_zona_id: data.setor.id,
      });
      assert.equal(response.status, 201);
    }
    const page1 = await ctx.adminA.get(url('/funcionarios?pageSize=3&page=1&sort=nome&order=asc'));
    assert.equal(page1.body.data.length, 3);
    assert.equal(page1.body.meta.total, 8);
    assert.equal(page1.body.meta.totalPages, 3);
    const page3 = await ctx.adminA.get(url('/funcionarios?pageSize=3&page=3&sort=nome&order=asc'));
    assert.equal(page3.body.data.length, 2);
    const desc = await ctx.adminA.get(url('/funcionarios?sort=nome&order=desc&pageSize=1'));
    assert.match(desc.body.data[0].nome, /^Funcionário/);
    const search = await ctx.adminA.get(url('/funcionarios?q=porteiro'));
    assert.equal(search.body.meta.total, 4);
    const filtered = await ctx.adminA.get(url(`/funcionarios?setor_zona_id=${data.setor.id}`));
    assert.equal(filtered.body.meta.total, 7);
    const badSort = await ctx.adminA.get(url('/funcionarios?sort=senha'));
    assert.equal(badSort.status, 400);
    const badFilter = await ctx.adminA.get(url('/funcionarios?setor_zona_id=abc'));
    assert.equal(badFilter.status, 400);
    const wildcard = await ctx.adminA.get(url('/funcionarios?q=%25'));
    assert.equal(wildcard.body.meta.total, 0);
  });

  it('vincula moradores às unidades e atualiza a ocupação', async () => {
    const link = await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), {
      usuario_id: data.morador.id,
      vinculo: 'proprietario',
      principal: true,
    });
    assert.equal(link.status, 201);
    assert.equal(link.body.data[0].id, data.morador.id);
    const unit = await ctx.adminA.get(url(`/unidades/${data.unidade.id}`));
    assert.equal(unit.body.data.status_ocupacao, 'ocupada');
    assert.equal(unit.body.data.usuarios_total, 1);
    const duplicate = await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), {
      usuario_id: data.morador.id,
    });
    assert.equal(duplicate.status, 409);
    const wrongType = await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), {
      usuario_id: data.funcionario.id,
    });
    assert.equal(wrongType.status, 422);
    const byResident = await ctx.adminA.get(url(`/residencias?usuario_id=${data.morador.id}`));
    assert.equal(byResident.body.meta.total, 1);
    const historico = await ctx.adminA.get(url(`/moradores/${data.morador.id}/historico`));
    assert.equal(historico.body.data.unidades.length, 1);
    const unlink = await ctx.adminA.delete(url(`/unidades/${data.unidade.id}/usuarios/${data.morador.id}`));
    assert.equal(unlink.status, 200);
    const unitAfter = await ctx.adminA.get(url(`/unidades/${data.unidade.id}`));
    assert.equal(unitAfter.body.data.status_ocupacao, 'disponivel');
  });

  it('vincula funcionários a equipes e empresas a salas comerciais', async () => {
    const equipe = await ctx.adminA.post(url('/equipes'), {
      nome: 'Equipe Fictícia',
      zona_id: data.setor.id,
      responsavel_usuario_id: data.funcionario.id,
    });
    assert.equal(equipe.status, 201);
    const membro = await ctx.adminA.post(url(`/equipes/${equipe.body.data.id}/membros`), {
      usuario_id: data.funcionario.id,
      funcao: 'Líder',
    });
    assert.equal(membro.status, 201);
    const moradorNaEquipe = await ctx.adminA.post(url(`/equipes/${equipe.body.data.id}/membros`), {
      usuario_id: data.morador.id,
    });
    assert.equal(moradorNaEquipe.status, 422);
    const empresa = await ctx.adminA.post(url('/empresas'), {
      razao_social: 'Empresa Fictícia Ltda.',
      documento: '11.444.777/0001-61',
    });
    assert.equal(empresa.status, 201);
    const sala = await ctx.adminA.post(url(`/empresas/${empresa.body.data.id}/unidades`), {
      unidade_id: data.sala.id,
    });
    assert.equal(sala.status, 201);
    const residencia = await ctx.adminA.post(url(`/empresas/${empresa.body.data.id}/unidades`), {
      unidade_id: data.unidade.id,
    });
    assert.equal(residencia.status, 422);
    const salaDetalhe = await ctx.adminA.get(url(`/salas/${data.sala.id}`));
    assert.equal(salaDetalhe.body.data.status_ocupacao, 'ocupada');
    assert.equal(salaDetalhe.body.data.empresa_nome, 'Empresa Fictícia Ltda.');
    const colaborador = await ctx.adminA.post(url('/colaboradores'), {
      nome: 'Colaboradora Fictícia',
      tipo_usuario_id: 3,
      cargo: 'Diretora',
    });
    assert.equal(colaborador.status, 201);
    const vinculo = await ctx.adminA.post(url(`/empresas/${empresa.body.data.id}/usuarios`), {
      usuario_id: colaborador.body.data.id,
      responsavel: true,
    });
    assert.equal(vinculo.status, 201);
    const inativar = await ctx.adminA.delete(url(`/empresas/${empresa.body.data.id}`));
    assert.equal(inativar.status, 200);
    const salaLivre = await ctx.adminA.get(url(`/salas/${data.sala.id}`));
    assert.equal(salaLivre.body.data.status_ocupacao, 'disponivel');
  });

  it('impede inativação com dependências ativas e reativação com conflitos', async () => {
    const zoneBlocked = await ctx.adminA.delete(url(`/zonas/${data.zona.id}`));
    assert.equal(zoneBlocked.status, 409);
    const zone = await ctx.adminA.post(url('/zonas'), { tipo_zona_id: 4, nome: 'Quadra Fictícia' });
    await ctx.adminA.delete(url(`/zonas/${zone.body.data.id}`));
    const replacement = await ctx.adminA.post(url('/zonas'), { tipo_zona_id: 4, nome: 'Quadra Fictícia' });
    assert.equal(replacement.status, 201);
    const conflictReactivate = await ctx.adminA.post(url(`/zonas/${zone.body.data.id}/reativar`));
    assert.equal(conflictReactivate.status, 409);
  });

  it('não permite novos vínculos com registros inativos', async () => {
    const morador = await ctx.adminA.post(url('/moradores'), { nome: 'Morador Temporário Fictício' });
    await ctx.adminA.delete(url(`/moradores/${morador.body.data.id}`));
    const link = await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), {
      usuario_id: morador.body.data.id,
    });
    assert.equal(link.status, 422);
    const chamado = await ctx.adminA.post(url('/chamados'), {
      usuario_id: morador.body.data.id,
      servico_id: data.servico.id,
      titulo: 'Chamado de inativo',
      descricao: 'Não deve ser aceito para um morador inativo.',
    });
    assert.equal(chamado.status, 422);
  });

  it('suporta PUT com validação completa', async () => {
    const response = await ctx.adminA.put(url(`/zonas/${data.setor.id}`), {
      tipo_zona_id: 3,
      nome: 'Administração Central',
    });
    assert.equal(response.status, 200);
    const incomplete = await ctx.adminA.put(url(`/zonas/${data.setor.id}`), { nome: 'Sem tipo' });
    assert.equal(incomplete.status, 400);
  });

  it('registra auditoria das operações', async () => {
    const response = await ctx.adminA.get(url('/auditoria?entidade=zonas'));
    assert.equal(response.status, 200);
    assert.ok(response.body.meta.total >= 3);
    assert.ok(response.body.data.some((item) => item.acao === 'inativar'));
  });
});
