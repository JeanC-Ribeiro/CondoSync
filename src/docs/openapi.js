import { z } from 'zod';

function jsonSchema(schema) {
  try {
    return z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input' });
  } catch {
    return { type: 'object' };
  }
}

const errorResponse = { $ref: '#/components/responses/Erro' };

function standardResponses(extra = {}) {
  return {
    400: errorResponse,
    401: errorResponse,
    403: errorResponse,
    404: errorResponse,
    429: errorResponse,
    ...extra,
  };
}

const tenantParam = { name: 'condominioId', in: 'path', required: true, schema: { type: 'integer' } };
const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'integer' } };
const arquivoParam = {
  name: 'arquivoId',
  in: 'path',
  required: true,
  schema: { type: 'string', format: 'uuid' },
};
const childParam = { name: 'childId', in: 'path', required: true, schema: { type: 'integer' } };
const votoParam = { name: 'votoId', in: 'path', required: true, schema: { type: 'integer' } };
const adminParam = { name: 'adminId', in: 'path', required: true, schema: { type: 'integer' } };
const slugParam = { name: 'slug', in: 'path', required: true, schema: { type: 'string' } };
const enqueteParam = { name: 'enqueteId', in: 'path', required: true, schema: { type: 'integer' } };
const portalSecurity = [{ portal: [] }];
const publicItemParam = (name) => ({ name, in: 'path', required: true, schema: { type: 'string' } });

function publicGet(summary, parameters = [slugParam]) {
  return { get: { ...simple('Portal público', summary, { parameters }), security: [] } };
}

function linkDelete(tag, summary) {
  return { delete: simple(tag, summary, { parameters: [tenantParam, idParam, childParam] }) };
}

function historicoPath(tag) {
  return {
    get: simple(tag, 'Histórico: unidades, empresas, equipes, chamados e visitas', {
      parameters: [tenantParam, idParam],
    }),
  };
}

