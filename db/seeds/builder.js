import fs from 'node:fs';
import { STATUS_CHAMADO } from '../../src/resources/chamados.js';
import { staticSeedPath } from '../../src/services/storage.js';
import { fictionalCnpj, fictionalCpf } from '../../src/utils/documents.js';
import { slugify } from '../../src/utils/slug.js';
import { alertTemplates, chamadoCatalog, TEMPLATES } from './templates.js';
import {
  at,
  birthDate,
  createRandom,
  emailFor,
  fictionalName,
  fictionalPhone,
  hashString,
  notAfterNow,
  pastAt,
  plusMinutes,
  visitorDocument,
} from './random.js';

const TIPO = { morador: 1, funcionario: 2, responsavel_empresa: 3, colaborador_empresa: 4 };

async function insert(db, table, values) {
  const columns = Object.keys(values);
  const { rows } = await db.query(
    `insert into ${table} (${columns.join(', ')}) values (${columns.map((_, index) => `$${index + 1}`).join(', ')}) returning id`,
    columns.map((column) => values[column])
  );
  return rows[0]?.id;
}

function documentFrom(spec) {
  const [kind, seed] = String(spec).split(':');
  return kind === 'cnpj' ? fictionalCnpj(Number(seed)) : null;
}

export function condominioRowFromTemplate(templateKey, overrides = {}) {
  const template = TEMPLATES[templateKey];
  return {
    ...template.condominio,
    documento: documentFrom(template.condominio.documento),
    ...overrides,
  };
}

async function staticImage(db, condominioId, file, finalidade) {
  if (!file) {
    return null;
  }
  const { size } = fs.statSync(staticSeedPath(file));
  const { rows } = await db.query(
    `insert into arquivos (condominio_id, visibilidade, driver, chave, mime, tamanho, finalidade)
     values ($1, 'publico', 'static', $2, 'image/webp', $3, $4) returning id`,
    [condominioId, file, size, finalidade]
  );
  return rows[0].id;
}

class DatasetBuilder {
  constructor(db, template, condominioId, adminId) {
    this.db = db;
    this.template = template;
    this.condominioId = condominioId;
    this.adminId = adminId;
    this.random = createRandom(template.seed + (condominioId % 997));
    this.personCounter = hashString(`${template.seed}-${condominioId}`) % 50000;
    this.zonas = new Map();
    this.unidades = [];
    this.moradores = [];
    this.funcionarios = [];
    this.colaboradores = [];
    this.equipes = new Map();
    this.prestadores = [];
    this.servicos = [];
    this.chamados = [];
    this.empresas = [];
    this.images = new Map();
  }

  row(values) {
    return { condominio_id: this.condominioId, ...values };
  }

  nextPerson() {
    this.personCounter += 1;
    const name = fictionalName(this.random);
    return {
      nome: name,
      email: emailFor(name, this.personCounter),
      telefone: fictionalPhone(this.personCounter),
      documento: fictionalCpf(this.condominioId * 100000 + this.personCounter),
    };
  }

  async image(file, finalidade) {
    if (!file) {
      return null;
    }
    const key = `${file}:${finalidade}`;
    if (!this.images.has(key)) {
      this.images.set(key, await staticImage(this.db, this.condominioId, file, finalidade));
    }
    return this.images.get(key);
  }

  async brand() {
    const logo = await this.image(this.template.imagens.logo, 'logo');
    const capa = await this.image(this.template.imagens.capa, 'capa');
    await this.db.query('update condominios set logo_arquivo_id = $2, capa_arquivo_id = $3 where id = $1', [
      this.condominioId,
      logo,
      capa,
    ]);
  }

  async buildZonas() {
    for (const zona of this.template.zonas) {
      const id = await insert(
        this.db,
        'zonas',
        this.row({ nome: zona.nome, tipo_zona_id: zona.tipo, descricao: zona.descricao })
      );
      this.zonas.set(zona.nome, id);
    }
  }

