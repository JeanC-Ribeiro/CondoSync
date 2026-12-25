# Plano de commits

O repositório Git local foi criado em 25/12/2026 a partir do estado final do projeto, em 16 commits organizados por camadas. O histórico mostra a organização do código, não uma cronologia de desenvolvimento: todos os commits têm a data da execução, e não foram criadas versões intermediárias.

Critérios:

- cada arquivo publicável entra em exatamente um commit;
- nenhum arquivo importa módulos de um commit posterior (verificado por script sobre todos os imports relativos);
- os commits 1 a 10 não sobem o servidor sozinhos, porque o ponto de entrada chega no commit 11; garantir execução em cada passo exigiria versões intermediárias que nunca existiram;
- mensagens em Conventional Commits, em inglês, com a linha `Co-Authored-By` registrando a assistência do Claude.

| # | Mensagem | Finalidade | Depende de | Arquivos |
| --- | --- | --- | --- | --- |
| 1 | `chore: bootstrap project tooling and configuration` | Dependências, lint, formatação, verificação de comentários, exemplo de ambiente e licença | — | 9 |
| 2 | `feat(db): add versioned schema, checksum-verified migration runner and database guards` | Schema versionado, papéis do banco, migrador com checksum, verificação estrutural e trava de banco de teste | 1 | 19 |
| 3 | `feat(api): add HTTP security, sessions, CSRF and admin authentication` | Segurança HTTP, sessões, CSRF, autenticação administrativa e utilitários | 2 | 17 |
| 4 | `feat(api): add declarative multi-tenant CRUD engine, platform management and uploads` | Motor CRUD declarativo multicondomínio, plataforma, administradores, operações, uploads e identidade do eleitor | 3 | 28 |
| 5 | `feat(api): add dashboards, charts and server-side PDF reports` | Indicadores, gráficos e relatórios PDF | 4 | 5 |
| 6 | `feat(portal): add public condominium portal and resident area with secret single-vote polls` | Portal público e área de moradores/colaboradores com voto único e sigiloso | 4 | 10 |
| 7 | `feat(demo): add isolated per-visitor demo environment and fictional seed data` | Ambiente demonstrativo isolado e dados fictícios | 6 | 23 |
| 8 | `feat(ui): add visual identity, themes, landing page and API docs page` | Identidade visual, temas, página inicial e página da documentação da API | — | 14 |
| 9 | `feat(ui): add responsive admin single-page application` | Painel administrativo | 8 | 22 |
| 10 | `feat(ui): add public portal and resident area frontend` | Portal público no navegador | 8 | 6 |
| 11 | `feat(app): wire Express application, API routing, OpenAPI spec and startup schema check` | Montagem da aplicação, rotas da API, especificação OpenAPI e verificação de migrations na inicialização (primeiro commit executável) | 2–10 | 5 |
| 12 | `test: add unit and integration suites against an isolated test database` | Testes unitários e de integração em banco de teste isolado | 11 | 19 |
| 13 | `test(e2e): add Playwright end-to-end, responsiveness and accessibility suites with screenshots` | Testes end-to-end, responsividade, acessibilidade e capturas de tela | 11 | 29 |
| 14 | `build(docker): add production image, Compose stack and optional Caddy HTTPS proxy` | Imagem de produção, Docker Compose e proxy HTTPS opcional | 11 | 5 |
| 15 | `ci: add GitHub Actions workflow for quality, image build and tests` | Integração contínua | 12–14 | 1 |
| 16 | `docs: add bilingual README and technical documentation` | READMEs e documentação técnica | 13 | 18 |

Total: 230 arquivos.

## Arquivos de cada commit

### 1. `chore: bootstrap project tooling and configuration`

- `.env.example`
- `.gitignore`
- `.prettierignore`
- `.prettierrc.json`
- `eslint.config.js`
- `LICENSE`
- `package-lock.json`
- `package.json`
- `scripts/check-comments.js`

### 2. `feat(db): add versioned schema, checksum-verified migration runner and database guards`

- `db/migrations/001_fundacao.sql`
- `db/migrations/002_cadastros.sql`
- `db/migrations/003_operacao.sql`
- `db/migrations/004_conteudo.sql`
- `db/migrations/005_portal.sql`
- `db/migrations/006_ordenacao_natural.sql`
- `db/migrations/007_garantias_votacao.sql`
- `scripts/db-migrate.js`
- `scripts/db-setup.js`
- `scripts/db-test-prepare.js`
- `scripts/db-verify.js`
- `scripts/local-cluster.js`
- `src/config/database.js`
- `src/config/env.js`
- `src/config/ssl.js`
- `src/db/migrator.js`
- `src/db/safety.js`
- `src/db/schemaCheck.js`
- `src/utils/logger.js`

### 3. `feat(api): add HTTP security, sessions, CSRF and admin authentication`

