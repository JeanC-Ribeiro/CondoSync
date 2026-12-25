# CondoSync — Smart Condominium Management

[Versão em português](README.md)

A **multi-tenant** web platform for managing residential, business and mixed-use condominiums: residents, visits, units, companies and office suites, service tickets, services, scheduling, staff, teams, alerts, news, events and polls — with an admin panel, a public portal per condominium, charts, PDF reports and an isolated per-visitor demo environment.

![Admin dashboard](docs/screenshots/dashboard-claro.png)

## Project origin

CondoSync started as **[Jean Ribeiro](https://github.com/JeanC-Ribeiro)'s capstone project (TCC, the final undergraduate project)**, institutionally identified as Learning Situation (Situação de Aprendizagem) DESI 2023/02. The original work was **collective**: it was built by four teams of the class Jean Ribeiro belonged to. The class simulated a technology company split into four departments — each team owned a set of modules (Residents & Visits; Tickets & Services; Admin Panel & Reports; News, Events & Polls) — connected through a central API provided by the instructor, using PHP and MySQL.

This repository is an **independent, modernized reconstruction led by Jean Ribeiro with AI assistance (Claude, by Anthropic, through Claude Code)**. It reimplements the functional scope of all teams in a single application, with a different stack, its own database and no code or services from the original project — the instructor's central API is not used. Each team's original modules were designed by the respective classmates; this reconstruction does not claim individual authorship over that collective work.

## Highlights

- **Real multi-tenancy**: every business record carries `condominio_id` and foreign keys between entities are composite `(condominio_id, id)`, so the database itself prevents linking data across condominiums. Every request is checked server-side against the admin↔condominium link.
- **Three condominium profiles**: residential, business and mixed, with menus, KPIs and forms adapted to each (apartments × office suites, residents × company staff).
- **Security**: PostgreSQL-backed sessions with random tokens (only the hash is stored), synchronizer-token CSRF plus Origin checks, strict CSP without inline scripts, rate limiting, scrypt password hashing, `strictObject` validation against mass assignment, uploads validated by real content and re-encoded to WebP.
- **Real charts and reports**: Chart.js in the panel and portal; nine server-side PDF reports with PDFKit.
- **Public portal** per condominium (`/blog/:slug`) with news, events, polls with results, server-rendered SEO metadata and a sitemap.
- **Resident and company staff area**: access is granted by administrators from existing records (no public sign-up), with a temporary password that must be changed, separate sessions and **single, final votes** enforced by the database (unique index per voter, triggers that block changing or deleting a vote, locked transaction), with each individual choice kept secret in every screen, API and report.
- **Demo environment**: each visitor gets a private, temporary copy of the fictional data, with quotas, restore and automatic expiry — no access to real data or to other visitors. Showcase portals offer **Try as a resident/staff member** to vote and see the participation history with a fictional person.
- **Documented REST API**: OpenAPI 3.1 with Swagger UI at `/api/docs`.
- **UI** in Brazilian Portuguese, light/dark/system theme, responsive from 360 px up, no frontend framework.

## Stack

| Layer | Technologies |
| --- | --- |
| Server | Node.js 20 (ESM), Express 5, zod 4, helmet, express-rate-limit, multer, sharp, PDFKit |
| Database | PostgreSQL 15+ (`pg`), versioned SQL migrations with checksums |
| Frontend | Framework-free HTML, CSS and JavaScript (ES modules), Bootstrap 5.3, Bootstrap Icons, Chart.js 4 — all served locally |
| Quality | `node:test` + supertest, Playwright, ESLint 9, Prettier, GitHub Actions |

## Screenshots

| Dashboard (dark theme) | Companies (business condominium) |
| --- | --- |
| ![Dark dashboard](docs/screenshots/dashboard-escuro.png) | ![Companies](docs/screenshots/empresas.png) |
| **Public portal** | **Poll in the portal** |
| ![Portal](docs/screenshots/portal.png) | ![Poll](docs/screenshots/portal-enquete.png) |
| **Tablet (768 px)** | **Smartphone (390 px)** |
| ![Dashboard on tablet](docs/screenshots/dashboard-tablet.png) | ![Dashboard on smartphone](docs/screenshots/dashboard-mobile.png) |

## Architecture

A modular Node.js monolith: each request goes through security middleware (helmet, CSP, rate limiting), session, CSRF and, on `/api/v1/condominios/:id/...` routes, an admin↔condominium link check before reaching the services.

```
browser ──► Express ──► middleware (security, session, CSRF, tenant)
               │              │
               │              ▼
               │        controllers ──► services ──► repositories ──► PostgreSQL
               │                                                   (DML-only role)
               └──► static files: admin panel (/admin), portal (/blog/:slug), /vendor
```

CRUD resources are declarative (`src/resources`): table, zod-validated fields, filters, allowed sort columns and references. A generic repository builds parameterized SQL from those definitions.

## Data model

- 7 versioned SQL migrations with checksums (`db/migrations`), applied by the `condosync_migrator` role; the application connects as `condosync_app`, which cannot run DDL, change the audit trail or alter the migration history.
- Every business table has `condominio_id` and `unique (condominio_id, id)`; foreign keys between entities are composite, so the database refuses to link records from different condominiums.
- Soft delete (`ativo`) with reactivation; administrative operations are audited.
- Votes: partial unique index per voter (normalized tax ID or person record), a composite poll↔option foreign key and triggers that make portal votes final.
- In production the server refuses to start when a migration is pending, modified or unknown; in development it only logs a diagnostic. Migrations are never applied automatically.

## Running

### Requirements

- Node.js ≥ 20.12 and npm.
- A PostgreSQL 15+ server where you can create roles and databases (or Docker).

### Docker Compose

```bash
cp docker/compose.env.example docker/compose.env
# edit docker/compose.env with strong passwords and a random SESSION_SECRET
docker compose --env-file docker/compose.env up --build
```

### Local install

```bash
npm install
PG_ADMIN_URL=postgres://SUPERUSER:PASSWORD@localhost:5432/postgres npm run db:setup -- --write-env
npm run db:migrate
npm run db:seed
npm run admin:create -- --email you@example.com --nome "Your Name" --papel plataforma
npm run dev
```

`db:setup` creates the `condosync_migrator` (DDL) and `condosync_app` (DML only) roles, the `condosync` and `condosync_teste` databases, and writes a `.env` with generated passwords. `admin:create` asks for the password without echo (or uses `ADMIN_PASSWORD` / `--gerar-senha` for automation). To reset an existing account: `npm run admin:password -- --email you@example.com`; to list accounts: `npm run admin:list`. There is no public admin sign-up. See [docs/acesso-administrativo.md](docs/acesso-administrativo.md) and [docs/deploy.md](docs/deploy.md) (Portuguese).

Then open http://localhost:3001 (landing), `/admin` (panel, with a demo button), `/blog` (public portals) and `/api/docs` (API docs).

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` / `npm start` | Dev server with reload / production server |
| `npm run db:migrate` · `db:status` · `db:verify` | Migrations, status and structural database checks |
| `npm run db:seed` | Fictional data for the three sample condominiums |
| `npm test` | Prepares the test database and runs unit + integration tests |
| `npm run test:e2e` | Playwright end-to-end tests (desktop and mobile) |
| `npm run lint` · `format:check` · `check:comments` | Code quality |

## Sample data

Seeds create three **fictional** condominiums — *Residencial Aurora* (residential), *Business Tower* (business) and *Urban Life* (mixed) — with invented people, companies, tickets, visits, news and polls. Brazilian tax IDs are generated with valid check digits but are fictional; emails use `example.com`.

## Demo environment

To explore the system without credentials:

1. Open `/admin` and click **Explorar o ambiente demonstrativo**. You get a private copy of the three fictional condominiums, valid for 2 hours, where you can create, edit, deactivate, generate reports and use **Restaurar dados** to reset everything.
2. Open a condominium portal (`/blog/residencial-aurora`, `/blog/business-tower` or `/blog/urban-life`) and click **Experimentar como morador** or **colaborador** to vote in a poll as a fictional person.

Each visitor only sees their own copy; demo sessions have no platform privileges, have creation and upload quotas and are removed automatically when they expire.

## Tests

| Suite | Scope | Last run |
| --- | --- | --- |
| Unit (`node:test`) | validation, dates, tax IDs, passwords, configuration | 31 passed |
| Integration (supertest + test PostgreSQL) | authentication, multi-tenancy, CRUD for every resource, voting, security, startup checks | 106 passed |
| End-to-end (Playwright) | admin panel, portal, resident area, responsiveness and accessibility | see [docs/testes.md](docs/testes.md) |

Tests that change data only run against databases whose name matches `condosync_teste` (`src/db/safety.js`).

## Deployment

The repository ships a Dockerfile (non-root user, health check), a Docker Compose stack with PostgreSQL, a database setup step and an optional `proxy` profile with Caddy (automatic HTTPS, gzip/zstd compression, HSTS), plus the CI workflow. Neither the API process nor PostgreSQL is exposed directly: the database is only reachable on the internal network and the app is published on `127.0.0.1` behind the proxy. Step-by-step guide, backups and restore in [docs/deploy.md](docs/deploy.md) (Portuguese).

## Known limitations

- There is no e-mail password recovery or multi-factor authentication; in the portal, administrators issue a new temporary password.
- Portal votes are secret in everything the application shows, but not anonymous in the database: the vote row stores both the person and the option, which is required to prevent duplicates.
- The application does not compress responses; in production, compression and TLS are handled by the reverse proxy.
- People registered without a CPF (Brazilian tax ID) are identified by their record: if the same person is registered again without a CPF, the system cannot tell it is the same person. With a CPF, re-registrations and document corrections are recognized.
- Login rate limiting is kept in memory, per server instance.
- File storage uses local disk or PostgreSQL itself; there is no cloud storage integration.

## Documentation

Detailed documentation (in Portuguese) lives in [`docs/`](docs): requirements, traceability, architecture, database, API, resident portal and voting (`portal-moradores.md`), security, testing, deployment, technical decisions, the technical audit (`auditoria-tecnica.md`) and the final report.

## Authorship

- **Reconstruction (this repository)**: [Jean Ribeiro](https://github.com/JeanC-Ribeiro), assisted by Claude (Anthropic) through Claude Code on code, tests and documentation. Commits record this collaboration with a `Co-Authored-By` trailer.
- **Original academic project**: collective work by the four teams of the DESI 2023/02 class, under faculty guidance. Credit for the original modules belongs to their respective members; this reconstruction does not claim exclusive authorship over them.
- **Visual identity**: the current logo was created during the reconstruction and does not reuse material from the original project.

## License

MIT — see [LICENSE](LICENSE).