  async buildFuncionarios() {
    for (const [cargo, setor] of this.template.funcionarios) {
      const person = this.nextPerson();
      const id = await insert(
        this.db,
        'usuarios',
        this.row({
          ...person,
          tipo_usuario_id: TIPO.funcionario,
          cargo,
          setor_zona_id: this.zonas.get(setor),
          data_nascimento: birthDate(this.random),
        })
      );
      this.funcionarios.push({ id, cargo, setor });
    }
    for (const zona of this.template.zonas) {
      const responsavel = this.funcionarios.find((item) => item.setor === zona.nome) ?? this.funcionarios[0];
      if (zona.tipo !== 1 && zona.tipo !== 2) {
        await this.db.query(
          'update zonas set responsavel_usuario_id = $3 where condominio_id = $1 and id = $2',
          [this.condominioId, this.zonas.get(zona.nome), responsavel.id]
        );
      }
    }
  }

  async buildUnidades() {
    for (const spec of this.template.unidades) {
      const tipo =
        spec.tipo ?? (this.template.condominio.tipo === 'empresarial' ? 'comercial' : 'residencial');
      const firstFloor = spec.andarInicial ?? 1;
      for (let floor = firstFloor; floor < firstFloor + spec.andares; floor += 1) {
        for (let position = 1; position <= spec.porAndar; position += 1) {
          const numero =
            floor === 0
              ? `T${String(position).padStart(2, '0')}`
              : `${floor}${String(position).padStart(2, '0')}`;
          const identificador = `${spec.prefixo} ${numero}${spec.bloco && tipo === 'residencial' ? ` ${spec.bloco}` : ''}`;
          const id = await insert(
            this.db,
            'unidades',
            this.row({
              zona_id: this.zonas.get(spec.zona),
              tipo,
              identificador,
              bloco: spec.bloco,
              numero,
              andar: floor,
              area_m2: this.random.int(spec.area[0], spec.area[1]),
              status_ocupacao: 'disponivel',
            })
          );
          this.unidades.push({ id, tipo, identificador, zona: spec.zona });
        }
      }
    }
    const residential = this.unidades.filter((unit) => unit.tipo === 'residencial');
    if (residential.length > 0) {
      const maintenance = residential[this.random.int(0, residential.length - 1)];
      await this.db.query(`update unidades set status_ocupacao = 'manutencao' where id = $1`, [
        maintenance.id,
      ]);
      maintenance.manutencao = true;
    }
  }

  async buildMoradores() {
    const residential = this.unidades.filter((unit) => unit.tipo === 'residencial' && !unit.manutencao);
    const [min, max] = this.template.moradoresPorUnidade ?? [1, 2];
    for (const unit of residential) {
      if (!this.random.chance(this.template.ocupacao ?? 0.8)) {
        continue;
      }
      const total = this.random.int(min, max);
      for (let index = 0; index < total; index += 1) {
        const person = this.nextPerson();
        const id = await insert(
          this.db,
          'usuarios',
          this.row({ ...person, tipo_usuario_id: TIPO.morador, data_nascimento: birthDate(this.random) })
        );
        await insert(
          this.db,
          'unidade_usuarios',
          this.row({
            unidade_id: unit.id,
            usuario_id: id,
            vinculo:
              index === 0 ? this.random.pick(['proprietario', 'proprietario', 'inquilino']) : 'dependente',
            principal: index === 0,
          })
        );
        this.moradores.push({ id, unidadeId: unit.id });
      }
      await this.db.query(`update unidades set status_ocupacao = 'ocupada' where id = $1`, [unit.id]);
      unit.ocupada = true;
    }
  }