- `src/middlewares/auth.js`
- `src/middlewares/errorHandler.js`
- `src/middlewares/rateLimits.js`
- `src/middlewares/security.js`
- `src/middlewares/tenant.js`
- `src/routes/authRoutes.js`
- `src/services/accessService.js`
- `src/services/auditService.js`
- `src/services/authService.js`
- `src/services/passwordService.js`
- `src/services/sessionService.js`
- `src/utils/dates.js`
- `src/utils/documents.js`
- `src/utils/errors.js`
- `src/utils/respond.js`
- `src/utils/slug.js`
- `src/validators/common.js`

### 4. `feat(api): add declarative multi-tenant CRUD engine, platform management and uploads`

- `scripts/admin-create.js`
- `scripts/admin-list.js`
- `scripts/admin-password.js`
- `scripts/lib/prompt.js`
- `src/controllers/crudController.js`
- `src/repositories/crudRepository.js`
- `src/resources/chamados.js`
- `src/resources/conteudo.js`
- `src/resources/empresas.js`
- `src/resources/equipes.js`
- `src/resources/estrutura.js`
- `src/resources/servicos.js`
- `src/resources/shared.js`
- `src/resources/usuarios.js`
- `src/resources/visitas.js`
- `src/routes/arquivoRoutes.js`
- `src/routes/mediaRoutes.js`
- `src/routes/platformRoutes.js`
- `src/services/adminService.js`
- `src/services/condominioService.js`
- `src/services/crudService.js`
- `src/services/demoQuotaService.js`
- `src/services/links.js`
- `src/services/linkService.js`
- `src/services/operacaoService.js`
- `src/services/portalIdentity.js`
- `src/services/storage.js`
- `src/services/uploadService.js`

### 5. `feat(api): add dashboards, charts and server-side PDF reports`

- `src/routes/insightRoutes.js`
- `src/services/chartService.js`
- `src/services/dashboardService.js`
- `src/services/pdf/pdfDocument.js`
- `src/services/reportService.js`

### 6. `feat(portal): add public condominium portal and resident area with secret single-vote polls`

- `src/middlewares/portalAuth.js`
- `src/routes/pageRoutes.js`
- `src/routes/portalRoutes.js`
- `src/routes/publicRoutes.js`
- `src/routes/sitemapRoutes.js`
- `src/services/portalAccountService.js`
- `src/services/portalAuthService.js`
- `src/services/portalSessionService.js`
- `src/services/portalVoteService.js`
- `src/services/publicService.js`

### 7. `feat(demo): add isolated per-visitor demo environment and fictional seed data`

- `db/seeds/builder.js`
- `db/seeds/index.js`
- `db/seeds/random.js`
- `db/seeds/templates.js`
- `public/assets/seed/aurora-capa.webp`
- `public/assets/seed/aurora-logo.webp`
- `public/assets/seed/btower-capa.webp`
- `public/assets/seed/btower-logo.webp`
- `public/assets/seed/evento-festa.webp`
- `public/assets/seed/noticia-assembleia.webp`
- `public/assets/seed/noticia-coworking.webp`
- `public/assets/seed/noticia-evento.webp`
- `public/assets/seed/noticia-jardim.webp`
- `public/assets/seed/noticia-manutencao.webp`
- `public/assets/seed/noticia-piscina.webp`
- `public/assets/seed/noticia-seguranca.webp`
- `public/assets/seed/urban-capa.webp`
- `public/assets/seed/urban-logo.webp`
- `scripts/db-seed.js`
- `scripts/demo-cleanup.js`
- `scripts/generate-seed-images.js`
- `src/routes/demoRoutes.js`
- `src/services/demoService.js`

### 8. `feat(ui): add visual identity, themes, landing page and API docs page`

- `public/404.html`
- `public/assets/css/admin.css`
- `public/assets/css/blog.css`
- `public/assets/css/site.css`
- `public/assets/css/tokens.css`
- `public/assets/img/apple-touch-icon.png`
- `public/assets/img/favicon.svg`
- `public/assets/img/logo-512.png`
- `public/assets/img/logo-mark.svg`
- `public/assets/img/og-condosync.png`
- `public/assets/js/docs.js`
- `public/assets/js/theme.js`
- `public/docs.html`
- `public/index.html`

### 9. `feat(ui): add responsive admin single-page application`

- `public/admin/index.html`
- `public/admin/js/api.js`
- `public/admin/js/app.js`
- `public/admin/js/charts.js`
- `public/admin/js/dom.js`
- `public/admin/js/format.js`
- `public/admin/js/forms.js`
- `public/admin/js/layout.js`
- `public/admin/js/login.js`
- `public/admin/js/pages/agenda.js`
- `public/admin/js/pages/auditoria.js`
- `public/admin/js/pages/dashboard.js`
- `public/admin/js/pages/perfil.js`
- `public/admin/js/pages/plataforma.js`
- `public/admin/js/pages/relatorios.js`
- `public/admin/js/pages/resource.js`
- `public/admin/js/resources.js`
- `public/admin/js/router.js`
- `public/admin/js/sections.js`
- `public/admin/js/state.js`
- `public/admin/js/ui.js`
- `public/admin/login.html`

