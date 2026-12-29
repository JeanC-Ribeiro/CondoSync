# Rastreabilidade

Relação entre cada requisito ([requisitos.md](requisitos.md)), onde ele está implementado e como é verificado. Caminhos de teste: `tests/unit` (U), `tests/integration` (I), `tests/e2e` (E). Verificações manuais no navegador estão registradas no [relatório final](relatorio-final.md).

## Requisitos gerais

| Requisito | Implementação | Verificação |
| --- | --- | --- |
| RG-01 CRUDs | `src/resources/*` + `src/services/crudService.js` + `src/repositories/crudRepository.js`; telas em `public/admin/js/resources.js` | I `crud.test.js`; E `admin.spec.js` (cadastro de morador) |
| RG-02 Consumo de APIs | Painel e portal consomem exclusivamente a API REST própria (`/api/v1`) | I (todas as suítes usam a API); E |
| RG-03 Gráficos | `src/services/chartService.js`, `public/admin/js/charts.js`, `public/blog/js/portal.js` | I `system.test.js` (séries); E (canvas no dashboard e na enquete) |
| RG-04 PDF | `src/services/reportService.js`, `src/services/pdf/pdfDocument.js` | I `system.test.js` (todos os relatórios geram `%PDF-`) |
| RG-05 Busca | `searchColumns` e `filters` de cada recurso; `q` e filtros na listagem | I `crud.test.js` (busca, filtro, ordenação, `q=%`); E (busca de morador) |
| RG-06 Integração entre equipes | Relacionamentos nativos (ver RF-04) | I `crud.test.js`, `operations.test.js` |
| RG-07 Exclusão lógica | `DELETE` → `ativo=false`; listagens filtram ativos; `POST /:id/reativar` | I `crud.test.js` (inativação, dependências, reativação) |
| RG-08 Datas de criação/atualização | Colunas `criado_em`/`atualizado_em` com gatilho em todas as tabelas de negócio (`db/migrations`) | `npm run db:verify`; I `crud.test.js` |

## Equipes 1 a 4