  async buildEmpresas() {
    if (!this.template.empresas) {
      return;
    }
    const salas = this.random.shuffle(this.unidades.filter((unit) => unit.tipo === 'comercial'));
    let cursor = 0;
    for (const [index, [razao, fantasia, ramo]] of this.template.empresas.entries()) {
      const responsavel = this.nextPerson();
      const responsavelId = await insert(
        this.db,
        'usuarios',
        this.row({ ...responsavel, tipo_usuario_id: TIPO.responsavel_empresa, cargo: 'Sócio-administrador' })
      );
      const empresaId = await insert(
        this.db,
        'empresas',
        this.row({
          razao_social: `${razao} (fictícia)`,
          nome_fantasia: fantasia,
          documento: fictionalCnpj(this.template.seed * 100 + index + 1),
          ramo,
          cep: this.template.condominio.cep,
          endereco: this.template.condominio.endereco,
          telefone: fictionalPhone(this.template.seed + index),
          email: `contato.${slugify(fantasia).replace(/-/g, '')}@example.com`,
          responsavel_usuario_id: responsavelId,
        })
      );
      await insert(
        this.db,
        'empresa_usuarios',
        this.row({
          empresa_id: empresaId,
          usuario_id: responsavelId,
          cargo: 'Sócio-administrador',
          responsavel: true,
        })
      );
      this.colaboradores.push({ id: responsavelId, empresaId });
      const [minCol, maxCol] = this.template.colaboradoresPorEmpresa;
      for (let col = 0; col < this.random.int(minCol, maxCol); col += 1) {
        const person = this.nextPerson();
        const cargo = this.random.pick([
          'Analista',
          'Assistente',
          'Coordenador(a)',
          'Gerente',
          'Consultor(a)',
        ]);
        const id = await insert(
          this.db,
          'usuarios',
          this.row({ ...person, tipo_usuario_id: TIPO.colaborador_empresa, cargo })
        );
        await insert(this.db, 'empresa_usuarios', this.row({ empresa_id: empresaId, usuario_id: id, cargo }));
        this.colaboradores.push({ id, empresaId });
      }
      const [minSalas, maxSalas] = this.template.salasPorEmpresa;
      const ocupadas = [];
      for (let room = 0; room < this.random.int(minSalas, maxSalas) && cursor < salas.length; room += 1) {
        const sala = salas[cursor];
        cursor += 1;
        await insert(
          this.db,
          'empresa_unidades',
          this.row({ empresa_id: empresaId, unidade_id: sala.id, inicio: '2024-02-01' })
        );
        await this.db.query(`update unidades set status_ocupacao = 'ocupada' where id = $1`, [sala.id]);
        ocupadas.push(sala.id);
      }
      this.empresas.push({ id: empresaId, salas: ocupadas });
    }
  }

  async buildEquipes() {
    for (const equipe of this.template.equipes) {
      const membros = this.funcionarios.filter((item) => equipe.cargos.includes(item.cargo));
      const id = await insert(
        this.db,
        'equipes',
        this.row({
          nome: equipe.nome,
          zona_id: this.zonas.get(equipe.zona),
          descricao: `Equipe responsável por ${equipe.zona.toLowerCase()}.`,
          responsavel_usuario_id: membros[0]?.id ?? null,
        })
      );
      for (const membro of membros) {
        await insert(
          this.db,
          'equipe_usuarios',
          this.row({ equipe_id: id, usuario_id: membro.id, funcao: membro.cargo })
        );
      }
      this.equipes.set(equipe.nome, { id, responsavel: membros[0]?.id ?? null });
    }
  }

  async buildServicos() {
    for (const [index, prestador] of this.template.prestadores.entries()) {
      const id = await insert(
        this.db,
        'prestadores',
        this.row({
          ...prestador,
          documento:
            prestador.tipo_pessoa === 'PF'
              ? fictionalCpf(this.condominioId * 1000 + 900 + index)
              : fictionalCnpj(this.template.seed * 1000 + 500 + index),
          telefone: fictionalPhone(this.template.seed + 300 + index),
          email: `atendimento.${slugify(prestador.especialidade).replace(/-/g, '')}@example.com`,
        })
      );
      this.prestadores.push(id);
    }
    for (const servico of this.template.servicos) {
      const equipe = this.equipes.get(servico.equipe);
      const id = await insert(
        this.db,
        'servicos',
        this.row({
          nome: servico.nome,
          categoria: servico.categoria,
          descricao: `Atendimento de ${servico.nome.toLowerCase()} para as áreas privativas e comuns.`,
          equipe_id: equipe?.id ?? null,
          responsavel_usuario_id: equipe?.responsavel ?? null,
        })
      );
      for (const prestadorIndex of servico.prestadores) {
        await this.db.query(
          'insert into servico_prestadores (condominio_id, servico_id, prestador_id) values ($1, $2, $3)',
          [this.condominioId, id, this.prestadores[prestadorIndex]]
        );
      }
      this.servicos.push({
        id,
        nome: servico.nome,
        prestadores: servico.prestadores.map((i) => this.prestadores[i]),
      });
    }
  }

