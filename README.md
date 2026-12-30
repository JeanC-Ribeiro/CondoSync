# CondoSync — Smart Condominium Management

[English version](README.en.md)

[![CI](https://github.com/JeanC-Ribeiro/CondoSync/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JeanC-Ribeiro/CondoSync/actions/workflows/ci.yml)

**Acesse o projeto:**

- **Aplicação**: https://condosync.jeancr.dev/
- **Demonstração**: https://condosync.jeancr.dev/admin
- **Portais públicos**: https://condosync.jeancr.dev/blog
- **Documentação da API**: https://condosync.jeancr.dev/api/docs

A demonstração não exige cadastro: em `/admin`, basta clicar em **Explorar o ambiente demonstrativo**. Cada visitante recebe uma cópia isolada e temporária, com dados fictícios.

O CondoSync é uma plataforma web **multicondomínios** para administrar condomínios residenciais, empresariais e mistos. Ela cobre moradores, visitas, unidades, empresas e salas comerciais, chamados, serviços, agendamentos, funcionários, equipes, alertas, notícias, eventos e enquetes. Inclui painel administrativo, portal público para cada condomínio, gráficos, relatórios em PDF e um ambiente demonstrativo isolado para cada visitante.

É um dos projetos do meu portfólio de desenvolvimento Full Stack. Nele, trabalhei de ponta a ponta: modelagem do banco, API REST, segurança, interface, testes automatizados, integração contínua, hospedagem em VPS, backup e monitoramento.

![Dashboard do painel administrativo no tema escuro](docs/screenshots/dashboard-escuro.png)

## Origem do projeto

O CondoSync surgiu em 2023 como meu TCC no curso de Análise e Desenvolvimento de Sistemas, identificado na instituição como Situação de Aprendizagem DESI 2023/02. O trabalho foi **coletivo**: quatro equipes da minha turma simulavam uma empresa de tecnologia dividida em setores, cada uma responsável por um conjunto de módulos:

- Moradores e Visitas;
- Chamados e Serviços;
- Painel Administrativo e Relatórios;
- Notícias, Eventos e Enquetes.

Os módulos se integravam por uma API central fornecida pelo professor, com PHP e MySQL.

Depois de me formar, decidi reconstruir o projeto. Quis reunir o escopo das quatro equipes numa única aplicação sob minha responsabilidade e aplicar o que não coube no prazo acadêmico: isolamento real entre condomínios, segurança desde o banco de dados, testes automatizados e um processo de entrega reproduzível.

Este repositório é essa **reconstrução independente e modernizada**. A stack e o banco são outros, e não há código nem serviço do projeto original; a API central do professor não é utilizada. Os módulos originais foram concebidos pelos integrantes de cada equipe, e não reivindico autoria individual sobre esse trabalho coletivo.

## Destaques

- **Multicondomínios de verdade**:
  - cada registro de negócio carrega `condominio_id`, e as chaves estrangeiras entre entidades são compostas `(condominio_id, id)`, de modo que o próprio banco impede relacionar dados de condomínios diferentes;
  - o servidor verifica o vínculo administrador↔condomínio em toda requisição.
- **Três perfis de condomínio**: residencial, empresarial e misto. Menus, indicadores e formulários se adaptam ao perfil (residências ou salas comerciais, moradores ou colaboradores de empresas).
- **Segurança**:
  - sessões no PostgreSQL com token aleatório, das quais só o hash é armazenado;
  - saída confirmada pelo servidor: em caso de falha, a interface avisa que a sessão pode continuar ativa, em vez de dar a saída como certa;
  - `no-store` por padrão nas respostas da API e páginas privadas revalidadas quando o navegador as restaura;
  - CSRF por token sincronizado, com verificação de Origin;
  - CSP estrita, sem scripts inline, e rate limiting;
  - senhas com scrypt;
  - validação `strictObject` contra mass assignment;
  - uploads com verificação real do conteúdo e reprocessamento para WebP.
- **Gráficos e relatórios reais**: Chart.js no painel e no portal, e nove relatórios em PDF gerados no servidor com PDFKit, como visitas por unidade, agenda semanal, atividades administrativas e resultado de enquete.
- **Portal público** por condomínio (`/blog/:slug`): notícias, agenda de eventos, enquetes com resultados, SEO renderizado no servidor e sitemap.
- **Área exclusiva de moradores e colaboradores**:
  - não há cadastro público: a administração libera o acesso a partir do cadastro existente, com senha temporária e troca obrigatória no primeiro acesso, e as sessões são separadas das administrativas;
  - o voto é **único e definitivo**, garantido no banco por índice único por eleitor, gatilhos que impedem alterar ou apagar o voto e transação com bloqueio;
  - a escolha individual fica em sigilo em todas as telas, APIs e relatórios. Detalhes em [docs/portal-moradores.md](docs/portal-moradores.md).
- **Ambiente demonstrativo**:
  - cada visitante recebe uma cópia própria e temporária dos dados fictícios, com cotas, restauração e expiração automática, sem acesso a dados reais nem a outros visitantes;
  - no portal de cada condomínio de vitrine, **Experimentar como morador/colaborador** abre a área exclusiva com uma pessoa fictícia, para votar e ver o histórico.
- **API REST documentada** em OpenAPI 3.1, com Swagger UI em `/api/docs`.
- **Interface** em português, com tema claro, escuro ou do sistema, responsiva de 360 px a telas largas e sem frameworks de frontend.

## Competências demonstradas

| Área | No projeto |
| --- | --- |
| Desenvolvimento full-stack | API em Node.js e Express, painel administrativo e portais em JavaScript sem framework |
| Arquitetura multicondomínios | Uma única aplicação atende condomínios residenciais, empresariais e mistos com dados separados |
| Banco de dados relacional | PostgreSQL com migrations versionadas, chaves compostas, gatilhos e papéis de privilégio mínimo |
| API REST | Contratos validados com zod e documentação OpenAPI 3.1 |
| Autenticação e autorização | Sessões no servidor, perfis de acesso e verificação de vínculo a cada requisição |
| Segurança e isolamento de dados | CSRF, CSP, rate limiting, auditoria e credenciais de banco separadas por serviço |
| Interfaces responsivas | Leiaute verificado em 10 resoluções, com temas claro e escuro e verificações de acessibilidade |
| Testes automatizados | Testes unitários, de integração e end-to-end executados na CI |
| Infraestrutura e deploy | Docker Compose em VPS Linux, com proxy reverso e HTTPS |
| Backup e recuperação | Rotina diária com retenção e restauração testada |
| Monitoramento de disponibilidade | Verificação externa periódica com alertas por e-mail |

## Stack

| Camada | Tecnologias |
| --- | --- |
| Servidor | Node.js 24 LTS (ESM), Express 5, zod 4, helmet, express-rate-limit, multer, sharp, PDFKit |
| Banco | PostgreSQL 15+ (`pg`), migrations SQL versionadas com checksum |
| Frontend | HTML, CSS e JavaScript (módulos ES) sem framework, Bootstrap 5.3, Bootstrap Icons, Chart.js 4 — servidos localmente |
| Qualidade | `node:test` + supertest, Playwright, ESLint 9, Prettier, GitHub Actions |
| Infraestrutura | Docker, Docker Compose, Caddy, Ubuntu 24.04 LTS, Better Stack |

## Capturas de tela

| Página inicial | Login |
| --- | --- |
| ![Página inicial](docs/screenshots/landing.png) | ![Tela de login](docs/screenshots/login.png) |
| **Dashboard (tema claro)** | **Empresas (condomínio empresarial)** |
| ![Dashboard no tema claro](docs/screenshots/dashboard-claro.png) | ![Empresas](docs/screenshots/empresas.png) |
| **Chamados** | **Agenda de serviços** |
| ![Chamados](docs/screenshots/chamados.png) | ![Agenda de serviços](docs/screenshots/agenda.png) |
| **Portal público** | **Enquete no portal** |
| ![Portal público](docs/screenshots/portal.png) | ![Enquete no portal](docs/screenshots/portal-enquete.png) |

| Tablet (768 px) | Smartphone (390 px) | Portal no smartphone |
| --- | --- | --- |
| ![Visitas no tablet, tema escuro](docs/screenshots/visitas-tablet-escuro.png) | ![Dashboard no smartphone, tema escuro](docs/screenshots/dashboard-mobile.png) | ![Portal no smartphone, tema escuro](docs/screenshots/portal-mobile-escuro.png) |

Há outras capturas em [`docs/screenshots`](docs/screenshots), geradas por `npm run screenshots`.

## Arquitetura

Escolhi um monólito modular em Node.js. Cada requisição passa por segurança (helmet, CSP, rate limiting), sessão e CSRF. Nas rotas `/api/v1/condominios/:id/...`, passa também pela verificação de vínculo administrador↔condomínio antes de chegar aos serviços.

```
navegador ──► Express ──► middlewares (segurança, sessão, CSRF, tenant)
                │              │
                │              ▼
                │        controllers ──► services ──► repositórios ──► PostgreSQL
                │                                                   (papel só DML)
                └──► arquivos estáticos: painel (/admin), portal (/blog/:slug), /vendor
```

Os recursos CRUD são declarativos (`src/resources`): cada definição reúne tabela, campos validados por zod, filtros, ordenações permitidas e referências. A partir delas, um repositório genérico gera SQL parametrizado, o que evita repetir a mesma lógica em cada módulo. Detalhes em [docs/arquitetura.md](docs/arquitetura.md).

## Modelo de dados

- **Migrations**: são 7, em SQL, versionadas com checksum (`db/migrations`) e aplicadas pelo papel `condosync_migrator`. A aplicação usa o papel `condosync_app`, que não executa DDL nem altera a auditoria ou o histórico de migrations.
- **Isolamento**: toda tabela de negócio tem `condominio_id` e `unique (condominio_id, id)`. As chaves estrangeiras entre entidades são compostas, e o banco recusa relacionar registros de condomínios diferentes.
- **Exclusão lógica**: usa a coluna `ativo`, com reativação, e as operações administrativas ficam na auditoria.
- **Votos**: há índice único parcial por eleitor (documento normalizado ou cadastro), chave estrangeira composta enquete↔opção e gatilhos que tornam o voto do portal definitivo.
- **Inicialização**: em produção, o servidor recusa iniciar se houver migration pendente, alterada ou desconhecida; em desenvolvimento, apenas registra o diagnóstico. As migrations nunca são aplicadas automaticamente.

Detalhes em [docs/banco-de-dados.md](docs/banco-de-dados.md).

## Como executar

### Requisitos

- Node.js 24 LTS e npm.
- Um servidor PostgreSQL 15+ no qual você possa criar papéis e bancos (ou Docker).

### Com Docker Compose

```bash
cp docker/compose.env.example docker/compose.env
# edite docker/compose.env: um valor de `openssl rand -hex 32` para cada senha e para o SESSION_SECRET
docker compose --env-file docker/compose.env up --build
```

O serviço `setup` cria os papéis e os bancos, aplica as migrations e carrega os dados fictícios. Depois disso, a aplicação sobe em http://localhost:3001.

### Instalação local

```bash
npm install
PG_ADMIN_URL=postgres://SUPERUSUARIO:SENHA@localhost:5432/postgres npm run db:setup -- --write-env
npm run db:migrate
npm run db:seed
npm run admin:create -- --email voce@example.com --nome "Seu Nome" --papel plataforma
npm run dev
```

O que cada comando faz:

- `db:setup` cria os papéis `condosync_migrator` (DDL) e `condosync_app` (somente DML) e os bancos `condosync` e `condosync_teste`, e grava um `.env` com senhas geradas.
- `admin:create` pede a senha sem eco no terminal. Em automação, use `ADMIN_PASSWORD` ou `--gerar-senha`.
- `npm run admin:password -- --email voce@example.com` redefine a senha de uma conta existente, e `npm run admin:list` lista as contas.

Não existe cadastro público de administradores. Detalhes em [docs/acesso-administrativo.md](docs/acesso-administrativo.md) e [docs/deploy.md](docs/deploy.md).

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

Os seeds criam três condomínios **fictícios**: *Residencial Aurora* (residencial), *Business Tower* (empresarial) e *Urban Life* (misto). Pessoas, empresas, chamados, visitas, notícias e enquetes são inventados. Os documentos (CPF/CNPJ) têm dígitos verificadores válidos, mas são fictícios, e os e-mails usam `example.com`. As notícias e os eventos são ilustrados com 29 fotografias de licença aberta, creditadas em [docs/creditos-imagens.md](docs/creditos-imagens.md).

## Ambiente demonstrativo

Para conhecer o sistema sem credenciais:

1. Abra [`/admin`](https://condosync.jeancr.dev/admin) e clique em **Explorar o ambiente demonstrativo**. Você recebe uma cópia própria dos três condomínios fictícios, válida por 2 horas. Nela, pode cadastrar, editar, inativar, gerar relatórios e usar **Restaurar dados** para voltar ao estado inicial.
2. Abra o portal de um condomínio ([Residencial Aurora](https://condosync.jeancr.dev/blog/residencial-aurora), [Business Tower](https://condosync.jeancr.dev/blog/business-tower) ou [Urban Life](https://condosync.jeancr.dev/blog/urban-life)) e clique em **Experimentar como morador** ou **colaborador** para votar numa enquete com uma pessoa fictícia.

Cada visitante enxerga apenas a própria cópia. A sessão demonstrativa não tem privilégios de plataforma, tem cotas de criação e de upload e é removida automaticamente quando expira.

## Testes

Tratei os testes como parte do produto: eles cobrem do isolamento entre condomínios à acessibilidade da interface.

| Suíte | Conteúdo | Resultado na CI |
| --- | --- | --- |
| Unitários (`node:test`) | validações, datas, documentos, senhas, configuração | 35 aprovados |
| Integração (supertest + PostgreSQL de teste) | autenticação, multicondomínio, CRUD de todos os recursos, votação, segurança, logout, política de cache, inicialização | 136 aprovados |
| End-to-end (Playwright) | painel, portal, área do morador, encerramento de sessão, páginas restauradas, responsividade e acessibilidade | 196 aprovados e 2 ignorados de propósito |

São 367 testes aprovados na [execução 52648203637](https://github.com/JeanC-Ribeiro/CondoSync/actions/runs/52648203637) da CI, no commit `8c06cc4`, sem falhas nem novas tentativas. Os quatro jobs passaram, com as 47 verificações estruturais do banco, nenhuma vulnerabilidade no `npm audit` e backup e restauração conferidos. Resultados anteriores: [execução 52642245946](https://github.com/JeanC-Ribeiro/CondoSync/actions/runs/52642245946), com os mesmos 367 testes no commit `53e7bb0`, e [execução 52440049879](https://github.com/JeanC-Ribeiro/CondoSync/actions/runs/52440049879), com 209 testes no commit `e73c82b`.

**Situação em 30/12/2026:** o commit `8c06cc4` está implantado na VPS, com as correções de logout, sessão e cache. Commits posteriores que só alteram a documentação não exigem um novo deploy.

Os testes que alteram dados só rodam em bancos cujo nome casa com `condosync_teste`; a verificação está em `src/db/safety.js`. Detalhes em [docs/testes.md](docs/testes.md).

## Infraestrutura e hospedagem

O CondoSync está em operação em https://condosync.jeancr.dev/, com a seguinte estrutura:

| Aspecto | Implementação |
| --- | --- |
| Servidor | VPS Hostinger com Ubuntu 24.04 LTS |
| Execução | Aplicação Node.js e PostgreSQL em contêineres, com Docker Compose |
| Entrada e HTTPS | Caddy como proxy reverso, instalado na VPS como serviço do systemd, com emissão e renovação automáticas dos certificados |
| Acesso administrativo | SSH com autenticação por chave |
| Rede | Firewall no servidor; aplicação e banco não ficam expostos diretamente à internet |
| Integração contínua | GitHub Actions: qualidade de código, imagem Docker, testes e pilha completa do Compose |
| Backup | Rotina diária automatizada, com retenção diária e semanal e execução monitorada por heartbeat no Better Stack |
| Cópia externa | Criptografada e, por enquanto, feita manualmente |
| Recuperação | Restauração do banco testada, com 47 de 47 verificações estruturais aprovadas |
| Disponibilidade | Monitoramento externo pelo Better Stack a cada três minutos, com envio de alertas por e-mail testado |

A CI valida cada alteração enviada à `main`; o deploy na VPS é uma etapa separada. Detalhes em [docs/deploy.md](docs/deploy.md).

## Publicação

O repositório inclui:

- um Dockerfile, com usuário não root e health check;
- um Docker Compose com PostgreSQL e uma etapa de preparação do banco;
- um perfil opcional `proxy` com Caddy em contêiner, que oferece HTTPS automático, compressão gzip/zstd e HSTS (a hospedagem atual usa o Caddy instalado no servidor);
- o workflow de CI.

A API e o PostgreSQL não ficam expostos diretamente: o banco só é acessível pela rede interna, e a aplicação é publicada apenas em `127.0.0.1`, atrás do proxy. O passo a passo, os backups e a restauração estão em [docs/deploy.md](docs/deploy.md).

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
| [Deploy](docs/deploy.md) | Ambiente de produção atual, variáveis de ambiente e guia de implantação |
| [Créditos das imagens](docs/creditos-imagens.md) | Autores, fontes, licenças e modificações das fotografias |
| [Decisões técnicas](docs/decisoes-tecnicas.md) | Escolhas e alternativas consideradas |
| [Auditoria técnica](docs/auditoria-tecnica.md) | Revisão funcional, segurança, votação, banco, interface e prontidão para publicação |
| [Consolidação final](docs/consolidacao-final.md) | Última rodada de correções, testes e prontidão para publicação |
| [Migration 007 no banco principal](docs/migration-007-principal.md) | Procedimento controlado de aplicação, backup e evidências |
| [Relatório final](docs/relatorio-final.md) | Estado de conclusão e pendências |

## Limitações conhecidas

- Não há recuperação de senha por e-mail nem autenticação multifator. No portal, a administração gera uma nova senha temporária.
- O voto pelo portal é sigiloso em tudo o que a aplicação exibe, mas não é anônimo no banco: a linha do voto guarda a pessoa e a opção, o que é necessário para impedir duplicidade.
- A aplicação não comprime respostas. Em produção, a compressão e o TLS ficam a cargo do proxy reverso.
- Pessoas sem CPF cadastrado são identificadas pelo cadastro. Se a mesma pessoa for cadastrada de novo sem CPF, o sistema não consegue reconhecê-la como a mesma. Com CPF, recadastros e correções de documento são reconhecidos.
- Ao sair em uma aba, outra aba já aberta continua mostrando os dados carregados até a próxima ação ou recarga; não há sincronização entre abas.
- A proteção das páginas restauradas pelo navegador foi testada só no Chrome e no Chromium, este também no Linux da CI. Falta conferir no Firefox e no Safari.
- O limite de tentativas de login é mantido em memória, por instância do servidor.
- O armazenamento de arquivos usa disco local ou o próprio PostgreSQL; não há integração com armazenamento em nuvem.

## Autoria

- **Reconstrução (este repositório)**: desenvolvida por mim, [Jean Ribeiro](https://github.com/JeanC-Ribeiro). Usei o Claude (Anthropic), por meio do Claude Code, como assistente no código, nos testes e na documentação; parte do histórico de commits registra essa colaboração com a linha `Co-Authored-By`.
- **Projeto acadêmico original**: trabalho coletivo das quatro equipes da minha turma na Situação de Aprendizagem DESI 2023/02, sob orientação docente. Os créditos pelos módulos originais pertencem aos respectivos integrantes, e esta reconstrução não reivindica autoria exclusiva sobre eles.
- **Identidade visual**: o logotipo atual foi criado durante a reconstrução e não reutiliza material do projeto original.

## Licença

Distribuído sob a licença MIT — veja [LICENSE](LICENSE).

As fotografias dos dados de exemplo (`public/assets/seed/foto-*.webp`) vêm do Wikimedia Commons e seguem licenças próprias (CC BY, CC BY-SA, CC0 ou domínio público). Elas foram recortadas, redimensionadas e convertidas para WebP. Autores, fontes e licenças estão em [docs/creditos-imagens.md](docs/creditos-imagens.md).
