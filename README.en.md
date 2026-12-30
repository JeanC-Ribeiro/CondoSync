# CondoSync — Smart Condominium Management

[Versão em português](README.md)

[![CI](https://github.com/JeanC-Ribeiro/CondoSync/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JeanC-Ribeiro/CondoSync/actions/workflows/ci.yml)

**Try it online:**

- **Application**: https://condosync.jeancr.dev/
- **Demo**: https://condosync.jeancr.dev/admin
- **Public portals**: https://condosync.jeancr.dev/blog
- **API documentation**: https://condosync.jeancr.dev/api/docs

The demo requires no sign-up: at `/admin`, just click **Explorar o ambiente demonstrativo** (explore the demo environment). Each visitor gets an isolated, temporary copy with fictional data.

CondoSync is a **multi-tenant** web platform for managing residential, business and mixed-use condominiums. It covers residents, visits, units, companies and office suites, service tickets, services, scheduling, staff, teams, alerts, news, events and polls. It includes an admin panel, a public portal for each condominium, charts, PDF reports and an isolated demo environment for each visitor.

It is one of the projects in my Full Stack development portfolio. I worked on it end to end: database modeling, REST API, security, user interface, automated tests, continuous integration, VPS hosting, backups and monitoring.

![Admin dashboard in the dark theme](docs/screenshots/dashboard-escuro.png)

## Project origin

CondoSync began in 2023 as my capstone project (TCC) in the Systems Analysis and Development program, identified by the institution as Learning Situation (Situação de Aprendizagem) DESI 2023/02. It was a **collective** effort: four teams from my class simulated a technology company split into departments, each team owning a set of modules:

- Residents & Visits;
- Tickets & Services;
- Admin Panel & Reports;
- News, Events & Polls.

The modules were connected through a central API provided by the instructor, using PHP and MySQL.

After graduating, I decided to rebuild the project. I wanted to bring the scope of all four teams into a single application under my responsibility, and to apply what the academic schedule did not allow: real isolation between condominiums, security starting at the database, automated tests and a reproducible delivery process.

This repository is that **independent, modernized reconstruction**. It uses a different stack and its own database, with no code or services from the original project; the instructor's central API is not used. The original modules were designed by the members of each team, and I do not claim individual authorship over that collective work.

## Highlights

- **Real multi-tenancy**:
  - every business record carries `condominio_id`, and foreign keys between entities are composite `(condominio_id, id)`, so the database itself prevents linking data across condominiums;
  - the server checks the admin↔condominium link on every request.
- **Three condominium profiles**: residential, business and mixed. Menus, KPIs and forms adapt to the profile (apartments or office suites, residents or company staff).
- **Security**:
  - PostgreSQL-backed sessions with random tokens, of which only the hash is stored;
  - logout confirmed by the server: on failure, the interface warns that the session may still be active instead of assuming it ended;
  - `no-store` by default on API responses, and private pages revalidated when the browser restores them;
  - synchronizer-token CSRF with Origin checks;
  - strict CSP without inline scripts, and rate limiting;
  - scrypt password hashing;
  - `strictObject` validation against mass assignment;
  - uploads validated by their real content and re-encoded to WebP.
- **Real charts and reports**: Chart.js in the panel and the portal, and nine server-side PDF reports built with PDFKit, such as visits per unit, weekly schedule, administrative activity and poll results.
- **Public portal** per condominium (`/blog/:slug`): news, event calendar, polls with results, server-rendered SEO metadata and a sitemap.
- **Resident and company staff area**:
  - there is no public sign-up: administrators grant access from existing records, with a temporary password that must be changed on first login, and sessions are kept separate from the admin ones;
  - each vote is **single and final**, enforced by the database through a unique index per voter, triggers that block changing or deleting a vote, and a locked transaction;
  - each individual choice is kept secret in every screen, API and report. Details in [docs/portal-moradores.md](docs/portal-moradores.md) (Portuguese).
- **Demo environment**:
  - each visitor gets a private, temporary copy of the fictional data, with quotas, restore and automatic expiry, and no access to real data or to other visitors;
  - on each showcase portal, **Try as a resident/staff member** opens the exclusive area with a fictional person, to vote and see the participation history.
- **Documented REST API**: OpenAPI 3.1, with Swagger UI at `/api/docs`.
- **UI** in Brazilian Portuguese, with light, dark or system theme, responsive from 360 px to wide screens and no frontend framework.

## Skills demonstrated

| Area | In the project |
| --- | --- |
| Full-stack development | Node.js and Express API, admin panel and portals in framework-free JavaScript |
| Multi-tenant architecture | A single application serves residential, business and mixed-use condominiums with separate data |
| Relational database | PostgreSQL with versioned migrations, composite keys, triggers and least-privilege roles |
| REST API | Contracts validated with zod and OpenAPI 3.1 documentation |
| Authentication and authorization | Server-side sessions, access profiles and a condominium link check on every request |
| Security and data isolation | CSRF, CSP, rate limiting, audit trail and separate database credentials per service |
| Responsive interfaces | Layout checked at 10 resolutions, with light and dark themes and accessibility checks |
| Automated testing | Unit, integration and end-to-end tests run in CI |
| Infrastructure and deployment | Docker Compose on a Linux VPS, with a reverse proxy and HTTPS |
| Backup and recovery | Daily routine with retention and a tested restore |
| Availability monitoring | Periodic external checks with e-mail alerts |

## Stack

| Layer | Technologies |
| --- | --- |
| Server | Node.js 24 LTS (ESM), Express 5, zod 4, helmet, express-rate-limit, multer, sharp, PDFKit |
| Database | PostgreSQL 15+ (`pg`), versioned SQL migrations with checksums |
| Frontend | Framework-free HTML, CSS and JavaScript (ES modules), Bootstrap 5.3, Bootstrap Icons, Chart.js 4 — all served locally |
| Quality | `node:test` + supertest, Playwright, ESLint 9, Prettier, GitHub Actions |
| Infrastructure | Docker, Docker Compose, Caddy, Ubuntu 24.04 LTS, Better Stack |

## Screenshots

| Landing page | Login |
| --- | --- |
| ![Landing page](docs/screenshots/landing.png) | ![Login screen](docs/screenshots/login.png) |
| **Dashboard (light theme)** | **Companies (business condominium)** |
| ![Dashboard in the light theme](docs/screenshots/dashboard-claro.png) | ![Companies](docs/screenshots/empresas.png) |
| **Service tickets** | **Service schedule** |
| ![Service tickets](docs/screenshots/chamados.png) | ![Service schedule](docs/screenshots/agenda.png) |
| **Public portal** | **Poll in the portal** |
| ![Public portal](docs/screenshots/portal.png) | ![Poll in the portal](docs/screenshots/portal-enquete.png) |

| Tablet (768 px) | Smartphone (390 px) | Portal on a smartphone |
| --- | --- | --- |
| ![Visits on a tablet, dark theme](docs/screenshots/visitas-tablet-escuro.png) | ![Dashboard on a smartphone, dark theme](docs/screenshots/dashboard-mobile.png) | ![Portal on a smartphone, dark theme](docs/screenshots/portal-mobile-escuro.png) |

More screenshots are available in [`docs/screenshots`](docs/screenshots), generated by `npm run screenshots`.

## Architecture

I chose a modular Node.js monolith. Each request goes through security middleware (helmet, CSP, rate limiting), session and CSRF. On `/api/v1/condominios/:id/...` routes, it also goes through the admin↔condominium link check before reaching the services.

```
browser ──► Express ──► middleware (security, session, CSRF, tenant)
               │              │
               │              ▼
               │        controllers ──► services ──► repositories ──► PostgreSQL
               │                                                   (DML-only role)
               └──► static files: admin panel (/admin), portal (/blog/:slug), /vendor
```

CRUD resources are declarative (`src/resources`): each definition holds the table, zod-validated fields, filters, allowed sort columns and references. A generic repository builds parameterized SQL from those definitions, which avoids repeating the same logic in every module. Details in [docs/arquitetura.md](docs/arquitetura.md) (Portuguese).

## Data model

- **Migrations**: 7 versioned SQL migrations with checksums (`db/migrations`), applied by the `condosync_migrator` role. The application connects as `condosync_app`, which cannot run DDL, change the audit trail or alter the migration history.
- **Isolation**: every business table has `condominio_id` and `unique (condominio_id, id)`. Foreign keys between entities are composite, and the database refuses to link records from different condominiums.
- **Soft delete**: uses the `ativo` column, with reactivation, and administrative operations are recorded in the audit trail.
- **Votes**: a partial unique index per voter (normalized tax ID or person record), a composite poll↔option foreign key and triggers that make portal votes final.
- **Startup**: in production the server refuses to start when a migration is pending, modified or unknown; in development it only logs a diagnostic. Migrations are never applied automatically.

Details in [docs/banco-de-dados.md](docs/banco-de-dados.md) (Portuguese).

## Running

### Requirements

- Node.js 24 LTS and npm.
- A PostgreSQL 15+ server where you can create roles and databases (or Docker).

### Docker Compose

```bash
cp docker/compose.env.example docker/compose.env
# edit docker/compose.env: one `openssl rand -hex 32` value for each password and for SESSION_SECRET
docker compose --env-file docker/compose.env up --build
```

The `setup` service creates the roles and databases, applies the migrations and loads the fictional data. The application then starts at http://localhost:3001.

### Local install

```bash
npm install
PG_ADMIN_URL=postgres://SUPERUSER:PASSWORD@localhost:5432/postgres npm run db:setup -- --write-env
npm run db:migrate
npm run db:seed
npm run admin:create -- --email you@example.com --nome "Your Name" --papel plataforma
npm run dev
```

What each command does:

- `db:setup` creates the `condosync_migrator` (DDL) and `condosync_app` (DML only) roles and the `condosync` and `condosync_teste` databases, and writes a `.env` with generated passwords.
- `admin:create` asks for the password without echo. For automation, use `ADMIN_PASSWORD` or `--gerar-senha`.
- `npm run admin:password -- --email you@example.com` resets an existing account's password, and `npm run admin:list` lists the accounts.

There is no public admin sign-up. See [docs/acesso-administrativo.md](docs/acesso-administrativo.md) and [docs/deploy.md](docs/deploy.md) (Portuguese).

Addresses:

- http://localhost:3001 — product landing page
- http://localhost:3001/admin — admin panel (with a demo button)
- http://localhost:3001/blog — public portals
- http://localhost:3001/api/docs — interactive API documentation

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` / `npm start` | Dev server with reload / production server |
| `npm run db:migrate` · `db:status` · `db:verify` | Migrations, status and structural database checks |
| `npm run db:seed` (`-- --refresh`) | Fictional data for the three sample condominiums |
| `npm test` | Prepares the test database and runs unit + integration tests |
| `npm run test:e2e` | Playwright end-to-end tests (desktop and mobile) |
| `npm run screenshots` | Regenerates the screenshots in `docs/screenshots` |
| `npm run lint` · `format:check` · `check:comments` | Code quality |
| `npm run demo:cleanup` | Removes expired demo sessions |

## Sample data

Seeds create three **fictional** condominiums: *Residencial Aurora* (residential), *Business Tower* (business) and *Urban Life* (mixed). People, companies, tickets, visits, news and polls are invented. Brazilian tax IDs (CPF/CNPJ) have valid check digits but are fictional, and emails use `example.com`. News and events are illustrated with 29 openly licensed photographs, credited in [docs/creditos-imagens.md](docs/creditos-imagens.md) (Portuguese).

## Demo environment

To explore the system without credentials:

1. Open [`/admin`](https://condosync.jeancr.dev/admin) and click **Explorar o ambiente demonstrativo**. You get a private copy of the three fictional condominiums, valid for 2 hours. In it, you can create, edit, deactivate, generate reports and use **Restaurar dados** to reset everything.
2. Open a condominium portal ([Residencial Aurora](https://condosync.jeancr.dev/blog/residencial-aurora), [Business Tower](https://condosync.jeancr.dev/blog/business-tower) or [Urban Life](https://condosync.jeancr.dev/blog/urban-life)) and click **Experimentar como morador** or **colaborador** to vote in a poll as a fictional person.

Each visitor only sees their own copy. Demo sessions have no platform privileges, have creation and upload quotas and are removed automatically when they expire.

## Tests

I treated tests as part of the product: they cover everything from isolation between condominiums to UI accessibility.

| Suite | Scope | CI result |
| --- | --- | --- |
| Unit (`node:test`) | validation, dates, tax IDs, passwords, configuration | 35 passed |
| Integration (supertest + test PostgreSQL) | authentication, multi-tenancy, CRUD for every resource, voting, security, logout, cache policy, startup checks | 136 passed |
| End-to-end (Playwright) | admin panel, portal, resident area, session logout, restored pages, responsiveness and accessibility | 196 passed and 2 intentionally skipped |

That is 367 tests passed in CI [run 52648203637](https://github.com/JeanC-Ribeiro/CondoSync/actions/runs/52648203637), on commit `8c06cc4`, with no failures or retries. All four jobs passed, with the 47 structural database checks, no vulnerabilities in `npm audit`, and backup and restore verified. Earlier results: [run 52642245946](https://github.com/JeanC-Ribeiro/CondoSync/actions/runs/52642245946), with the same 367 tests on commit `53e7bb0`, and [run 52440049879](https://github.com/JeanC-Ribeiro/CondoSync/actions/runs/52440049879), with 209 tests on commit `e73c82b`.

**Status as of 2026-12-30:** commit `8c06cc4` is deployed to the VPS, including the logout, session and cache fixes. Later commits that only change documentation do not require a new deployment.

Tests that change data only run against databases whose name matches `condosync_teste`; the check lives in `src/db/safety.js`. Details in [docs/testes.md](docs/testes.md) (Portuguese).

## Infrastructure and hosting

CondoSync is live at https://condosync.jeancr.dev/, with the following setup:

| Aspect | Implementation |
| --- | --- |
| Server | Hostinger VPS running Ubuntu 24.04 LTS |
| Runtime | Node.js application and PostgreSQL in containers, with Docker Compose |
| Entry point and HTTPS | Caddy as the reverse proxy, installed on the VPS as a systemd service, with automatic certificate issuance and renewal |
| Administrative access | SSH with key-based authentication |
| Network | Server firewall; neither the application nor the database is directly exposed to the internet |
| Continuous integration | GitHub Actions: code quality, Docker image, tests and the full Compose stack |
| Backup | Automated daily routine, with daily and weekly retention and runs monitored by a Better Stack heartbeat |
| Off-site copy | Encrypted and, for now, made manually |
| Recovery | Database restore tested, with 47 of 47 structural checks passed |
| Availability | External monitoring by Better Stack every three minutes, with e-mail alert delivery tested |

CI validates every change pushed to `main`; deployment to the VPS is a separate step. Details in [docs/deploy.md](docs/deploy.md) (Portuguese).

## Deployment

The repository includes:

- a Dockerfile, with a non-root user and a health check;
- a Docker Compose stack with PostgreSQL and a database setup step;
- an optional `proxy` profile with Caddy in a container, providing automatic HTTPS, gzip/zstd compression and HSTS (the current hosting uses Caddy installed on the server);
- the CI workflow.

Neither the API process nor PostgreSQL is exposed directly: the database is only reachable on the internal network, and the app is published only on `127.0.0.1`, behind the proxy. The step-by-step guide, backups and restore are in [docs/deploy.md](docs/deploy.md) (Portuguese).

## Documentation

Detailed documentation is written in Portuguese.

| Document | Contents |
| --- | --- |
| [Requirements](docs/requisitos.md) | Requirements of the original project and of the reconstruction |
| [Traceability](docs/rastreabilidade.md) | Requirement → implementation → test |
| [Architecture](docs/arquitetura.md) | Layers, request flow and frontend |
| [Database](docs/banco-de-dados.md) | Model, per-condominium isolation and soft delete |
| [API](docs/api.md) | Conventions, authentication and endpoints |
| [Resident portal](docs/portal-moradores.md) | Portal access, secure voting, secrecy and demo |
| [Security](docs/seguranca.md) | Implemented controls and limitations |
| [Testing](docs/testes.md) | Strategy, suites and how to run them |
| [Deployment](docs/deploy.md) | Current production environment, environment variables and deployment guide |
| [Image credits](docs/creditos-imagens.md) | Authors, sources, licenses and modifications of the photographs |
| [Technical decisions](docs/decisoes-tecnicas.md) | Choices and alternatives considered |
| [Technical audit](docs/auditoria-tecnica.md) | Functional, security, voting, database and UI review, and publication readiness |
| [Final consolidation](docs/consolidacao-final.md) | Last round of fixes, tests and publication readiness |
| [Migration 007 on the main database](docs/migration-007-principal.md) | Controlled rollout procedure, backup and evidence |
| [Final report](docs/relatorio-final.md) | Completion status and pending items |

## Known limitations

- There is no e-mail password recovery or multi-factor authentication. In the portal, administrators issue a new temporary password.
- Portal votes are secret in everything the application shows, but not anonymous in the database: the vote row stores both the person and the option, which is required to prevent duplicates.
- The application does not compress responses. In production, compression and TLS are handled by the reverse proxy.
- People registered without a CPF (Brazilian tax ID) are identified by their record. If the same person is registered again without a CPF, the system cannot tell it is the same person. With a CPF, re-registrations and document corrections are recognized.
- After logging out in one tab, another tab that is already open keeps showing the data it had loaded until the next action or reload; there is no synchronization between tabs.
- The protection of pages restored by the browser was tested only in Chrome and Chromium, the latter also on Linux in CI. Firefox and Safari have yet to be checked.
- Login rate limiting is kept in memory, per server instance.
- File storage uses local disk or PostgreSQL itself; there is no cloud storage integration.

## Authorship

- **Reconstruction (this repository)**: developed by me, [Jean Ribeiro](https://github.com/JeanC-Ribeiro). I used Claude (Anthropic), through Claude Code, as an assistant on code, tests and documentation; part of the commit history records this collaboration with a `Co-Authored-By` trailer.
- **Original academic project**: collective work by the four teams of my class in Learning Situation DESI 2023/02, under faculty guidance. Credit for the original modules belongs to their respective members, and this reconstruction does not claim exclusive authorship over them.
- **Visual identity**: the current logo was created during the reconstruction and does not reuse material from the original project.

## License

Distributed under the MIT License — see [LICENSE](LICENSE).

The sample data photographs (`public/assets/seed/foto-*.webp`) come from Wikimedia Commons and keep their own licenses (CC BY, CC BY-SA, CC0 or public domain). They were cropped, resized and converted to WebP. Authors, sources and licenses are listed in [docs/creditos-imagens.md](docs/creditos-imagens.md) (Portuguese).