  solicitantes() {
    return this.moradores.length > 0
      ? [...this.moradores, ...this.colaboradores.map((c) => ({ id: c.id, empresaId: c.empresaId }))]
      : this.colaboradores;
  }

  unidadeDoSolicitante(solicitante) {
    if (solicitante.unidadeId) {
      return solicitante.unidadeId;
    }
    const empresa = this.empresas.find((item) => item.id === solicitante.empresaId);
    return empresa?.salas[0] ?? null;
  }

  async buildChamados() {
    const solicitantes = this.solicitantes();
    for (let index = 0; index < this.template.chamados; index += 1) {
      const servico = this.random.pick(this.servicos);
      const [titulo, descricao] = this.random.pick(chamadoCatalog[servico.nome]);
      const solicitante = this.random.pick(solicitantes);
      const daysAgo = this.random.int(0, 88);
      const abertoEm = pastAt(daysAgo, this.random.int(7, 20), this.random.pick([0, 10, 25, 40, 55]));
      const statusRoll =
        daysAgo < 5
          ? this.random.weighted([5, 4, 1, 0])
          : daysAgo < 20
            ? this.random.weighted([2, 4, 5, 1])
            : this.random.weighted([1, 1, 8, 1]);
      const status = ['aberto', 'em_andamento', 'resolvido', 'cancelado'][statusRoll];
      const fechadoEm = ['resolvido', 'cancelado'].includes(status)
        ? notAfterNow(plusMinutes(abertoEm, this.random.int(180, 60 * 24 * 4)))
        : null;
      const prestadorId =
        servico.prestadores.length > 0 && this.random.chance(0.6)
          ? this.random.pick(servico.prestadores)
          : null;
      const id = await insert(
        this.db,
        'chamados',
        this.row({
          usuario_id: solicitante.id,
          servico_id: servico.id,
          unidade_id: this.unidadeDoSolicitante(solicitante),
          prestador_id: prestadorId,
          titulo,
          descricao,
          prioridade: this.random.pick(['baixa', 'media', 'media', 'alta']),
          status_id: STATUS_CHAMADO[status],
          aberto_em: abertoEm,
          fechado_em: fechadoEm,
        })
      );
      await insert(
        this.db,
        'chamado_historico',
        this.row({
          chamado_id: id,
          status_anterior_id: null,
          status_novo_id: 1,
          observacao: 'Chamado registrado.',
          admin_id: this.adminId,
          criado_em: abertoEm,
        })
      );
      if (status !== 'aberto') {
        if (status === 'resolvido' || status === 'em_andamento') {
          await insert(
            this.db,
            'chamado_historico',
            this.row({
              chamado_id: id,
              status_anterior_id: 1,
              status_novo_id: 2,
              observacao: 'Atendimento iniciado pela equipe.',
              admin_id: this.adminId,
              criado_em: notAfterNow(plusMinutes(abertoEm, 60)),
            })
          );
        }
        if (fechadoEm) {
          await insert(
            this.db,
            'chamado_historico',
            this.row({
              chamado_id: id,
              status_anterior_id: status === 'resolvido' ? 2 : 1,
              status_novo_id: STATUS_CHAMADO[status],
              observacao:
                status === 'resolvido'
                  ? 'Serviço concluído e validado com o solicitante.'
                  : 'Cancelado a pedido do solicitante.',
              admin_id: this.adminId,
              criado_em: fechadoEm,
            })
          );
        }
      }
      this.chamados.push({ id, status, abertoEm, daysAgo });
    }
  }

  async buildAgendamentos() {
    for (const chamado of this.chamados) {
      if (chamado.status === 'cancelado' || !this.random.chance(chamado.status === 'aberto' ? 0.5 : 0.75)) {
        continue;
      }
      let inicio;
      let status;
      if (chamado.status === 'resolvido') {
        inicio = plusMinutes(chamado.abertoEm, this.random.int(120, 60 * 24 * 2));
        status = 'concluido';
      } else {
        inicio = at(
          this.random.int(0, 10),
          this.random.pick([8, 9, 10, 13, 14, 15, 16]),
          this.random.pick([0, 30])
        );
        status = this.random.chance(0.6) ? 'confirmado' : 'agendado';
      }
      if (inicio > new Date() && status === 'concluido') {
        status = 'confirmado';
      }
      await insert(
        this.db,
        'agendamentos',
        this.row({
          chamado_id: chamado.id,
          inicio,
          fim: plusMinutes(inicio, this.random.pick([60, 90, 120])),
          status,
          observacoes: this.random.pick([
            'Morador estará presente no horário.',
            'Retirar chave na administração.',
            'Levar escada e equipamentos de proteção.',
            'Confirmar acesso com a portaria.',
            null,
          ]),
        })
      );
    }
  }