function listParameters(def) {
  const base = [
    { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
    { name: 'pageSize', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
    { name: 'q', in: 'query', description: 'Busca textual', schema: { type: 'string' } },
    { name: 'sort', in: 'query', schema: { type: 'string', enum: Object.keys(def.sortColumns) } },
    { name: 'order', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'] } },
    { name: 'ativo', in: 'query', schema: { type: 'string', enum: ['ativos', 'inativos', 'todos'] } },
  ];
  const filters = Object.keys(def.filters ?? {}).map((name) => ({
    name,
    in: 'query',
    schema: { type: 'string' },
  }));
  return [tenantParam, ...base, ...filters];
}

function resourcePaths(name, def) {
  const tag = def.label;
  const collection = `/condominios/{condominioId}/${name}`;
  const item = `${collection}/{id}`;
  const body = { required: true, content: { 'application/json': { schema: jsonSchema(def.createSchema) } } };
  const patchBody = {
    required: true,
    content: { 'application/json': { schema: jsonSchema(def.updateSchema) } },
  };
  return {
    [collection]: {
      get: {
        tags: [tag],
        summary: `Listar ${name}`,
        parameters: listParameters(def),
        responses: standardResponses({ 200: { $ref: '#/components/responses/Lista' } }),
      },
      post: {
        tags: [tag],
        summary: `Criar ${def.label.toLowerCase()}`,
        parameters: [tenantParam],
        requestBody: body,
        responses: standardResponses({
          201: { $ref: '#/components/responses/Registro' },
          409: errorResponse,
          422: errorResponse,
        }),
      },
    },
    [item]: {
      get: {
        tags: [tag],
        summary: 'Detalhar',
        parameters: [tenantParam, idParam],
        responses: standardResponses({ 200: { $ref: '#/components/responses/Registro' } }),
      },
      patch: {
        tags: [tag],
        summary: 'Atualizar parcialmente',
        parameters: [tenantParam, idParam],
        requestBody: patchBody,
        responses: standardResponses({
          200: { $ref: '#/components/responses/Registro' },
          409: errorResponse,
          422: errorResponse,
        }),
      },
      put: {
        tags: [tag],
        summary: 'Atualizar validando todos os campos obrigatórios',
        parameters: [tenantParam, idParam],
        requestBody: body,
        responses: standardResponses({ 200: { $ref: '#/components/responses/Registro' } }),
      },
      delete: {
        tags: [tag],
        summary: 'Inativar (exclusão lógica)',
        parameters: [tenantParam, idParam],
        responses: standardResponses({
          200: { $ref: '#/components/responses/Registro' },
          409: errorResponse,
        }),
      },
    },
    [`${item}/reativar`]: {
      post: {
        tags: [tag],
        summary: 'Reativar',
        parameters: [tenantParam, idParam],
        responses: standardResponses({
          200: { $ref: '#/components/responses/Registro' },
          409: errorResponse,
        }),
      },
    },
  };
}

function portal(summary, { parameters = [slugParam], body, ok = 200, security = portalSecurity } = {}) {
  return { ...simple('Portal do morador e colaborador', summary, { parameters, body, ok }), security };
}

function portalAccessPaths(resource) {
  const parameters = [tenantParam, idParam];
  return {
    [`/condominios/{condominioId}/${resource}/{id}/portal`]: {
      get: simple('Acesso ao portal', 'Situação do acesso ao portal', { parameters }),
      post: simple(
        'Acesso ao portal',
        'Habilitar acesso ou gerar nova senha temporária (exibida uma única vez)',
        {
          parameters,
        }
      ),
      delete: simple('Acesso ao portal', 'Desativar acesso e encerrar sessões do portal', { parameters }),
    },
  };
}

const PORTAL_PATHS = {
  '/portal/{slug}/login': {
    post: portal('Entrar no portal do condomínio', {
      security: [],
      body: {
        type: 'object',
        required: ['email', 'senha'],
        properties: { email: { type: 'string' }, senha: { type: 'string' } },
      },
    }),
  },
  '/portal/{slug}/logout': { post: portal('Sair do portal', { ok: 204 }) },
  '/portal/{slug}/sessao': { get: portal('Conta autenticada, perfis e token CSRF do portal') },
  '/portal/{slug}/senha': {
    post: portal('Alterar a própria senha', {
      ok: 204,
      body: {
        type: 'object',
        required: ['senha_atual', 'nova_senha'],
        properties: { senha_atual: { type: 'string' }, nova_senha: { type: 'string' } },
      },
    }),
  },
  '/portal/{slug}/participacoes': {
    get: portal('Histórico de participação em enquetes (sem a opção escolhida)'),
  },
  '/portal/{slug}/enquetes/{enqueteId}/participacao': {
    get: portal('Elegibilidade e situação de participação na enquete', {
      parameters: [slugParam, enqueteParam],
    }),
  },
  '/portal/{slug}/enquetes/{enqueteId}/votos': {
    post: portal('Registrar voto definitivo', {
      parameters: [slugParam, enqueteParam],
      ok: 201,
      body: { type: 'object', required: ['opcao_id'], properties: { opcao_id: { type: 'integer' } } },
    }),
  },
  ...portalAccessPaths('usuarios'),
  ...portalAccessPaths('moradores'),
  ...portalAccessPaths('colaboradores'),
};

function simple(tag, summary, { parameters = [], body, ok = 200 } = {}) {
  return {
    tags: [tag],
    summary,
    parameters,
    ...(body ? { requestBody: { required: true, content: { 'application/json': { schema: body } } } } : {}),
    responses: standardResponses({ [ok]: { description: 'Sucesso' } }),
  };
}

const EXTRA_PATHS = {
  '/health': {
    get: {
      tags: ['Sistema'],
      summary: 'Verificação de saúde',
      security: [],
      responses: { 200: { description: 'OK' }, 503: { description: 'Banco indisponível' } },
    },
  },
  '/auth/login': {
    post: {
      ...simple('Autenticação', 'Login', {
        body: {
          type: 'object',
          required: ['email', 'senha'],
          properties: { email: { type: 'string' }, senha: { type: 'string' } },
        },
      }),
      security: [],
    },
  },
  '/auth/logout': { post: simple('Autenticação', 'Logout', { ok: 204 }) },
  '/auth/me': { get: simple('Autenticação', 'Sessão atual, token CSRF e condomínios acessíveis') },
  '/auth/senha': {
    post: simple('Autenticação', 'Alterar senha', {
      ok: 204,
      body: {
        type: 'object',
        properties: { senha_atual: { type: 'string' }, nova_senha: { type: 'string' } },
      },
    }),
  },
  '/referencias': {
    get: simple('Referências', 'Tipos de usuário, tipos de zona, status de chamado e enumerações'),
  },
  '/tipos_usuario': { get: simple('Referências', 'Tipos de usuário (equivalente ao endpoint original)') },
  '/tipos_zona': { get: simple('Referências', 'Tipos de zona (equivalente ao endpoint original)') },
  '/status_chamado': { get: simple('Referências', 'Status de chamado (equivalente ao endpoint original)') },
  '/condominios': {
    get: simple('Condomínios', 'Condomínios acessíveis'),
    post: simple('Condomínios', 'Criar condomínio (administrador geral)', { ok: 201 }),
  },
  '/condominios/{condominioId}': {
    get: simple('Condomínios', 'Detalhar condomínio', { parameters: [tenantParam] }),
    patch: simple('Condomínios', 'Atualizar condomínio e portal', { parameters: [tenantParam] }),
    delete: simple('Condomínios', 'Inativar condomínio (administrador geral)', { parameters: [tenantParam] }),
  },
  '/condominios/{condominioId}/dashboard': {
    get: simple('Indicadores', 'Indicadores e gráficos do dashboard', { parameters: [tenantParam] }),
  },
  '/condominios/{condominioId}/graficos/{nome}': {
    get: simple(
      'Indicadores',
      'Dados de gráfico (visitas-semana, chamados-status, servicos-agendados, servicos-solicitados, atividades-setor, ocupacao, enquete)',
      {
        parameters: [tenantParam, { name: 'nome', in: 'path', required: true, schema: { type: 'string' } }],
      }
    ),
  },
  '/condominios/{condominioId}/relatorios/{nome}.pdf': {
    get: simple('Relatórios', 'Relatório PDF', {
      parameters: [tenantParam, { name: 'nome', in: 'path', required: true, schema: { type: 'string' } }],
    }),
  },
  '/condominios/{condominioId}/auditoria': {
    get: simple('Indicadores', 'Histórico de ações administrativas', { parameters: [tenantParam] }),
  },
  '/condominios/{condominioId}/arquivos': {
    post: simple('Arquivos', 'Upload de imagem (multipart: arquivo, finalidade)', {
      parameters: [tenantParam],
      ok: 201,
    }),
  },
  '/condominios/{condominioId}/arquivos/{arquivoId}': {
    get: simple('Arquivos', 'Metadados do arquivo', { parameters: [tenantParam, arquivoParam] }),
    delete: simple('Arquivos', 'Remover arquivo', { parameters: [tenantParam, arquivoParam], ok: 204 }),
  },
  '/condominios/{condominioId}/chamados/{id}/status': {
    post: simple('Chamado', 'Transição de status', { parameters: [tenantParam, idParam] }),
  },
  '/condominios/{condominioId}/chamados/{id}/historico': {
    get: simple('Chamado', 'Histórico operacional', { parameters: [tenantParam, idParam] }),
  },
  '/condominios/{condominioId}/visitas/{id}/saida': {
    post: simple('Visita', 'Registrar saída', { parameters: [tenantParam, idParam] }),
  },
  '/condominios/{condominioId}/enquetes/{id}/votos': {
    get: simple('Enquete', 'Votos registrados', { parameters: [tenantParam, idParam] }),
    post: simple('Enquete', 'Registrar voto administrativo', { parameters: [tenantParam, idParam], ok: 201 }),
  },
  '/condominios/{condominioId}/enquetes/{id}/votos/{votoId}': {
    delete: simple('Enquete', 'Anular voto (exclusão lógica)', {
      parameters: [tenantParam, idParam, votoParam],
    }),
  },
  '/condominios/{condominioId}/zonas/{id}/resumo': {
    get: simple('Zona', 'Resumo da zona: unidades, equipes, eventos e alertas', {
      parameters: [tenantParam, idParam],
    }),
  },
  '/condominios/{condominioId}/prestadores/{id}/atendimentos': {
    get: simple('Prestador', 'Chamados e agendamentos atendidos', { parameters: [tenantParam, idParam] }),
  },
  '/condominios/{condominioId}/usuarios/{id}/historico': historicoPath('Usuário'),
  '/condominios/{condominioId}/moradores/{id}/historico': historicoPath('Morador'),
  '/condominios/{condominioId}/funcionarios/{id}/historico': historicoPath('Funcionário'),
  '/condominios/{condominioId}/colaboradores/{id}/historico': historicoPath('Colaborador'),
  '/condominios/{condominioId}/unidades/{id}/usuarios/{childId}': linkDelete(
    'Unidade',
    'Desvincular morador'
  ),
  '/condominios/{condominioId}/residencias/{id}/usuarios': {
    get: simple('Residência', 'Moradores da residência', { parameters: [tenantParam, idParam] }),
    post: simple('Residência', 'Vincular morador', { parameters: [tenantParam, idParam], ok: 201 }),
  },
  '/condominios/{condominioId}/residencias/{id}/usuarios/{childId}': linkDelete(
    'Residência',
    'Desvincular morador'
  ),
  '/condominios/{condominioId}/empresas/{id}/usuarios/{childId}': linkDelete(
    'Empresa',
    'Desvincular colaborador'
  ),
  '/condominios/{condominioId}/empresas/{id}/unidades/{childId}': linkDelete('Empresa', 'Desvincular sala'),
  '/condominios/{condominioId}/equipes/{id}/membros/{childId}': linkDelete(
    'Equipe',
    'Desvincular funcionário'
  ),
  '/condominios/{condominioId}/reativar': {
    post: simple('Condomínios', 'Reativar condomínio (administrador geral)', { parameters: [tenantParam] }),
  },
  '/condominios/{condominioId}/unidades/{id}/usuarios': {
    get: simple('Unidade', 'Moradores da unidade (equivalente a /residencia_usuario)', {
      parameters: [tenantParam, idParam],
    }),
    post: simple('Unidade', 'Vincular morador', { parameters: [tenantParam, idParam], ok: 201 }),
  },
  '/condominios/{condominioId}/empresas/{id}/usuarios': {
    get: simple('Empresa', 'Colaboradores (equivalente a /empresa_usuario)', {
      parameters: [tenantParam, idParam],
    }),
    post: simple('Empresa', 'Vincular colaborador', { parameters: [tenantParam, idParam], ok: 201 }),
  },
  '/condominios/{condominioId}/empresas/{id}/unidades': {
    get: simple('Empresa', 'Salas ocupadas', { parameters: [tenantParam, idParam] }),
    post: simple('Empresa', 'Vincular sala', { parameters: [tenantParam, idParam], ok: 201 }),
  },
  '/condominios/{condominioId}/equipes/{id}/membros': {
    get: simple('Equipe', 'Membros (equivalente a /equipe_usuario)', { parameters: [tenantParam, idParam] }),
    post: simple('Equipe', 'Vincular funcionário', { parameters: [tenantParam, idParam], ok: 201 }),
  },
  '/administradores': {
    get: simple('Administradores', 'Listar (administrador geral)'),
    post: simple('Administradores', 'Criar', { ok: 201 }),
  },
  '/administradores/{adminId}': {
    get: simple('Administradores', 'Detalhar', { parameters: [adminParam] }),
    patch: simple('Administradores', 'Atualizar', { parameters: [adminParam] }),
    delete: simple('Administradores', 'Inativar', { parameters: [adminParam] }),
  },
  '/administradores/{adminId}/reativar': {
    post: simple('Administradores', 'Reativar', { parameters: [adminParam] }),
  },
  '/publico/condominios': { get: { ...simple('Portal público', 'Portais públicos'), security: [] } },
  '/publico/condominios/{slug}': publicGet('Página inicial do portal'),
  '/publico/condominios/{slug}/sobre': publicGet('Dados públicos do condomínio'),
  '/publico/condominios/{slug}/noticias/{noticiaSlug}': publicGet('Notícia publicada', [
    slugParam,
    publicItemParam('noticiaSlug'),
  ]),
  '/publico/condominios/{slug}/eventos/{eventoSlug}': publicGet('Evento público', [
    slugParam,
    publicItemParam('eventoSlug'),
  ]),
  '/publico/condominios/{slug}/enquetes/{enqueteId}': publicGet(
    'Enquete pública e resultado (quando liberado)',
    [slugParam, publicItemParam('enqueteId')]
  ),
  '/publico/condominios/{slug}/noticias': {
    ...publicGet('Notícias publicadas (paginação, categoria e busca)'),
  },
  '/publico/condominios/{slug}/eventos': {
    ...publicGet('Eventos públicos (futuros ou passados)'),
  },
  '/publico/condominios/{slug}/enquetes': {
    ...publicGet('Enquetes públicas (consulta)'),
  },
  '/demo': {
    get: { ...simple('Demonstração', 'Configuração e limites do ambiente demonstrativo'), security: [] },
  },
  '/demo/status': { get: simple('Demonstração', 'Expiração e uso das cotas da sessão demonstrativa') },
  '/demo/sessoes': {
    post: { ...simple('Demonstração', 'Iniciar sessão demonstrativa isolada', { ok: 201 }), security: [] },
    delete: simple('Demonstração', 'Encerrar sessão demonstrativa', { ok: 204 }),
  },
  '/demo/portal': {
    post: {
      ...simple(
        'Demonstração',
        'Experimentar o portal como morador ou colaborador fictício (cópia isolada)',
        {
          ok: 201,
          body: {
            type: 'object',
            required: ['slug'],
            properties: {
              slug: { type: 'string' },
              perfil: { type: 'string', enum: ['morador', 'colaborador'] },
            },
          },
        }
      ),
      security: [],
    },
    delete: {
      ...simple('Demonstração', 'Encerrar a demonstração do portal', { ok: 204 }),
      security: portalSecurity,
    },
  },
  '/demo/restaurar': {
    post: simple('Demonstração', 'Restaurar dados iniciais da sessão demonstrativa', { ok: 204 }),
  },
};

export function buildOpenApi(crudServices, { serverUrl }) {
  const paths = { ...EXTRA_PATHS, ...PORTAL_PATHS };
  for (const [name, service] of Object.entries(crudServices)) {
    Object.assign(paths, resourcePaths(name, service.def));
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'CondoSync API',
      version: '1.0.0',
      description:
        'API REST do CondoSync. Rotas de condomínio exigem sessão (cookie HttpOnly) e cabeçalho X-CSRF-Token nas operações de escrita. DELETE realiza inativação lógica.',
    },
    servers: [{ url: `${serverUrl}/api/v1` }],
    security: [{ sessao: [] }],
    components: {
      securitySchemes: {
        sessao: { type: 'apiKey', in: 'cookie', name: 'condosync_sid' },
        portal: { type: 'apiKey', in: 'cookie', name: 'condosync_portal_sid' },
      },
      responses: {
        Erro: {
          description: 'Erro padronizado',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  error: {
                    type: 'object',
                    properties: { code: { type: 'string' }, message: { type: 'string' }, details: {} },
                  },
                },
              },
            },
          },
        },
        Lista: {
          description: 'Lista paginada',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { data: { type: 'array', items: { type: 'object' } }, meta: { type: 'object' } },
              },
            },
          },
        },
        Registro: {
          description: 'Registro',
          content: {
            'application/json': { schema: { type: 'object', properties: { data: { type: 'object' } } } },
          },
        },
      },
    },
    paths,
  };
}