| Requisito | Implementação | Verificação |
| --- | --- | --- |
| E1-01 Moradores | Recurso `moradores` (`src/resources/usuarios.js`) | I `crud.test.js`, `tenancy.test.js`; E |
| E1-02 Unidades/zonas residenciais | `zonas`, `residencias` (`src/resources/estrutura.js`) | I `crud.test.js` |
| E1-03 Residência↔morador | `unidade_usuarios`, rotas `/unidades/:id/usuarios` (`src/services/links.js`) | I `crud.test.js` (vínculo e ocupação) |
| E1-04 Visitas | `src/resources/visitas.js`; saída em `operacaoService.registerVisitExit` | I `operations.test.js`, `tenancy.test.js` |
| E1-05 Visitas por semana | Gráfico `visitas-semana` | I `system.test.js`; E (dashboard) |
| E1-06 PDF por residência | Relatório `visitas-por-unidade` | I `system.test.js` |
| E1-07 Busca por morador ou data | Filtros `usuario_id`, `periodo_de`, `periodo_ate` em visitas | I `crud.test.js` (mecanismo de filtros) |
| E1-08 Histórico do morador | `GET /moradores/:id/historico` (`operacaoService.usuarioHistorico`) | Verificação manual (modal de detalhes) |
| E2-01 Chamados | `src/resources/chamados.js` | I `operations.test.js`, `tenancy.test.js` |
| E2-02 Serviços | `src/resources/servicos.js` (responsável, equipe, prestadores) | I `crud.test.js` |
| E2-03 Agendamentos | `agendamentos` em `src/resources/chamados.js` | I `operations.test.js` |
| E2-04 Serviços mais agendados | Gráfico `servicos-agendados` | I `system.test.js` |
| E2-05 Agenda da semana | Relatório `agenda-semanal`; tela `pages/agenda.js` | I `system.test.js`; E (navegação mobile para a agenda) |
| E2-06 Busca por serviço ou período | Filtros `servico_id`, `periodo_de/ate` | I `crud.test.js` |
| E2-07 Responsáveis pelos serviços | `servicos.responsavel_usuario_id` e `equipe_id` | I `tenancy.test.js` (referência cruzada rejeitada) |
| E3-01 Funcionários | Recurso `funcionarios` | I `tenancy.test.js`, `operations.test.js` |
| E3-02 Setores/zonas | `zonas` com tipo administrativo e responsável | I `crud.test.js` |
| E3-03 Equipes e membros | `src/resources/equipes.js`, `/equipes/:id/membros` | I `crud.test.js` |
| E3-04 Alertas | `alertas` em `src/resources/chamados.js` | I `tenancy.test.js` |
| E3-05 Ações por setor | Gráfico `atividades-setor` | I `system.test.js` |
| E3-06 Atividades administrativas | Relatório `atividades-administrativas` | I `system.test.js` |
| E3-07 Busca por setor ou funcionário | Filtros `zona_id`, `usuario_id`, `setor_zona_id` | I `crud.test.js` |
| E3-08 Enquetes/eventos do setor | `GET /zonas/:id/resumo` | Verificação manual (modal da zona) |
| E4-01 Notícias | `noticias` em `src/resources/conteudo.js` | I `uploads-public.test.js` |
| E4-02 Eventos | `eventos` (zona obrigatória, autor opcional) | I `uploads-public.test.js` |
| E4-03 Enquetes | `enquetes`, `enquete_opcoes`, `enquete_votos` | I `operations.test.js` |
| E4-04 Resultado em gráfico | Gráfico `enquete`; portal | E `portal.spec.js` (canvas) |
| E4-05 PDF consolidado | Relatório `enquete-resultados` | I `system.test.js` (enquete inexistente rejeitada); verificação manual do PDF |
| E4-06 Busca por status ou período | Filtros `situacao`, `status`, `periodo_de/ate` | I `crud.test.js` |
| E4-07 Autoria de moradores | `autor_usuario_id` em notícias, eventos e enquetes | Verificação manual |
| API-01 Tabelas de referência | `tipos_usuario`, `tipos_zona`, `status_chamado`; rotas equivalentes | I `system.test.js` (OpenAPI) |
| API-02 Empresas | `src/resources/empresas.js`, vínculos com colaboradores e salas | I `crud.test.js` |
| API-03 Senha preservada | Usuários de negócio não têm senha; administradores alteram senha só por `/auth/senha` | I `auth.test.js` |

## Reconstrução