  async buildVisitas() {
    const destinos = this.unidades.filter(
      (unit) => unit.ocupada || this.empresas.some((empresa) => empresa.salas.includes(unit.id))
    );
    if (destinos.length === 0) {
      return;
    }
    const [min, max] = this.template.visitasPorSemana;
    for (let week = 0; week < 10; week += 1) {
      const total = this.random.int(min, max);
      for (let index = 0; index < total; index += 1) {
        const unit = this.random.pick(destinos);
        const empresa = this.empresas.find((item) => item.salas.includes(unit.id));
        const daysAgo = week * 7 + this.random.int(0, 6);
        const entrada = at(-daysAgo, this.random.int(7, 21), this.random.int(0, 59));
        if (entrada > new Date()) {
          continue;
        }
        const tipo = empresa
          ? this.random.pick(['empresarial', 'empresarial', 'entrega', 'prestador'])
          : this.random.pick(['pessoal', 'pessoal', 'entrega', 'prestador']);
        const saida = plusMinutes(entrada, this.random.int(10, 240));
        await insert(
          this.db,
          'visitas',
          this.row({
            unidade_id: unit.id,
            empresa_id: empresa?.id ?? null,
            visitante_nome: fictionalName(this.random),
            visitante_documento: visitorDocument(this.random),
            tipo,
            motivo: {
              pessoal: 'Visita familiar',
              empresarial: 'Reunião de negócios',
              entrega: 'Entrega de encomenda',
              prestador: 'Serviço técnico',
            }[tipo],
            entrada_em: entrada,
            saida_em: saida > new Date() ? null : saida,
            registrado_por_admin_id: this.adminId,
          })
        );
      }
    }
    for (let index = 0; index < 3; index += 1) {
      const unit = this.random.pick(destinos);
      const empresa = this.empresas.find((item) => item.salas.includes(unit.id));
      await insert(
        this.db,
        'visitas',
        this.row({
          unidade_id: unit.id,
          empresa_id: empresa?.id ?? null,
          visitante_nome: fictionalName(this.random),
          visitante_documento: visitorDocument(this.random),
          tipo: empresa ? 'empresarial' : 'pessoal',
          motivo: empresa ? 'Reunião de negócios' : 'Visita familiar',
          entrada_em: new Date(Date.now() - this.random.int(15, 120) * 60000),
          registrado_por_admin_id: this.adminId,
        })
      );
    }
  }

  async buildAlertas() {
    const setores = this.template.zonas
      .filter((zona) => zona.tipo >= 3)
      .map((zona) => this.zonas.get(zona.nome));
    for (let index = 0; index < this.template.alertas; index += 1) {
      const [tipo, descricao, prioridade] = this.random.pick(alertTemplates);
      const daysAgo = this.random.int(0, 60);
      const chamado = this.random.chance(0.3) ? this.random.pick(this.chamados) : null;
      const unidade = this.random.chance(0.5) ? this.random.pick(this.unidades) : null;
      await insert(
        this.db,
        'alertas',
        this.row({
          tipo,
          descricao,
          prioridade,
          status:
            daysAgo > 14
              ? this.random.pick(['resolvido', 'resolvido', 'lido'])
              : this.random.pick(['pendente', 'pendente', 'lido']),
          usuario_id: this.random.pick(this.funcionarios).id,
          unidade_id: unidade?.id ?? null,
          chamado_id: chamado?.id ?? null,
          zona_id: this.random.pick(setores),
          ocorrido_em: pastAt(daysAgo, this.random.int(6, 22), this.random.int(0, 59)),
          criado_por_admin_id: this.adminId,
        })
      );
    }
  }