### 10. `feat(ui): add public portal and resident area frontend`

- `public/blog/index.html`
- `public/blog/js/account.js`
- `public/blog/js/index.js`
- `public/blog/js/portal.js`
- `public/blog/js/session.js`
- `public/blog/portal.html`

### 11. `feat(app): wire Express application, API routing, OpenAPI spec and startup schema check`

- `src/app.js`
- `src/docs/openapi.js`
- `src/routes/systemRoutes.js`
- `src/routes/tenantRoutes.js`
- `src/server.js`

### 12. `test: add unit and integration suites against an isolated test database`

- `tests/helpers/context.js`
- `tests/integration/auth.test.js`
- `tests/integration/catalog.test.js`
- `tests/integration/crud.test.js`
- `tests/integration/demo.test.js`
- `tests/integration/operations.test.js`
- `tests/integration/portal.test.js`
- `tests/integration/security.test.js`
- `tests/integration/startup.test.js`
- `tests/integration/system.test.js`
- `tests/integration/tenancy.test.js`
- `tests/integration/uploads-public.test.js`
- `tests/setup-env.js`
- `tests/unit/config.test.js`
- `tests/unit/dates.test.js`
- `tests/unit/documents.test.js`
- `tests/unit/password.test.js`
- `tests/unit/slug-safety.test.js`
- `tests/unit/validators.test.js`

### 13. `test(e2e): add Playwright end-to-end, responsiveness and accessibility suites with screenshots`

- `docs/screenshots/agenda.png`
- `docs/screenshots/chamados.png`
- `docs/screenshots/dashboard-claro.png`
- `docs/screenshots/dashboard-escuro.png`
- `docs/screenshots/dashboard-menu-recolhido.png`
- `docs/screenshots/dashboard-mobile.png`
- `docs/screenshots/dashboard-tablet.png`
- `docs/screenshots/empresas.png`
- `docs/screenshots/landing.png`
- `docs/screenshots/login-mobile.png`
- `docs/screenshots/login.png`
- `docs/screenshots/menu-mobile.png`
- `docs/screenshots/moradores.png`
- `docs/screenshots/portal-enquete.png`
- `docs/screenshots/portal-mobile-escuro.png`
- `docs/screenshots/portal-mobile.png`
- `docs/screenshots/portal-tablet.png`
- `docs/screenshots/portal.png`
- `docs/screenshots/relatorios.png`
- `docs/screenshots/visitas-mobile-filtros.png`
- `docs/screenshots/visitas-tablet-escuro.png`
- `playwright.config.js`
- `tests/e2e/accessibility.spec.js`
- `tests/e2e/admin.spec.js`
- `tests/e2e/helpers.js`
- `tests/e2e/portal-area.spec.js`
- `tests/e2e/portal.spec.js`
- `tests/e2e/responsive.spec.js`
- `tests/e2e/screenshots.spec.js`

### 14. `build(docker): add production image, Compose stack and optional Caddy HTTPS proxy`

- `.dockerignore`
- `docker/Caddyfile`
- `docker/compose.env.example`
- `docker-compose.yml`
- `Dockerfile`

### 15. `ci: add GitHub Actions workflow for quality, image build and tests`

- `.github/workflows/ci.yml`

### 16. `docs: add bilingual README and technical documentation`

- `docs/acesso-administrativo.md`
- `docs/api.md`
- `docs/arquitetura.md`
- `docs/auditoria-tecnica.md`
- `docs/banco-de-dados.md`
- `docs/commits-propostos.md`
- `docs/consolidacao-final.md`
- `docs/decisoes-tecnicas.md`
- `docs/deploy.md`
- `docs/migration-007-principal.md`
- `docs/portal-moradores.md`
- `docs/rastreabilidade.md`
- `docs/relatorio-final.md`
- `docs/requisitos.md`
- `docs/seguranca.md`
- `docs/testes.md`
- `README.en.md`
- `README.md`

## Fora do versionamento

O `.gitignore` exclui `.env` e variantes (exceto `.env.example`), `.local/` (cluster PostgreSQL de desenvolvimento, backups e senhas locais), `node_modules/`, `storage/*`, logs, backups (`*.dump`, `*.backup`, `*.sql.gz`, `*.sql.bak`, `/*.sql`, `backups/`), `pgdata/`, certificados e chaves (`*.pem`, `*.key`), arquivos de senha (`*.pw`), temporários, relatórios de teste, `.playwright-mcp/`, `docker/compose.env`, o PDF acadêmico e as notas internas de desenvolvimento (`CLAUDE.md`, `PROGRESS.md`), que continuam apenas na cópia local.
