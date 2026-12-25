# CondoSync — Smart Condominium Management

[English version](README.en.md)

Plataforma web **multicondomínios** para administração de condomínios residenciais, empresariais e mistos: moradores, visitas, unidades, empresas e salas comerciais, chamados, serviços, agendamentos, funcionários, equipes, alertas, notícias, eventos e enquetes — com painel administrativo, portal público por condomínio, gráficos, relatórios em PDF e um ambiente demonstrativo isolado por visitante.

![Dashboard do painel administrativo](docs/screenshots/dashboard-claro.png)

## Origem do projeto

O CondoSync nasceu como o **projeto de conclusão acadêmica (TCC) de [Jean Ribeiro](https://github.com/JeanC-Ribeiro)**, identificado institucionalmente como Situação de Aprendizagem DESI 2023/02. O trabalho original foi **coletivo**: desenvolvido por quatro equipes da turma da qual Jean Ribeiro fazia parte. Na proposta, a turma simulava uma empresa de tecnologia dividida em quatro setores — cada equipe responsável por um conjunto de módulos (Moradores e Visitas; Chamados e Serviços; Painel Administrativo e Relatórios; Notícias, Eventos e Enquetes) — integrados por uma API central fornecida pelo professor, com PHP e MySQL.

Este repositório é uma **reconstrução independente e modernizada, conduzida por Jean Ribeiro com assistência de IA (Claude, da Anthropic, por meio do Claude Code)**. Ela reimplementa o escopo funcional de todas as equipes numa única aplicação, com outra stack, banco próprio e nenhum código ou serviço do projeto original — a API central do professor não é utilizada. Os módulos originais de cada equipe foram concebidos pelos respectivos integrantes da turma; a reconstrução não reivindica autoria individual sobre esse trabalho coletivo.

## Destaques

- **Multicondomínios de verdade**: cada registro de negócio carrega `condominio_id` e as chaves estrangeiras entre entidades são compostas `(condominio_id, id)`, então o próprio banco impede relacionar dados de condomínios diferentes. Todo acesso passa por verificação de vínculo administrador↔condomínio no servidor.
- **Três perfis de condomínio**: residencial, empresarial e misto, com menus, indicadores e formulários adaptados (residências × salas comerciais, moradores × colaboradores de empresas).
- **Segurança**: sessões no PostgreSQL com token aleatório (só o hash é armazenado), CSRF por token sincronizado + verificação de Origin, CSP estrita sem scripts inline, rate limiting, senhas com scrypt, validação `strictObject` contra mass assignment, uploads com verificação real do conteúdo e reprocessamento para WebP.
- **Gráficos e relatórios reais**: Chart.js no painel e no portal; nove relatórios PDF gerados no servidor com PDFKit (visitas por unidade, agenda semanal, atividades administrativas, resultado de enquete, entre outros).
- **Portal público** por condomínio (`/blog/:slug`) com notícias, agenda de eventos, enquetes com resultados, SEO renderizado no servidor e sitemap.
- **Área exclusiva de moradores e colaboradores**: acesso liberado pela administração a partir do cadastro existente (sem cadastro público), senha temporária com troca obrigatória, sessões próprias e **voto único e definitivo** garantido no banco (índice único por eleitor, gatilhos que impedem alterar ou apagar o voto, transação com bloqueio), com a escolha individual mantida em sigilo em todas as telas, APIs e relatórios. Detalhes em [docs/portal-moradores.md](docs/portal-moradores.md).
- **Ambiente demonstrativo**: cada visitante recebe uma cópia própria e temporária dos dados fictícios, com cotas, restauração e expiração automática — sem acesso a dados reais nem a outros visitantes. No portal de cada condomínio de vitrine, **Experimentar como morador/colaborador** abre a área exclusiva com uma pessoa fictícia para votar e ver o histórico.
- **API REST documentada** em OpenAPI 3.1 com Swagger UI em `/api/docs`.
- **Interface** em português, tema claro/escuro/sistema, responsiva de 360 px a telas largas, sem frameworks de frontend.

## Stack

| Camada | Tecnologias |
| --- | --- |
| Servidor | Node.js 20 (ESM), Express 5, zod 4, helmet, express-rate-limit, multer, sharp, PDFKit |
| Banco | PostgreSQL 15+ (`pg`), migrations SQL versionadas com checksum |
| Frontend | HTML, CSS e JavaScript (módulos ES) sem framework, Bootstrap 5.3, Bootstrap Icons, Chart.js 4 — servidos localmente |
| Qualidade | `node:test` + supertest, Playwright, ESLint 9, Prettier, GitHub Actions |

## Capturas de tela

| Painel (tema escuro) | Empresas (condomínio empresarial) |
| --- | --- |
| ![Dashboard escuro](docs/screenshots/dashboard-escuro.png) | ![Empresas](docs/screenshots/empresas.png) |
| **Portal público** | **Enquete no portal** |
| ![Portal](docs/screenshots/portal.png) | ![Enquete](docs/screenshots/portal-enquete.png) |
| **Tablet (768 px)** | **Smartphone (390 px)** |
| ![Dashboard no tablet](docs/screenshots/dashboard-tablet.png) | ![Dashboard no smartphone](docs/screenshots/dashboard-mobile.png) |

Outras capturas em [`docs/screenshots`](docs/screenshots) (geradas por `npm run screenshots`).

## Arquitetura

Monólito modular em Node.js: cada requisição passa por segurança (helmet, CSP, rate limiting), sessão, CSRF e, nas rotas `/api/v1/condominios/:id/...`, pela verificação de vínculo administrador↔condomínio antes de chegar aos serviços.

```
navegador ──► Express ──► middlewares (segurança, sessão, CSRF, tenant)
                │              │
                │              ▼
                │        controllers ──► services ──► repositórios ──► PostgreSQL
                │                                                   (papel só DML)
                └──► arquivos estáticos: painel (/admin), portal (/blog/:slug), /vendor
```

Os recursos CRUD são declarativos (`src/resources`): tabela, campos validados por zod, filtros, ordenações permitidas e referências. Um repositório genérico gera SQL parametrizado a partir dessas definições. Detalhes em [docs/arquitetura.md](docs/arquitetura.md).

## Modelo de dados

- 7 migrations SQL versionadas com checksum (`db/migrations`), aplicadas pelo papel `condosync_migrator`; a aplicação usa `condosync_app`, sem permissão de DDL, sem alterar a auditoria e sem alterar o histórico de migrations.
- Toda tabela de negócio tem `condominio_id` e `unique (condominio_id, id)`; as chaves estrangeiras entre entidades são compostas, então o banco recusa relacionar registros de condomínios diferentes.
- Exclusão lógica (`ativo`) com reativação; auditoria das operações administrativas.
- Votos: índice único parcial por eleitor (documento normalizado ou cadastro), chave estrangeira composta enquete↔opção e gatilhos que tornam o voto do portal definitivo.
- Em produção, o servidor recusa iniciar se houver migration pendente, alterada ou desconhecida; em desenvolvimento, apenas registra o diagnóstico. As migrations nunca são aplicadas automaticamente.

Detalhes em [docs/banco-de-dados.md](docs/banco-de-dados.md).

## Como executar

### Requisitos

- Node.js ≥ 20.12 e npm.
- Um servidor PostgreSQL 15+ no qual você possa criar papéis e bancos (ou Docker).

### Com Docker Compose

```bash
cp docker/compose.env.example docker/compose.env
# edite docker/compose.env com senhas fortes e um SESSION_SECRET aleatório
docker compose --env-file docker/compose.env up --build
```

O serviço `setup` cria os papéis e bancos, aplica as migrations e carrega os dados fictícios; depois a aplicação sobe em http://localhost:3001.

### Instalação local

```bash
npm install
PG_ADMIN_URL=postgres://SUPERUSUARIO:SENHA@localhost:5432/postgres npm run db:setup -- --write-env
npm run db:migrate
npm run db:seed
npm run admin:create -- --email voce@example.com --nome "Seu Nome" --papel plataforma
npm run dev
```

`db:setup` cria os papéis `condosync_migrator` (DDL) e `condosync_app` (somente DML), os bancos `condosync` e `condosync_teste`, e grava um `.env` com senhas geradas. O `admin:create` pede a senha sem eco no terminal (ou usa `ADMIN_PASSWORD` / `--gerar-senha` em automação). Para redefinir a senha de uma conta existente: `npm run admin:password -- --email voce@example.com`; para listar contas: `npm run admin:list`. Não existe cadastro público de administradores. Detalhes em [docs/acesso-administrativo.md](docs/acesso-administrativo.md) e [docs/deploy.md](docs/deploy.md).

Endereços:

- http://localhost:3001 — apresentação do produto
- http://localhost:3001/admin — painel administrativo (há um botão para a demonstração)
- http://localhost:3001/blog — portais públicos
- http://localhost:3001/api/docs — documentação interativa da API

### Comandos

| Comando | Descrição |
| --- | --- |
| `npm run dev` / `npm start` | Servidor com recarga / servidor de produção |
| `npm run db:migrate` · `db:status` · `db:verify` | Migrations, estado e verificação estrutural do banco |
| `npm run db:seed` (`-- --refresh`) | Dados fictícios dos três condomínios de exemplo |
| `npm test` | Prepara o banco de testes e executa testes unitários e de integração |
| `npm run test:e2e` | Testes end-to-end com Playwright (desktop e mobile) |
| `npm run screenshots` | Regenera as capturas de `docs/screenshots` |
| `npm run lint` · `format:check` · `check:comments` | Qualidade de código |
| `npm run demo:cleanup` | Remove sessões demonstrativas expiradas |

## Dados de exemplo

Os seeds criam três condomínios **fictícios** — *Residencial Aurora* (residencial), *Business Tower* (empresarial) e *Urban Life* (misto) — com pessoas, empresas, chamados, visitas, notícias e enquetes inventados. Documentos (CPF/CNPJ) são gerados com dígitos verificadores válidos, porém fictícios; e-mails usam `example.com`.

## Ambiente demonstrativo

Para conhecer o sistema sem credenciais:

1. Abra `/admin` e clique em **Explorar o ambiente demonstrativo**. Você recebe uma cópia própria dos três condomínios fictícios, válida por 2 horas, e pode cadastrar, editar, inativar, gerar relatórios e usar **Restaurar dados** para voltar ao estado inicial.
2. Abra o portal de um condomínio (`/blog/residencial-aurora`, `/blog/business-tower` ou `/blog/urban-life`) e clique em **Experimentar como morador** ou **colaborador** para votar numa enquete com uma pessoa fictícia.

Cada visitante só enxerga a própria cópia; a sessão demonstrativa não tem privilégios de plataforma, tem cotas de criação e de upload e é removida automaticamente quando expira.

## Testes

| Suíte | Conteúdo | Resultado na última execução |
| --- | --- | --- |
| Unitários (`node:test`) | validações, datas, documentos, senhas, configuração | 31 aprovados |
| Integração (supertest + PostgreSQL de teste) | autenticação, multicondomínio, CRUD de todos os recursos, votação, segurança, inicialização | 106 aprovados |
| End-to-end (Playwright) | painel, portal, área do morador, responsividade e acessibilidade | ver [docs/testes.md](docs/testes.md) |

Os testes que alteram dados só rodam em bancos cujo nome casa com `condosync_teste`; a verificação está em `src/db/safety.js`.

## Publicação

O repositório inclui Dockerfile (usuário não root, health check), Docker Compose com PostgreSQL, preparação do banco e um perfil opcional `proxy` com Caddy (HTTPS automático, compressão gzip/zstd, HSTS), além do workflow de CI. A API e o PostgreSQL não ficam expostos diretamente: o banco só é acessível pela rede interna e a aplicação é publicada apenas em `127.0.0.1`, atrás do proxy. Passo a passo, backups e restauração em [docs/deploy.md](docs/deploy.md).

## Documentação

| Documento | Conteúdo |
| --- | --- |
| [Requisitos](docs/requisitos.md) | Requisitos do projeto original e da reconstrução |
| [Rastreabilidade](docs/rastreabilidade.md) | Requisito → implementação → teste |
| [Arquitetura](docs/arquitetura.md) | Camadas, fluxo de requisição e frontend |
| [Banco de dados](docs/banco-de-dados.md) | Modelo, isolamento por condomínio e exclusão lógica |
| [API](docs/api.md) | Convenções, autenticação e endpoints |
| [Portal de moradores](docs/portal-moradores.md) | Acesso ao portal, votação segura, sigilo e demonstração |
| [Segurança](docs/seguranca.md) | Controles implementados e limitações |
| [Testes](docs/testes.md) | Estratégia, suítes e como executar |
| [Deploy](docs/deploy.md) | Variáveis de ambiente, Docker e produção |
| [Decisões técnicas](docs/decisoes-tecnicas.md) | Escolhas e alternativas consideradas |
| [Auditoria técnica](docs/auditoria-tecnica.md) | Revisão funcional, segurança, votação, banco, interface e prontidão para publicação |
| [Consolidação final](docs/consolidacao-final.md) | Última rodada de correções, testes e prontidão para publicação |
| [Migration 007 no banco principal](docs/migration-007-principal.md) | Procedimento controlado de aplicação, backup e evidências |
| [Relatório final](docs/relatorio-final.md) | Estado de conclusão e pendências |

## Limitações conhecidas

- Não há recuperação de senha por e-mail nem autenticação multifator; no portal, a administração gera uma nova senha temporária.
- O voto pelo portal é sigiloso em tudo o que a aplicação exibe, mas não é anônimo no banco: a linha do voto guarda a pessoa e a opção, necessárias para impedir duplicidade.
- A aplicação não comprime respostas; em produção, a compressão e o TLS ficam a cargo do proxy reverso.
- Pessoas sem CPF cadastrado são identificadas pelo cadastro: se a mesma pessoa for cadastrada de novo sem CPF, o sistema não consegue reconhecê-la como a mesma. Com CPF, recadastros e correções de documento são reconhecidos.
- O limite de tentativas de login é mantido em memória, por instância do servidor.
- O armazenamento de arquivos usa disco local ou o próprio PostgreSQL; não há integração com armazenamento em nuvem.

## Autoria

- **Reconstrução (este repositório)**: [Jean Ribeiro](https://github.com/JeanC-Ribeiro), com assistência do Claude (Anthropic) via Claude Code no código, nos testes e na documentação. Os commits registram essa colaboração com a linha `Co-Authored-By`.
- **Projeto acadêmico original**: trabalho coletivo das quatro equipes da turma da Situação de Aprendizagem DESI 2023/02, sob orientação docente. Os créditos pelos módulos originais pertencem aos respectivos integrantes; esta reconstrução não reivindica autoria exclusiva sobre eles.
- **Identidade visual**: o logotipo atual foi criado durante a reconstrução e não reutiliza material do projeto original.

## Licença

Distribuído sob a licença MIT — veja [LICENSE](LICENSE).
