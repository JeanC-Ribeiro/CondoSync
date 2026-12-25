import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, pool } from '../../src/config/database.js';
import { buildTwoTenants, createBasics, createTestApp, tenantUrl } from '../helpers/context.js';

const app = createTestApp();
const NEW_PASSWORD = 'PortalSeguro2026';

after(closePool);

const hoursFromNow = (hours) => new Date(Date.now() + hours * 3600000).toISOString();

async function portalLogin(slug, email, senha) {
  const agent = request.agent(app);
  const response = await agent.post(`/api/v1/portal/${slug}/login`).send({ email, senha });
  const csrf = response.body?.data?.csrfToken;
  return {
    response,
    agent,
    get: (path) => agent.get(`/api/v1/portal/${slug}${path}`),
    post: (path, body = {}) =>
      agent
        .post(`/api/v1/portal/${slug}${path}`)
        .set('X-CSRF-Token', csrf ?? '')
        .send(body),
  };
}

describe('portal de moradores e colaboradores', () => {
  let ctx;
  let data;
  let empresa;
  let colaborador;
  let ambos;
  const url = (path) => tenantUrl(ctx.condoA, path);
  const slug = 'condominio-alfa';

  async function grant(usuarioId, resource = 'moradores') {
    const response = await ctx.adminA.post(url(`/${resource}/${usuarioId}/portal`));
    assert.equal(response.status, 200, JSON.stringify(response.body));
    return response.body.data.senha_temporaria;
  }

  async function activate(email, usuarioId, resource) {
    const temporaria = await grant(usuarioId, resource);
    const session = await portalLogin(slug, email, temporaria);
    assert.equal(session.response.status, 200);
    const troca = await session.post('/senha', { senha_atual: temporaria, nova_senha: NEW_PASSWORD });
    assert.equal(troca.status, 204);
    return session;
  }

  async function createPoll(overrides = {}) {
    const response = await ctx.adminA.post(url('/enquetes'), {
      pergunta: overrides.pergunta ?? `Enquete de teste ${Math.random().toString(36).slice(2, 8)}?`,
      inicio: hoursFromNow(-1),
      fim: hoursFromNow(48),
      status: 'publicada',
      resultados_publicos: true,
      opcoes: ['Sim', 'Não'],
      ...overrides,
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return response.body.data;
  }

  before(async () => {
    ctx = await buildTwoTenants(app);
    data = await createBasics(ctx.adminA, ctx.condoA);
    await createBasics(ctx.adminB, ctx.condoB);
    const vinculo = await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), {
      usuario_id: data.morador.id,
      vinculo: 'proprietario',
    });
    assert.equal(vinculo.status, 201);
    const empresaRes = await ctx.adminA.post(url('/empresas'), {
      razao_social: 'Empresa Fictícia do Portal Ltda.',
      documento: '11.444.777/0001-61',
    });
    empresa = empresaRes.body.data;
    const colaboradorRes = await ctx.adminA.post(url('/colaboradores'), {
      nome: 'Colaboradora Fictícia do Portal',
      email: 'colaboradora.portal@example.com',
      tipo_usuario_id: 4,
    });
    colaborador = colaboradorRes.body.data;
    await ctx.adminA.post(url(`/empresas/${empresa.id}/usuarios`), { usuario_id: colaborador.id });
    const ambosRes = await ctx.adminA.post(url('/colaboradores'), {
      nome: 'Pessoa Fictícia com Dois Vínculos',
      email: 'dois.vinculos@example.com',
      tipo_usuario_id: 3,
    });
    ambos = ambosRes.body.data;
    await ctx.adminA.post(url(`/empresas/${empresa.id}/usuarios`), { usuario_id: ambos.id });
    await pool.query(
      `insert into unidade_usuarios (condominio_id, unidade_id, usuario_id, vinculo) values ($1, $2, $3, 'inquilino')`,
      [ctx.condoA, data.unidade.id, ambos.id]
    );
  });

  it('não habilita acesso sem vínculo ou sem e-mail, e nunca devolve o hash', async () => {
    const semVinculo = await ctx.adminA.post(url('/moradores'), {
      nome: 'Morador Sem Unidade',
      email: 'sem.unidade@example.com',
    });
    const recusado = await ctx.adminA.post(url(`/moradores/${semVinculo.body.data.id}/portal`));
    assert.equal(recusado.status, 422);
    const funcionario = await ctx.adminA.post(url(`/usuarios/${data.funcionario.id}/portal`));
    assert.equal(funcionario.status, 422);
    const concedido = await ctx.adminA.post(url(`/moradores/${data.morador.id}/portal`));
    assert.equal(concedido.status, 200);
    assert.match(concedido.body.data.senha_temporaria, /^[a-z]{4}-\d{4}-[a-z\d]{4}$/);
    assert.equal(concedido.body.data.situacao, 'ativo');
    assert.equal(JSON.stringify(concedido.body).includes('senha_hash'), false);
    const lista = await ctx.adminA.get(url('/moradores?portal=ativo'));
    assert.deepEqual(
      lista.body.data.map((pessoa) => pessoa.id),
      [data.morador.id]
    );
    const outroCondominio = await ctx.adminB.post(url(`/moradores/${data.morador.id}/portal`));
    assert.equal(outroCondominio.status, 403);
  });

  it('autentica, exige troca da senha temporária e encerra a sessão', async () => {
    const temporaria = await grant(data.morador.id);
    const errada = await portalLogin(slug, data.morador.email, 'SenhaErrada123');
    assert.equal(errada.response.status, 401);
    const outroPortal = await portalLogin('condominio-beta', data.morador.email, temporaria);
    assert.equal(outroPortal.response.status, 401);
    const session = await portalLogin(slug, data.morador.email.toUpperCase(), temporaria);
    assert.equal(session.response.status, 200);
    assert.match(session.response.headers['set-cookie'].join(';'), /condosync_portal_sid=.*HttpOnly/i);
    assert.equal(session.response.body.data.conta.troca_senha_obrigatoria, true);
    assert.deepEqual(session.response.body.data.conta.perfis, ['morador']);
    const enquete = await createPoll();
    const bloqueado = await session.post(`/enquetes/${enquete.id}/votos`, { opcao_id: enquete.opcoes[0].id });
    assert.equal(bloqueado.status, 403);
    const semCsrf = await session.agent
      .post(`/api/v1/portal/${slug}/senha`)
      .send({ senha_atual: temporaria, nova_senha: NEW_PASSWORD });
    assert.equal(semCsrf.status, 403);
    const fraca = await session.post('/senha', { senha_atual: temporaria, nova_senha: 'curta' });
    assert.equal(fraca.status, 422);
    const troca = await session.post('/senha', { senha_atual: temporaria, nova_senha: NEW_PASSWORD });
    assert.equal(troca.status, 204);
    const sessao = await session.get('/sessao');
    assert.equal(sessao.body.data.conta.troca_senha_obrigatoria, false);
    const logout = await session.post('/logout');
    assert.equal(logout.status, 204);
    const depois = await session.get('/sessao');
    assert.equal(depois.body.data, null);
    assert.equal((await session.get('/participacoes')).status, 401);
  });

  it('não permite acesso a endpoints administrativos com a sessão do portal', async () => {
    const session = await activate(data.morador.email, data.morador.id);
    for (const path of [
      '/api/v1/auth/me',
      `/api/v1/condominios/${ctx.condoA}/moradores`,
      '/api/v1/condominios',
    ]) {
      const response = await session.agent.get(path);
      assert.equal(response.status, 401, path);
    }
    const sessaoOutroPortal = await session.agent.get('/api/v1/portal/condominio-beta/sessao');
    assert.equal(sessaoOutroPortal.body.data, null);
    assert.equal((await session.agent.get('/api/v1/portal/condominio-beta/participacoes')).status, 401);
  });

  it('bloqueia contas desativadas e pessoas inativas', async () => {
    const session = await activate(data.morador.email, data.morador.id);
    const revogado = await ctx.adminA.delete(url(`/moradores/${data.morador.id}/portal`));
    assert.equal(revogado.status, 200);
    assert.equal(revogado.body.data.situacao, 'desativado');
    assert.equal((await session.get('/sessao')).body.data, null);
    const relogin = await portalLogin(slug, data.morador.email, NEW_PASSWORD);
    assert.equal(relogin.response.status, 401);
    const pessoa = await ctx.adminA.post(url('/moradores'), {
      nome: 'Morador Temporário',
      email: 'temporario@example.com',
    });
    await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), { usuario_id: pessoa.body.data.id });
    const ativa = await activate('temporario@example.com', pessoa.body.data.id);
    const inativado = await ctx.adminA.delete(url(`/moradores/${pessoa.body.data.id}`));
    assert.equal(inativado.status, 200);
    assert.equal((await ativa.get('/sessao')).body.data, null);
    const novamente = await portalLogin(slug, 'temporario@example.com', NEW_PASSWORD);
    assert.equal(novamente.response.status, 401);
  });

  it('registra voto definitivo, impede duplicidade e preserva o sigilo', async () => {
    const session = await activate(data.morador.email, data.morador.id);
    const enquete = await createPoll();
    const antes = await session.get(`/enquetes/${enquete.id}/participacao`);
    assert.equal(antes.status, 200, JSON.stringify(antes.body));
    assert.equal(antes.body.data.pode_votar, true);
    const voto = await session.post(`/enquetes/${enquete.id}/votos`, { opcao_id: enquete.opcoes[1].id });
    assert.equal(voto.status, 201);
    const repetido = await session.post(`/enquetes/${enquete.id}/votos`, { opcao_id: enquete.opcoes[0].id });
    assert.equal(repetido.status, 409);
    const novaSessao = await portalLogin(slug, data.morador.email, NEW_PASSWORD);
    const outroDispositivo = await novaSessao.post(`/enquetes/${enquete.id}/votos`, {
      opcao_id: enquete.opcoes[0].id,
    });
    assert.equal(outroDispositivo.status, 409);
    const administrativo = await ctx.adminA.post(url(`/enquetes/${enquete.id}/votos`), {
      usuario_id: data.morador.id,
      opcao_id: enquete.opcoes[0].id,
    });
    assert.equal(administrativo.status, 409);
    const depois = await session.get(`/enquetes/${enquete.id}/participacao`);
    assert.equal(depois.body.data.votou, true);
    assert.equal(depois.body.data.pode_votar, false);
    const historico = await session.get('/participacoes');
    const item = historico.body.data.find((registro) => registro.enquete_id === enquete.id);
    assert.ok(item);
    assert.equal('opcao_id' in item || 'opcao_texto' in item, false);
    const votos = await ctx.adminA.get(url(`/enquetes/${enquete.id}/votos`));
    assert.equal(votos.body.data.length, 1);
    assert.equal(votos.body.data[0].origem, 'portal');
    assert.equal(votos.body.data[0].opcao_id, null);
    assert.equal(votos.body.data[0].opcao_texto, null);
    const anular = await ctx.adminA.delete(url(`/enquetes/${enquete.id}/votos/${votos.body.data[0].id}`));
    assert.equal(anular.status, 409);
    await assert.rejects(
      pool.query("update enquete_votos set opcao_id = $1 where enquete_id = $2 and origem = 'portal'", [
        enquete.opcoes[0].id,
        enquete.id,
      ]),
      /definitivos/
    );
    const publico = await request(app).get(`/api/v1/publico/condominios/${slug}/enquetes`);
    const resultado = publico.body.data.find((registro) => registro.id === enquete.id);
    assert.equal(resultado.total_votos, 1);
    assert.equal(resultado.opcoes.find((opcao) => opcao.id === enquete.opcoes[1].id).votos, 1);
    assert.equal(JSON.stringify(publico.body).includes(data.morador.nome), false);
    const detalhe = await ctx.adminA.get(url(`/enquetes/${enquete.id}`));
    assert.equal(detalhe.body.data.votos_portal, 1);
  });

  it('aceita apenas um voto entre requisições simultâneas da mesma pessoa', async () => {
    const primeira = await activate(colaborador.email, colaborador.id, 'colaboradores');
    const segunda = await portalLogin(slug, colaborador.email, NEW_PASSWORD);
    const enquete = await createPoll();
    const tentativas = await Promise.all(
      Array.from({ length: 8 }, (_, indice) =>
        (indice % 2 ? segunda : primeira).post(`/enquetes/${enquete.id}/votos`, {
          opcao_id: enquete.opcoes[indice % 2].id,
        })
      )
    );
    const status = tentativas.map((resposta) => resposta.status).sort();
    assert.deepEqual(status, [201, 409, 409, 409, 409, 409, 409, 409]);
    const { rows } = await pool.query(
      'select count(*)::int as total from enquete_votos where enquete_id = $1',
      [enquete.id]
    );
    assert.equal(rows[0].total, 1);
  });

  it('respeita período, situação e público elegível da enquete', async () => {
    const session = await activate(colaborador.email, colaborador.id, 'colaboradores');
    const futura = await createPoll({ inicio: hoursFromNow(5), fim: hoursFromNow(10) });
    const encerrada = await createPoll({ inicio: hoursFromNow(-10), fim: hoursFromNow(-5) });
    const rascunho = await createPoll({ status: 'rascunho' });
    const inativa = await createPoll();
    await ctx.adminA.delete(url(`/enquetes/${inativa.id}`));
    const moradores = await createPoll({ publico_elegivel: 'moradores' });
    const votar = (enquete) =>
      session.post(`/enquetes/${enquete.id}/votos`, { opcao_id: enquete.opcoes[0].id });
    assert.equal((await votar(futura)).status, 409);
    assert.equal((await votar(encerrada)).status, 409);
    assert.equal((await votar(rascunho)).status, 404);
    assert.equal((await votar(inativa)).status, 404);
    const inelegivel = await votar(moradores);
    assert.equal(inelegivel.status, 403);
    const participacao = await session.get(`/enquetes/${moradores.id}/participacao`);
    assert.equal(participacao.body.data.elegivel, false);
    const opcaoAlheia = await session.post(`/enquetes/${futura.id}/votos`, {
      opcao_id: moradores.opcoes[0].id,
    });
    assert.ok([409, 422].includes(opcaoAlheia.status));
    const alterarPublico = await ctx.adminA.patch(url(`/enquetes/${moradores.id}`), {
      publico_elegivel: 'colaboradores',
    });
    assert.equal(alterarPublico.status, 200);
    assert.equal((await votar({ ...moradores })).status, 201);
    const travado = await ctx.adminA.patch(url(`/enquetes/${moradores.id}`), { publico_elegivel: 'todos' });
    assert.equal(travado.status, 409);
  });

  it('não permite votar em enquete de outro condomínio', async () => {
    const session = await activate(data.morador.email, data.morador.id);
    const enqueteB = await ctx.adminB.post(tenantUrl(ctx.condoB, '/enquetes'), {
      pergunta: 'Enquete exclusiva do condomínio Beta?',
      inicio: hoursFromNow(-1),
      fim: hoursFromNow(10),
      status: 'publicada',
      opcoes: ['Sim', 'Não'],
    });
    const { id, opcoes } = enqueteB.body.data;
    const voto = await session.post(`/enquetes/${id}/votos`, { opcao_id: opcoes[0].id });
    assert.equal(voto.status, 404);
    const viaOutroSlug = await session.agent
      .post(`/api/v1/portal/condominio-beta/enquetes/${id}/votos`)
      .send({ opcao_id: opcoes[0].id });
    assert.ok([401, 403].includes(viaOutroSlug.status));
    const { rows } = await pool.query(
      'select count(*)::int as total from enquete_votos where enquete_id = $1',
      [id]
    );
    assert.equal(rows[0].total, 0);
  });

  it('conta um único voto para quem possui vínculos de morador e de colaborador', async () => {
    const session = await activate(ambos.email, ambos.id, 'colaboradores');
    const sessao = await session.get('/sessao');
    assert.deepEqual(sessao.body.data.conta.perfis, ['morador', 'colaborador']);
    const enquete = await createPoll();
    assert.equal(
      (await session.post(`/enquetes/${enquete.id}/votos`, { opcao_id: enquete.opcoes[0].id })).status,
      201
    );
    assert.equal(
      (await session.post(`/enquetes/${enquete.id}/votos`, { opcao_id: enquete.opcoes[0].id })).status,
      409
    );
  });

  it('impede que um cadastro recriado com o mesmo CPF vote novamente', async () => {
    const enquete = await createPoll();
    const original = await ctx.adminA.post(url('/moradores'), {
      nome: 'Morador Original',
      email: 'original@example.com',
      documento: '390.533.447-05',
    });
    await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), {
      usuario_id: original.body.data.id,
    });
    const votoAdministrativo = await ctx.adminA.post(url(`/enquetes/${enquete.id}/votos`), {
      usuario_id: original.body.data.id,
      opcao_id: enquete.opcoes[0].id,
    });
    assert.equal(votoAdministrativo.status, 201);
    await ctx.adminA.delete(url(`/moradores/${original.body.data.id}`));
    const recriado = await ctx.adminA.post(url('/moradores'), {
      nome: 'Morador Recriado',
      email: 'recriado@example.com',
      documento: '39053344705',
    });
    await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), {
      usuario_id: recriado.body.data.id,
    });
    const session = await activate('recriado@example.com', recriado.body.data.id);
    const participacao = await session.get(`/enquetes/${enquete.id}/participacao`);
    assert.equal(participacao.body.data.votou, true);
    const voto = await session.post(`/enquetes/${enquete.id}/votos`, { opcao_id: enquete.opcoes[1].id });
    assert.equal(voto.status, 409);
  });
  async function createLinkedMorador(nome, email, documento) {
    const response = await ctx.adminA.post(url('/moradores'), { nome, email, documento });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    await ctx.adminA.post(url(`/unidades/${data.unidade.id}/usuarios`), {
      usuario_id: response.body.data.id,
    });
    return response.body.data;
  }

  async function adminVote(enquete, usuarioId, opcao = 0) {
    return ctx.adminA.post(url(`/enquetes/${enquete.id}/votos`), {
      usuario_id: usuarioId,
      opcao_id: enquete.opcoes[opcao].id,
    });
  }

  it('mantém um voto por pessoa quando o CPF é incluído depois do voto', async () => {
    const enquete = await createPoll();
    const semCpf = await createLinkedMorador('Morador Sem CPF', 'sem.cpf@example.com', null);
    assert.equal((await adminVote(enquete, semCpf.id)).status, 201);
    const atualizado = await ctx.adminA.patch(url(`/moradores/${semCpf.id}`), {
      documento: '529.982.247-25',
    });
    assert.equal(atualizado.status, 200, JSON.stringify(atualizado.body));
    await ctx.adminA.delete(url(`/moradores/${semCpf.id}`));
    const recriado = await createLinkedMorador(
      'Morador Recadastrado',
      'recadastrado@example.com',
      '52998224725'
    );
    assert.equal((await adminVote(enquete, recriado.id, 1)).status, 409);
    const session = await activate('recadastrado@example.com', recriado.id);
    const participacao = await session.get(`/enquetes/${enquete.id}/participacao`);
    assert.equal(participacao.body.data.votou, true);
    assert.equal(
      (await session.post(`/enquetes/${enquete.id}/votos`, { opcao_id: enquete.opcoes[1].id })).status,
      409
    );
    const { rows } = await pool.query(
      'select count(*)::int as total from enquete_votos where enquete_id = $1 and ativo',
      [enquete.id]
    );
    assert.equal(rows[0].total, 1);
  });

  it('mantém um voto por pessoa quando o CPF é corrigido depois do voto', async () => {
    const enquete = await createPoll();
    const digitado = await createLinkedMorador(
      'Morador CPF Digitado',
      'cpf.digitado@example.com',
      '900.000.777-12'
    );
    const primeiro = await adminVote(enquete, digitado.id);
    assert.equal(primeiro.status, 201, JSON.stringify(primeiro.body));
    await ctx.adminA.patch(url(`/moradores/${digitado.id}`), { documento: '900.004.242-93' });
    await ctx.adminA.delete(url(`/moradores/${digitado.id}`));
    const outro = await createLinkedMorador(
      'Morador CPF Corrigido',
      'cpf.corrigido@example.com',
      '900.004.242-93'
    );
    assert.equal((await adminVote(enquete, outro.id, 1)).status, 409);
    await assert.rejects(
      pool.query(
        `insert into enquete_votos (condominio_id, enquete_id, opcao_id, usuario_id, origem) values ($1, $2, $3, $4, 'portal')`,
        [ctx.condoA, enquete.id, enquete.opcoes[1].id, outro.id]
      ),
      (error) => error.code === '23505'
    );
  });

  it('recusa opção de outra enquete no portal, no painel e no banco', async () => {
    const primeira = await createPoll();
    const segunda = await createPoll();
    const session = await activate(data.morador.email, data.morador.id);
    const portal = await session.post(`/enquetes/${primeira.id}/votos`, { opcao_id: segunda.opcoes[0].id });
    assert.equal(portal.status, 422);
    const painel = await ctx.adminA.post(url(`/enquetes/${primeira.id}/votos`), {
      usuario_id: data.morador.id,
      opcao_id: segunda.opcoes[0].id,
    });
    assert.equal(painel.status, 422);
    await assert.rejects(
      pool.query(
        'insert into enquete_votos (condominio_id, enquete_id, opcao_id, usuario_id) values ($1, $2, $3, $4)',
        [ctx.condoA, primeira.id, segunda.opcoes[0].id, data.morador.id]
      ),
      (error) => error.code === '23503'
    );
  });

  it('libera novo voto só após anular um registro administrativo e nunca anula voto do portal', async () => {
    const enquete = await createPoll();
    assert.equal((await adminVote(enquete, data.morador.id)).status, 201);
    const votos = await ctx.adminA.get(url(`/enquetes/${enquete.id}/votos`));
    const administrativo = votos.body.data.find((voto) => voto.origem === 'administrativo');
    const session = await activate(data.morador.email, data.morador.id);
    assert.equal(
      (await session.post(`/enquetes/${enquete.id}/votos`, { opcao_id: enquete.opcoes[1].id })).status,
      409
    );
    assert.equal(
      (await ctx.adminA.delete(url(`/enquetes/${enquete.id}/votos/${administrativo.id}`))).status,
      200
    );
    assert.equal(
      (await session.post(`/enquetes/${enquete.id}/votos`, { opcao_id: enquete.opcoes[1].id })).status,
      201
    );
    const depois = await ctx.adminA.get(url(`/enquetes/${enquete.id}/votos`));
    const portal = depois.body.data.find((voto) => voto.origem === 'portal');
    assert.equal(portal.opcao_id, null);
    assert.equal((await ctx.adminA.delete(url(`/enquetes/${enquete.id}/votos/${portal.id}`))).status, 409);
    assert.equal((await adminVote(enquete, data.morador.id)).status, 409);
  });

  it('impede que o papel da aplicação altere ou apague votos do portal e a auditoria', async () => {
    const { rows } = await pool.query(`select id from enquete_votos where origem = 'portal' limit 1`);
    assert.ok(rows[0]);
    await assert.rejects(
      pool.query('update enquete_votos set ativo = false where id = $1', [rows[0].id]),
      /definitivos/
    );
    await assert.rejects(pool.query('delete from enquete_votos where id = $1', [rows[0].id]), /definitivos/);
    await assert.rejects(pool.query('delete from auditoria'), (error) => error.code === '42501');
    await assert.rejects(
      pool.query(`update auditoria set acao = 'criar'`),
      (error) => error.code === '42501'
    );
    await assert.rejects(pool.query('delete from schema_migrations'), (error) => error.code === '42501');
  });
});
