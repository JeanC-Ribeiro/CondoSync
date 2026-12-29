# Arquitetura

O CondoSync é um **monólito modular** em Node.js: um único processo HTTP serve a API REST, o painel administrativo, o portal público e os arquivos de mídia, sobre um único banco PostgreSQL. Não há filas, cache externo nem microsserviços — a escala esperada (dezenas de condomínios, centenas de usuários simultâneos) não justifica essa complexidade.

## Estrutura

```
src/
  app.js            montagem do Express (ordem de middlewares e rotas)
  server.js         inicialização, limpeza periódica da demonstração, desligamento gracioso
  config/           env.js (variáveis validadas com zod), database.js (pool pg e transações)
  db/               migrator.js (migrations com checksum e advisory lock), safety.js (trava de banco de teste)
  middlewares/      security, auth (sessão, CSRF, Origin), tenant, rateLimits, errorHandler
  resources/        definições declarativas dos recursos CRUD
  repositories/     crudRepository.js (SQL genérico parametrizado)
  services/         regras de negócio por domínio
  routes/           montagem de /api/v1, /admin, /blog, /media, sitemap
  docs/openapi.js   geração da especificação OpenAPI a partir dos recursos
  validators/       esquemas zod compartilhados
  utils/            erros, respostas, datas, documentos, slug, logger
public/
  admin/            SPA administrativa (HTML + módulos ES)
  blog/             portal público
  assets/           CSS, imagens, logotipo, tema
db/migrations       SQL versionado (NNN_nome.sql)
db/seeds            dados fictícios reproduzíveis
scripts/            CLIs de banco, administração, demonstração e qualidade
tests/              unit, integration, e2e
```

## Fluxo de uma requisição autenticada

```
cliente ──► helmet (CSP, cabeçalhos) ──► cookie-parser ──► express.json (256 kB)
        ──► loadSession (cookie → hash HMAC → tabela sessoes)
        ──► /api/v1: Cache-Control no-store por padrão ──► rate limit ──► verificação de Origin ──► CSRF (X-CSRF-Token)
        ──► /condominios/:condominioId/*: requireAuth ──► requireCondominioAccess
        ──► rota do recurso ──► serviço (zod strictObject, regras) ──► repositório (SQL parametrizado)
        ──► resposta { data, meta } ou erro { error: { code, message, details } }
```

`requireCondominioAccess` carrega o condomínio e confirma o vínculo do administrador em **toda** requisição. O condomínio selecionado no frontend serve apenas para montar a URL; o servidor nunca confia nele.

## Motor CRUD declarativo

Cada recurso em `src/resources` descreve:

- tabela, colunas de seleção (`selectSql`) e junções (`fromSql`);
- `createSchema` (`z.strictObject`) e, quando necessário, `updateSchema`; por padrão a atualização parcial deriva do esquema de criação;
- `scopes` e `fixedValues` (ex.: `moradores` é `usuarios` com `tipo_usuario_id` fixo);
- `references`: campos que apontam para outros registros e são validados no mesmo condomínio, ativos e do tipo correto;
- `searchColumns`, `filters`, `sortColumns` (whitelist), `defaultSort`;
- ganchos (`prepareCreate`, `prepareUpdate`, `validate`, `afterSave`, `beforeInactivate`, `beforeReactivate`, `decorate`) e campos virtuais (ex.: opções da enquete).

`crudService` aplica validação, verificação de referências, cotas da demonstração, auditoria e transação; `crudRepository` gera o SQL com nomes de coluna vindos apenas da definição. O resultado são rotas uniformes (`GET/POST /recurso`, `GET/PATCH/PUT/DELETE /recurso/:id`, `POST /recurso/:id/reativar`) e uma especificação OpenAPI gerada do mesmo lugar.

Operações que não são CRUD ficam em serviços próprios: `operacaoService` (status do chamado, saída de visita, votos, históricos), `links.js`/`linkService` (vínculos N:N), `dashboardService`, `chartService`, `reportService`, `uploadService`, `demoService`, `publicService`.

## Frontend administrativo

SPA sem framework em `public/admin/js`:

- `router.js` usa a History API e intercepta links internos de `/admin`;
- `app.js` monta navegação, seletor de condomínio, banner da demonstração, tema e sessão, e concentra o encerramento usado por **Sair** e **Encerrar**;
- `api.js` faz as requisições e confirma no servidor o fim da sessão (`endSession`), distinguindo sessão encerrada, substituída e falha de comunicação;
- `resources.js` configura as telas genéricas (colunas, filtros, campos de formulário, seções de detalhe) e `pages/resource.js` as renderiza — listagem com busca, filtros, ordenação, paginação e estado na URL; formulário em modal que envia apenas campos alterados; detalhes com seções relacionadas;
- páginas específicas: dashboard, agenda, relatórios, auditoria, plataforma (condomínios e administradores), perfil;
- `dom.js` cria elementos com `textContent` — dados do usuário nunca passam por `innerHTML`;
- `charts.js` aplica as cores do tema ao Chart.js e redesenha ao trocar de tema.

O servidor protege `/admin/*`: sem sessão, redireciona para `/admin/login?next=...`. Quando o navegador restaura uma página do painel, ela permanece oculta até ser recarregada do servidor (ver [segurança](seguranca.md#cache-de-respostas-privadas)).

## Portal público

`/blog/:slug` é servido por `pageRoutes.js`, que injeta no HTML, já escapados, título, descrição, imagem, URL canônica e `robots` do conteúdo solicitado (notícia, evento, enquete). Conteúdo inexistente ou não publicado retorna 404 no próprio servidor. Depois, `public/blog/js/portal.js` navega no cliente usando a API pública somente leitura (`/api/v1/publico`); `session.js` mantém a sessão do portal e confirma o seu encerramento. O sitemap (`/sitemap.xml`) lista portais publicados, notícias e eventos públicos, excluindo condomínios demonstrativos.

## Ambiente demonstrativo

Ao iniciar a demonstração, o servidor cria uma linha em `demo_sessoes`, um administrador temporário e cópias dos três condomínios de exemplo marcadas com `demo_sessao_id`. Todas as tabelas de negócio dependem do condomínio com `on delete cascade`, de modo que encerrar, restaurar ou expirar a sessão remove os dados com um único `delete`. Uma rotina periódica (`DEMO_CLEANUP_INTERVAL_MINUTES`) apaga sessões expiradas e arquivos locais associados.

## Arquivos e mídia

Uploads são lidos em memória (multer), validados com sharp pelo conteúdo real, redimensionados e regravados em WebP, e então armazenados em disco (`STORAGE_DRIVER=local`) ou no próprio banco (`database`). `/media/:id` entrega arquivos públicos a qualquer um e privados apenas a administradores com acesso ao condomínio.
