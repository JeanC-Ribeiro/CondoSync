import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { closePool } from '../../src/config/database.js';
import { buildTwoTenants, createBasics, createTestApp, tenantUrl } from '../helpers/context.js';

const app = createTestApp();

after(closePool);

const hoursFromNow = (hours) => new Date(Date.now() + hours * 3600000).toISOString();

describe('operações de chamados, visitas e enquetes', () => {
  let ctx;
  let data;
  const url = (path) => tenantUrl(ctx.condoA, path);

  before(async () => {
    ctx = await buildTwoTenants(app);
    data = await createBasics(ctx.adminA, ctx.condoA);
  });

  async function createChamado() {
    const response = await ctx.adminA.post(url('/chamados'), {
      usuario_id: data.morador.id,
      servico_id: data.servico.id,
      unidade_id: data.unidade.id,
      titulo: 'Lâmpada queimada no corredor',
      descricao: 'A lâmpada do corredor do 1º andar está queimada.',
    });
    assert.equal(response.status, 201);
    return response.body.data;
  }

  it('segue a máquina de estados do chamado e registra histórico', async () => {
    const chamado = await createChamado();
    const andamento = await ctx.adminA.post(url(`/chamados/${chamado.id}/status`), {
      status: 'em_andamento',
      observacao: 'Equipe acionada.',
    });
    assert.equal(andamento.status, 200);
    assert.equal(andamento.body.data.fechado_em, null);
    const resolvido = await ctx.adminA.post(url(`/chamados/${chamado.id}/status`), { status: 'resolvido' });
    assert.equal(resolvido.status, 200);
    assert.ok(resolvido.body.data.fechado_em);
    const invalida = await ctx.adminA.post(url(`/chamados/${chamado.id}/status`), { status: 'em_andamento' });
    assert.equal(invalida.status, 409);
    const historico = await ctx.adminA.get(url(`/chamados/${chamado.id}/historico`));
    assert.deepEqual(
      historico.body.data.map((item) => item.status_novo),
      ['aberto', 'em_andamento', 'resolvido']
    );
  });

  it('cancela agendamentos pendentes ao cancelar o chamado e bloqueia reabertura', async () => {
    const chamado = await createChamado();
    const agendamento = await ctx.adminA.post(url('/agendamentos'), {
      chamado_id: chamado.id,
      inicio: hoursFromNow(48),
      fim: hoursFromNow(50),
    });
    assert.equal(agendamento.status, 201);
    assert.equal(
      (await ctx.adminA.post(url(`/chamados/${chamado.id}/status`), { status: 'cancelado' })).status,
      200
    );
    const atualizado = await ctx.adminA.get(url(`/agendamentos/${agendamento.body.data.id}`));
    assert.equal(atualizado.body.data.status, 'cancelado');
    assert.equal(
      (await ctx.adminA.post(url(`/chamados/${chamado.id}/status`), { status: 'aberto' })).status,
      409
    );
  });

  it('rejeita status desconhecido e chamado de outro condomínio', async () => {
    const chamado = await createChamado();
    assert.equal(
      (await ctx.adminA.post(url(`/chamados/${chamado.id}/status`), { status: 'arquivado' })).status,
      400
    );
    assert.equal(
      (
        await ctx.adminB.post(tenantUrl(ctx.condoB, `/chamados/${chamado.id}/status`), {
          status: 'resolvido',
        })
      ).status,
      404
    );
  });

  it('registra saída de visita uma única vez e valida horários', async () => {
    const visita = await ctx.adminA.post(url('/visitas'), {
      unidade_id: data.unidade.id,
      visitante_nome: 'Visitante Fictício',
      visitante_documento: 'RG 12.345.678',
      entrada_em: hoursFromNow(-2),
    });
    assert.equal(visita.status, 201);
    const id = visita.body.data.id;
    const anterior = await ctx.adminA.post(url(`/visitas/${id}/saida`), { saida_em: hoursFromNow(-3) });
    assert.equal(anterior.status, 422);
    const saida = await ctx.adminA.post(url(`/visitas/${id}/saida`), {});
    assert.equal(saida.status, 200);
    assert.ok(saida.body.data.saida_em);
    assert.equal((await ctx.adminA.post(url(`/visitas/${id}/saida`), {})).status, 409);
  });

  it('registra votos administrativos com restrições de eleitor, opção e duplicidade', async () => {
    const enquete = await ctx.adminA.post(url('/enquetes'), {
      pergunta: 'Qual o melhor horário para a assembleia?',
      inicio: hoursFromNow(-1),
      fim: hoursFromNow(48),
      status: 'publicada',
      opcoes: ['Manhã', 'Noite'],
    });
    assert.equal(enquete.status, 201);
    const { id, opcoes } = enquete.body.data;
    const semVinculo = await ctx.adminA.post(url(`/enquetes/${id}/votos`), {
      usuario_id: data.morador.id,
      opcao_id: opcoes[0].id,
    });
    assert.equal(semVinculo.status, 422);
    await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), { usuario_id: data.morador.id });
    const voto = await ctx.adminA.post(url(`/enquetes/${id}/votos`), {
      usuario_id: data.morador.id,
      opcao_id: opcoes[0].id,
    });
    assert.equal(voto.status, 201);
    assert.equal(voto.body.data.total_votos, 1);
    const duplicado = await ctx.adminA.post(url(`/enquetes/${id}/votos`), {
      usuario_id: data.morador.id,
      opcao_id: opcoes[1].id,
    });
    assert.equal(duplicado.status, 409);
    const funcionario = await ctx.adminA.post(url(`/enquetes/${id}/votos`), {
      usuario_id: data.funcionario.id,
      opcao_id: opcoes[0].id,
    });
    assert.equal(funcionario.status, 422);
    const outra = await ctx.adminA.post(url('/enquetes'), {
      pergunta: 'Outra enquete para conferência?',
      inicio: hoursFromNow(-1),
      fim: hoursFromNow(48),
      status: 'publicada',
      opcoes: ['Sim', 'Não'],
    });
    const opcaoAlheia = await ctx.adminA.post(url(`/enquetes/${id}/votos`), {
      usuario_id: data.morador.id,
      opcao_id: outra.body.data.opcoes[0].id,
    });
    assert.ok([409, 422].includes(opcaoAlheia.status));
    const votos = await ctx.adminA.get(url(`/enquetes/${id}/votos`));
    assert.equal(votos.body.data.length, 1);
    const anulado = await ctx.adminA.delete(url(`/enquetes/${id}/votos/${votos.body.data[0].id}`));
    assert.equal(anulado.status, 200);
    assert.equal(anulado.body.data.total_votos, 0);
    const novamente = await ctx.adminA.post(url(`/enquetes/${id}/votos`), {
      usuario_id: data.morador.id,
      opcao_id: opcoes[1].id,
    });
    assert.equal(novamente.status, 201);
  });

  it('não aceita votos em enquetes em rascunho ou fora do período', async () => {
    const rascunho = await ctx.adminA.post(url('/enquetes'), {
      pergunta: 'Enquete ainda em rascunho?',
      inicio: hoursFromNow(-1),
      fim: hoursFromNow(10),
      status: 'rascunho',
      opcoes: ['A', 'B'],
    });
    const futura = await ctx.adminA.post(url('/enquetes'), {
      pergunta: 'Enquete que começa depois?',
      inicio: hoursFromNow(24),
      fim: hoursFromNow(48),
      status: 'publicada',
      opcoes: ['A', 'B'],
    });
    for (const enquete of [rascunho.body.data, futura.body.data]) {
      const response = await ctx.adminA.post(url(`/enquetes/${enquete.id}/votos`), {
        usuario_id: data.morador.id,
        opcao_id: enquete.opcoes[0].id,
      });
      assert.equal(response.status, 409);
    }
    const invalida = await ctx.adminA.post(url('/enquetes'), {
      pergunta: 'Enquete com período invertido?',
      inicio: hoursFromNow(10),
      fim: hoursFromNow(1),
      status: 'rascunho',
      opcoes: ['A', 'B'],
    });
    assert.equal(invalida.status, 422);
    const duplicadas = await ctx.adminA.post(url('/enquetes'), {
      pergunta: 'Enquete com opções repetidas?',
      inicio: hoursFromNow(1),
      fim: hoursFromNow(10),
      status: 'rascunho',
      opcoes: ['Sim', 'sim'],
    });
    assert.equal(duplicadas.status, 400);
  });
});