  async buildNoticias() {
    const autores = this.moradores.length > 0 ? this.moradores : this.colaboradores;
    for (const noticia of this.template.noticias) {
      const publicadoEm = noticia.rascunho ? null : at(noticia.dias, this.random.int(8, 18), 0);
      await insert(
        this.db,
        'noticias',
        this.row({
          titulo: noticia.titulo,
          slug: slugify(noticia.titulo),
          resumo: noticia.resumo,
          conteudo: noticia.conteudo,
          categoria: noticia.categoria,
          imagem_arquivo_id: await this.image(noticia.imagem, 'noticia'),
          autor_admin_id: this.adminId,
          autor_usuario_id:
            noticia.categoria === 'comunidade' && autores.length > 0 ? this.random.pick(autores).id : null,
          status: noticia.rascunho ? 'rascunho' : 'publicado',
          destaque: Boolean(noticia.destaque),
          publicado_em: publicadoEm,
        })
      );
    }
  }

  async buildEventos() {
    for (const evento of this.template.eventos) {
      const inicio = at(evento.dias, evento.hora, 0);
      await insert(
        this.db,
        'eventos',
        this.row({
          titulo: evento.titulo,
          slug: slugify(evento.titulo),
          descricao: evento.descricao,
          zona_id: this.zonas.get(evento.zona),
          inicio,
          fim: plusMinutes(inicio, evento.duracao),
          imagem_arquivo_id: await this.image(evento.imagem, 'evento'),
          autor_admin_id: this.adminId,
          status: 'agendado',
        })
      );
    }
  }

  async buildEnquetes() {
    for (const enquete of this.template.enquetes) {
      const id = await insert(
        this.db,
        'enquetes',
        this.row({
          pergunta: enquete.pergunta,
          descricao:
            'Enquete demonstrativa. Os votos fictícios foram registrados pela administração; pessoas com acesso ao portal votam pela própria conta.',
          publico_elegivel: enquete.eleitores ?? 'todos',
          zona_id: this.zonas.get(enquete.zona) ?? null,
          inicio: at(enquete.inicio, 8, 0),
          fim: at(enquete.fim, 22, 0),
          status: enquete.rascunho ? 'rascunho' : 'publicada',
          autor_admin_id: this.adminId,
        })
      );
      const opcoes = [];
      for (const [index, texto] of enquete.opcoes.entries()) {
        opcoes.push(
          await insert(this.db, 'enquete_opcoes', this.row({ enquete_id: id, texto, ordem: index + 1 }))
        );
      }
      const eleitores =
        enquete.eleitores === 'colaboradores' || this.moradores.length === 0
          ? this.colaboradores
          : this.moradores;
      const pesos = opcoes.map(() => this.random.int(1, 6));
      for (const eleitor of eleitores) {
        if (!this.random.chance(enquete.votos)) {
          continue;
        }
        await insert(
          this.db,
          'enquete_votos',
          this.row({
            enquete_id: id,
            opcao_id: opcoes[this.random.weighted(pesos)],
            usuario_id: eleitor.id,
            registrado_por_admin_id: this.adminId,
            criado_em: pastAt(
              -Math.min(enquete.inicio + this.random.int(0, 5), 0),
              this.random.int(8, 21),
              this.random.int(0, 59)
            ),
          })
        );
      }
    }
  }

  async build() {
    await this.brand();
    await this.buildZonas();
    await this.buildFuncionarios();
    await this.buildUnidades();
    await this.buildMoradores();
    await this.buildEmpresas();
    await this.buildEquipes();
    await this.buildServicos();
    await this.buildChamados();
    await this.buildAgendamentos();
    await this.buildVisitas();
    await this.buildAlertas();
    await this.buildNoticias();
    await this.buildEventos();
    await this.buildEnquetes();
  }
}

export async function buildCondominioDataset(db, templateKey, condominioId, adminId = null) {
  const template = TEMPLATES[templateKey];
  if (!template) {
    throw new Error(`Template de seed inexistente: ${templateKey}`);
  }
  await new DatasetBuilder(db, template, condominioId, adminId).build();
}

export const SHOWCASE_TEMPLATES = ['aurora', 'businessTower', 'urbanLife'];