| Requisito | Implementação | Verificação |
| --- | --- | --- |
| RF-01 Multicondomínios | `condominios.tipo`; `state.supportsResidential/Business` no painel | I `tenancy.test.js`; E |
| RF-02 Perfis | `administradores.papel`, `requirePlatformAdmin`, `requireCondominioAccess` | I `tenancy.test.js` |
| RF-03 Autenticação | `authService`, `sessionService`, `middlewares/auth.js`, `endSession` em `public/admin/js/api.js` | I `auth.test.js`, `session-pages.test.js`; E `admin.spec.js`, `admin-logout.spec.js` |
| RF-04 Integração nativa | Chaves compostas e consultas de histórico/resumo | I `tenancy.test.js` |
| RF-05 Empresarial | Empresas, salas, colaboradores, visitas empresariais | I `crud.test.js`; E (captura de empresas) |
| RF-06 Prestadores | `prestadores`, `servico_prestadores`, `/prestadores/:id/atendimentos` | I `crud.test.js` |
| RF-07 Status do chamado | `TRANSICOES_CHAMADO`, `chamado_historico` | I `operations.test.js` |
| RF-08 Saída de visitas | `/visitas/:id/saida`, filtro `presentes` | I `operations.test.js` |
| RF-09 Votos administrativos | `operacaoService.registerVote/annulVote` | I `operations.test.js` |
| RF-10 Dashboard | `src/services/dashboardService.js`, `pages/dashboard.js` | I `system.test.js`, `tenancy.test.js`; E |
| RF-11 Agenda | `pages/agenda.js` | E `admin.spec.js` (mobile) |
| RF-12 Relatórios | `REPORTS` (nove) | I `system.test.js` |
| RF-13 Uploads | `uploadService`, `arquivoRoutes`, `mediaRoutes` | I `uploads-public.test.js`, `tenancy.test.js`, `demo.test.js` |
| RF-14 Portal público | `publicService`, `pageRoutes`, `public/blog` | I `uploads-public.test.js`; E `portal.spec.js` |
| RF-15 Demonstração | `demoService`, `demoRoutes`, `demoQuotaService` | I `demo.test.js`; E `admin.spec.js`, `admin-logout.spec.js` |
| RF-16 Auditoria | `auditService`, `/auditoria` | I `crud.test.js` |
| RF-17 OpenAPI | `src/docs/openapi.js`, `/api/docs` | I `system.test.js` |
| RF-18 Endpoints de referência | `systemRoutes.js` | I `system.test.js` |
| RF-19 Acesso ao portal | `portalAccountService`, `tenantRoutes` (`/:id/portal`), `sections.portalAccessSection`, migration 005 | I `portal.test.js`; E `portal-area.spec.js` |
| RF-20 Conta no portal | `portalAuthService`, `portalSessionService`, `middlewares/portalAuth.js`, `public/blog/js/account.js`, `public/blog/js/session.js` | I `portal.test.js`, `portal-logout.test.js`; E `portal-area.spec.js`, `portal-logout.spec.js` |
| RF-21 Votação pelo portal | `portalVoteService.castPortalVote`, índice `enquete_votos_eleitor_chave_unico`, gatilhos `definir_eleitor_chave`/`proteger_voto_portal` | I `portal.test.js` (concorrência, duplicidade, período, público, outro condomínio, CPF recriado), `operations.test.js` |
| RF-22 Sigilo | `operacaoService.listVotes`, `participationHistory`, API pública agregada, relatório PDF | I `portal.test.js`; E `portal-area.spec.js` ("Voto secreto") |
| RF-23 Demonstração do portal | `demoService.startPortalDemo/endPortalDemo`, `POST/DELETE /demo/portal` | I `demo.test.js`, `portal-logout.test.js`; E `portal-area.spec.js`, `portal-logout.spec.js` |
| RF-24 Ajustes de apresentação | `state.unitTerms`, collation `ordenacao_natural` (migration 006), `authorCell`, grade de KPIs 2/5/10 | E `responsive.spec.js`, capturas |
| RNF-01 Isolamento | Middleware de tenant, FKs compostas | I `tenancy.test.js`, `demo.test.js`; `npm run db:verify` |
| RNF-02 Proteções | `middlewares/*`, `passwordService`, `uploadService`; política de cache em `src/app.js` e `pageRoutes` | I `auth.test.js`, `system.test.js`, `uploads-public.test.js`, `session-pages.test.js`, `api-cache.test.js`; E `restored-pages.spec.js`; U `password.test.js`, `validators.test.js` |
| RNF-04 Responsividade e tema | `public/assets/css/*`, `theme.js` | E (projeto mobile, sem overflow; tema persistido) |
| RNF-06 Sem comentários | `scripts/check-comments.js` | `npm run check:comments` (CI) |
| RNF-07 Testes | `tests/` | `npm test`, `npm run test:e2e` |
| RNF-08 Banco de teste | `src/db/safety.js`, `tests/helpers/context.js` | U `slug-safety.test.js` |
| RNF-09 Dados fictícios | `db/seeds`, `fictionalCpf/Cnpj` | U `documents.test.js` |
| RNF-11 Docker e CI | `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml` | CI: jobs `imagem`, `compose` (`tests/compose/smoke.js`), `testes` e `qualidade` |
