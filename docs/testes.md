# Testes

## Estratégia

| Nível | Ferramenta | Pasta | Banco |
| --- | --- | --- | --- |
| Unitário | `node:test` | `tests/unit` | Nenhum |
| Integração, segurança e multicondomínio | `node:test` + supertest (app em memória) | `tests/integration` | `condosync_teste` |
| End-to-end | Playwright (Chromium; desktop 1440×900, mobile 360×780 e 10 resoluções de 320×568 a 2560×1440) | `tests/e2e` | `condosync_teste`, migrado e populado pelo próprio `webServer` do Playwright |

## Proteção do banco

- Testes destrutivos só rodam quando o nome do banco casa com `condosync_teste` (ou `condosync_test_*`). `tests/helpers/context.js` chama `assertTestDatabase` para as duas URLs **ao ser importado**, antes de qualquer conexão; `scripts/db-test-prepare.js` faz o mesmo antes de migrar.
- `tests/setup-env.js` força `NODE_ENV=test`, e `src/config/env.js` substitui `DATABASE_URL` por `TEST_DATABASE_URL` nesse modo (é obrigatório defini-la).
- Cada suíte de integração começa com `resetDatabase()`: aplica migrations pendentes e executa `truncate ... restart identity cascade` em todas as tabelas, exceto `schema_migrations` e as de referência.
- Os testes e2e nunca usam o banco principal: o `webServer` executa `db-test-prepare` e `db-seed` com `NODE_ENV=test` e sobe o servidor ligado a `condosync_teste`. Não rode `npm test` e `npm run test:e2e` ao mesmo tempo, porque a integração trunca o mesmo banco.

## Executar

```bash
npm test            # db:test:prepare + unitários + integração
npm run test:unit
npm run test:integration
npm run test:e2e    # sobe o servidor na porta 3101 (E2E_PORT) e executa desktop e mobile
npm run screenshots # regenera docs/screenshots
```

Os testes e2e usam o Chromium do Playwright (`npx playwright install chromium`). Para usar um navegador já instalado, defina `E2E_BROWSER_CHANNEL=chrome` ou `msedge`. Sem essa variável, os testes rodam no Chrome Headless Shell, exceto `restored-pages.spec.js`, que usa o Chromium completo; o comando de instalação baixa os dois. Não é preciso preparar o banco manualmente.

## Resultados

Cada resultado abaixo é de uma execução própria; os totais não devem ser somados entre si.

### CI atual

[Execução 52648203637](https://github.com/JeanC-Ribeiro/CondoSync/actions/runs/52648203637), no commit `8c06cc4`, em Ubuntu com Node.js 24.24.0 e PostgreSQL 16:

| Suíte | Aprovados | Ignorados |
| --- | --- | --- |
| Unitários | 35 | 0 |
| Integração | 136 | 0 |
| End-to-end | 196 | 2 |
| **Total** | **367** | **2** |

Não houve falha nem nova tentativa (*retry*). Os quatro jobs foram aprovados:

| Job | Resultado |
| --- | --- |
| `qualidade` | ESLint, Prettier, verificação de comentários e `npm audit` com 0 vulnerabilidades |
| `imagem` | Configuração do Compose válida e imagem Docker construída |
| `testes` | `db:verify` com 47 de 47 verificações e as três suítes acima |
| `compose` | Pilha completa, com 47 de 47 verificações também no banco restaurado; backup e restauração com banco e uploads idênticos |

As verificações do banco e do job `compose` não entram no total de testes.

**Situação da versão em 30/12/2026:** o commit `8c06cc4` está implantado na VPS. As conferências em produção estão em [deploy.md](deploy.md#versão-implantada).

### CI da correção do bfcache

[Execução 52642245946](https://github.com/JeanC-Ribeiro/CondoSync/actions/runs/52642245946), de 29/12/2026, no commit `53e7bb0`: quatro jobs aprovados, com os mesmos 367 testes aprovados e 2 ignorados, 47 de 47 verificações do banco e nenhuma falha ou nova tentativa. Entre esse commit e o `8c06cc4` só a documentação mudou.

### Correção do navegador dos testes de páginas restauradas

A [execução 52591900322](https://github.com/JeanC-Ribeiro/CondoSync/actions/runs/52591900322), no commit `7ced126`, falhou em 14 testes de `restored-pages.spec.js` (7 cenários em desktop e mobile). A causa era o ambiente de teste, não a aplicação: por padrão, o Playwright usa o Chrome Headless Shell, que não restaurou páginas pelo bfcache. Localmente os testes passavam porque usavam o Chrome instalado.

O commit `53e7bb0` passou a executar esse arquivo no Chromium completo (`channel: 'chromium'`), sem mudar asserções, tempos limite ou novas tentativas. Na CI desse commit, os 16 testes do arquivo passaram no Linux. Em 14 deles, o teste só passa se o navegador registrar uma restauração efetiva pelo bfcache; os outros 2 verificam Voltar e Avançar após o logout.

### Execução local de 29/12/2026

Commit `2ad47c9`, no Windows 11, com Node.js 24.24.0, PostgreSQL 18 em instância descartável e Chrome:

| Suíte | Aprovados | Ignorados |
| --- | --- | --- |
| Unitários | 35 | 0 |
| Integração | 136 | 0 |
| End-to-end | 196 | 2 |
| **Total** | **367** | **2** |

O `db:verify` aprovou 47 de 47 verificações, que não entram nesse total. O job `compose` e o `npm audit` não foram executados localmente. Essa execução é anterior ao envio ao GitHub e à CI atual.

### Última CI anterior a essa versão

[Execução 52440049879](https://github.com/JeanC-Ribeiro/CondoSync/actions/runs/52440049879), no commit `e73c82b`:

| Suíte | Aprovados | Ignorados |
| --- | --- | --- |
| Unitários | 35 | 0 |
| Integração | 106 | 0 |
| End-to-end | 68 | 2 |
| **Total** | **209** | **2** |

Os 2 ignorados são intencionais: a auditoria de acessibilidade do painel e o fluxo administrativo do portal rodam no projeto desktop e são dispensados no mobile. A execução da CI também aprovou as 47 verificações do `db:verify` e o job `compose`, cujas verificações não entram no total.

## Suítes

### Unitários (35 testes)

| Arquivo | Cobertura |
| --- | --- |
| `documents.test.js` | CPF/CNPJ (validação, formatação, normalização), documentos fictícios válidos e determinísticos |
| `dates.test.js` | Conversão de horário local de São Paulo para UTC (inclui virada de ano), ISO com fuso, datas inválidas, início da semana |
| `slug-safety.test.js` | Geração de slug; trava de banco de teste (recusa `condosync`, bancos de outros projetos, nomes com injeção) |
| `password.test.js` | Política de senha, scrypt com sal aleatório, hashes malformados, hash do token de sessão |
| `config.test.js` | TLS do PostgreSQL (desligado, validação por padrão, recusa de desativar em produção), segredo de sessão e senhas de banco de exemplo recusados em produção (na aplicação e no `db:setup`, sem exibir o valor), configuração carregada sem as credenciais de migrations, padrões booleanos sem variáveis definidas |
| `validators.test.js` | Textos, identificador ausente × inválido, contatos, CPF/CNPJ, data/hora, slug, `partialOf` e `strictObject` |

### Integração (136 testes)

| Arquivo | Cobertura |
| --- | --- |
| `auth.test.js` (10) | Cookie seguro, mensagem genérica de falha, 401/redirect, logout, expiração, CSRF, Origin, troca de senha com invalidação de sessões, ausência de hash nas respostas, rate limit de login |
| `tenancy.test.js` (13) | IDOR em leitura/escrita, relações cruzadas rejeitadas pela aplicação (422) e pelo banco (23503), `condominio_id` no corpo, busca, gráficos, dashboard e relatórios sem vazamento, arquivos privados, perfis, condomínio inativo |
| `crud.test.js` (12) | Ciclo completo, validação, 404, duplicidade por condomínio, paginação/busca/filtro/ordenação, vínculos e ocupação, equipes e empresas, inativação com dependências, reativação com conflito, PUT, auditoria |
| `demo.test.js` (11) | Criação e isolamento entre visitantes, invisibilidade para a plataforma e o portal, bloqueios, cotas de registros e uploads, restauração, encerramento, limpeza de expirados; demonstração do portal como morador (voto só na cópia, isolamento entre visitantes, encerramento apaga a cópia) e como colaborador |
| `portal.test.js` (15) | Habilitação de acesso (sem vínculo, sem e-mail, funcionário, outro condomínio, sem hash na resposta), login e logout, troca obrigatória de senha, CSRF, bloqueio de endpoints administrativos, conta desativada e pessoa inativa, voto válido e definitivo, duplicado (mesma sessão, nova sessão e voto administrativo), sigilo no painel e no histórico, gatilho de imutabilidade, 8 votos simultâneos da mesma pessoa (1 aceito), enquetes futura, encerrada, rascunho e inativa, público elegível, voto em outro condomínio, pessoa com vínculos de morador e colaborador, cadastro recriado com o mesmo CPF, CPF incluído ou corrigido depois do voto, opção de outra enquete (portal, painel e banco), anulação de voto administrativo seguida de novo voto, voto do portal não anulável, papel da aplicação sem permissão para alterar ou apagar votos do portal, auditoria e migrations |
| `catalog.test.js` (6) | Sobre os dados fictícios completos dos três condomínios: todos os recursos CRUD com cada ordenação permitida (asc e desc), buscas com acento, aspas, `%` e `_`, paginação sem sobreposição, página além do fim, partição ativos/inativos, detalhe; ordenação por nome conferida com collation pt-BR; dashboard, todos os gráficos e todos os PDFs; indicadores do dashboard iguais aos totais das listagens e atualizados após cadastro, inativação e reativação |
| `portal-logout.test.js` (15) | Encerramento da demonstração nos três portais, por perfil, sem afetar outro visitante; recusa sem CSRF ou com token incorreto; demonstração expirada; painel demonstrativo ativo ao mesmo tempo; conta não demonstrativa; token de sessão anterior que não encerra a atual; logout de sessão já expirada; independência entre painel e portal; portal não publicado que continua restrito |
| `session-pages.test.js` (6) | `no-cache` nas páginas públicas; `no-store` no painel, nas seções privadas, em todo o portal enquanto há sessão e na pré-visualização; token de sessão substituída que não encerra a sessão administrativa atual; mesma conta preservada em outro navegador |
| `api-cache.test.js` (9) | `no-store` em todas as consultas privadas da OpenAPI, com e sem autenticação, e nas respostas de escrita, login, logout, sessão, demonstração, limite de tentativas e pré-visualização; cache público de portais, imagens, sitemap e arquivos estáticos preservado |
| `startup.test.js` (5) | Classificação de migrations pendentes, alteradas e desconhecidas; servidor em produção sobe com o banco atualizado e envia `max-age=0` para os arquivos do aplicativo (1 dia só para `/vendor`); recusa subir em produção com migration pendente ou alterada (adultera e restaura `schema_migrations` do banco de teste); em desenvolvimento sobe e registra o diagnóstico |
| `security.test.js` (9) | SQL injection em busca, ordenação, filtros, ids e logins; campos não autorizados; escalonamento de privilégios; path traversal em mídia e estáticos; fixação de sessão; expiração ociosa, absoluta e por revogação no portal; CSRF e origem no portal; rate limit do login do portal; ausência de tokens, hashes e dados de terceiros |
| `operations.test.js` (6) | Máquina de estados do chamado e histórico, cancelamento em cascata de agendamentos, saída de visita, votos administrativos (eleitor sem vínculo recusado, opção, duplicidade, anulação), enquete fechada ou inválida |
| `uploads-public.test.js` (10) | Conversão para WebP, visibilidade pública/privada, conteúdo falso com extensão de imagem, SVG/GIF, finalidade, 413, imagem de outro condomínio; portal só com conteúdo publicado, sem dados pessoais, portais ocultos, SEO escapado, somente leitura |
| `system.test.js` (9) | Health check, CSP e cabeçalhos, 404 JSON/HTML, arquivos sensíveis inacessíveis, OpenAPI (caminhos esperados, parâmetros declarados, sem `senha_hash`), séries de gráficos, PDFs válidos de todos os relatórios, dashboard por condomínio |

### End-to-end (198 execuções: 196 aprovadas e 2 ignoradas de propósito — 93 cenários × 2 dispositivos, mais 11 de responsividade e 1 de capturas; os fluxos de painel do portal e da acessibilidade rodam só no desktop)

| Arquivo | Cobertura |
| --- | --- |
| `admin.spec.js` | Redirecionamento sem sessão, erro de login, fluxo demonstrativo completo (dashboard com gráficos, cadastro e busca de morador, detalhes do chamado, tema persistido no desktop, menu lateral e ausência de rolagem horizontal no mobile, encerramento com sessão invalidada, sem erros de console), restauração de dados |
| `navigation.spec.js` | Respostas atrasadas no painel, retidas e liberadas pelo próprio teste, sem esperas por tempo: dashboard, relatórios e "Condomínio e portal" (sucesso, erro e salvamento) não substituem a página aberta depois; navegação rápida com respostas fora de ordem; troca de condomínio durante o carregamento |
| `list-state.spec.js` | Estado das listagens e dos filtros: busca pendente e salvamento concluído depois da saída não alteram o endereço da página nova, com relógio controlado; na agenda (serviço e mês) e na auditoria, a resposta ou o erro do filtro anterior não substitui o resultado do filtro atual |
| `portal.spec.js` | Landing e lista de portais, navegação no portal (notícia, eventos, enquetes, gráfico), 404 de portal e de conteúdo |
| `portal-area.spec.js` | Página de entrada (`noindex`, sem cadastro público, validação e erro genérico), morador da demonstração votando uma única vez com confirmação e histórico sem a opção, colaborador em tela de tablet (820×1180) com o painel bloqueado, e o fluxo administração → senha temporária → troca obrigatória → voto → "Voto secreto" no painel (somente desktop); todos verificam a ausência de rolagem horizontal |
| `portal-logout.spec.js` | **Sair** e **Encerrar demonstração** com o mesmo destino em cada portal e perfil; erro 500, falha de rede e resposta inesperada com aviso e nova tentativa; resposta perdida confirmada no servidor; nova sessão da mesma conta ou de outra em outra aba; cliques repetidos; demonstração expirada ou removida; conteúdo inexistente distinguido de demonstração encerrada; volta pelo navegador |
| `admin-logout.spec.js` | Os mesmos casos de falha, sessão expirada, sessão substituída e cliques repetidos no painel, para administrador e demonstração; cancelamento da confirmação; sessão do portal preservada; saída quando o painel não conseguiu carregar a sessão |
| `restored-pages.spec.js` | Com o cache de navegação (bfcache) habilitado: painel e portal restaurados após o logout permanecem ocultos e são revalidados, inclusive sem rede; com sessão válida, voltam a funcionar; a página pública de um visitante continua sendo restaurada imediatamente |
| `accessibility.spec.js` | Em 8 páginas públicas e do portal e no painel (dashboard, listagem, formulário), nos temas claro e escuro conforme a preferência do sistema: campos com rótulo, controles com nome acessível, imagens com `alt`, ids únicos, `lang`, `h1`, contraste WCAG AA (logotipos isentos), link "Pular para o conteúdo", ordem de foco no login, modal fechando com Esc, nenhum erro de console e nenhum recurso com resposta ≥ 400 |
| `responsive.spec.js` | Em 320×568, 360×780, 390×844, 768×1024, 1024×768, 1280×720, 1366×768, 1440×900, 1920×1080 e 2560×1440 percorre landing, login, portal (5 páginas) e as 24 páginas do painel (residencial e empresarial). Em cada página verifica: sem rolagem horizontal, nenhum elemento fora da tela (exceto em áreas roláveis próprias), títulos com no máximo 3 linhas (4 abaixo de 576 px) e gráficos com a largura do contêiner. Abaixo de 992 px, confere o menu em gaveta (≤ 86% da largura, fecha com Esc). Um segundo teste redimensiona a janela de 2560 a 320 px e de volta, em passos de 80 px e sem recarregar, verificando o deslocamento do conteúdo pelo menu, o fechamento da gaveta ao voltar ao desktop e o menu recolhível persistido |
| `screenshots.spec.js` | Capturas para a documentação em desktop, tablet e smartphone, nos temas claro e escuro (somente projeto desktop) |

`responseGate.js` é o auxiliar que retém e libera respostas nos cenários de resposta atrasada. `testDatabase.js` cria e remove os condomínios, contas e administradores próprios dos cenários de encerramento de sessão, sem depender dos dados de exemplo.

O Playwright desativa o bfcache por padrão; `restored-pages.spec.js` o habilita ao iniciar o navegador e exige o Chromium completo, porque o Chrome Headless Shell não restaura páginas por esse cache. Esses cenários foram executados somente no Chrome e no Chromium: Firefox e Safari não foram testados.

### Docker Compose (job `compose` da CI)

`tests/compose/credentials.sh` confere quais credenciais do banco cada contêiner recebe, executa `permissions.js` dentro da aplicação (criar ou alterar tabela, assumir outro papel, apagar auditoria e mudar o histórico de migrations precisam falhar por permissão), procura credenciais nos registros dos serviços e confirma que a preparação e a aplicação recusam as senhas de exemplo. Exige `docker/compose.env` com valores descartáveis.

`tests/compose/smoke.js` verifica por HTTP a pilha iniciada pelo Compose, sem dependências do npm. Não faz parte de `npm test`: exige a aplicação no ar e um administrador descartável, informados por `SMOKE_BASE_URL`, `SMOKE_STATE_FILE`, `SMOKE_ADMIN_EMAIL` e `SMOKE_ADMIN_PASSWORD`. Ele cria registros e só deve ser apontado para um ambiente descartável.

| Fase | Cobertura |
| --- | --- |
| `inicial` | Health check, páginas públicas, três portais com as 29 fotografias comparadas por hash, demonstração do painel (cookie `__Host-`, cadastro, envio de imagem privada, encerramento) e do portal, login administrativo, publicação de notícia com imagem enviada, relatórios em PDF, acesso de morador com troca de senha, voto único e encerramento das sessões |
| `persistencia` | Depois de recriar os contêineres ou de restaurar o backup: aplicação, portais, notícia e imagem enviada (comparada por hash), relatórios, acesso do morador e voto, com recusa de um segundo voto |
| `perda` | Remove a publicação criada, para que a restauração tenha o que recuperar |

`tests/compose/backup-restore.sh` executa o procedimento de [deploy.md](deploy.md) e compara banco e arquivos antes e depois; `fingerprint.sql` gera a conferência do banco.

`npm test` usa padrões de arquivo no `node --test`, que deixou de aceitar diretórios; por isso exige Node.js 24.

Diferença entre plataformas: a pilha de fontes usa a fonte do sistema quando a Inter não está instalada. No Windows ela é a Segoe UI; no Ubuntu da CI, uma fonte bem mais larga (DejaVu Sans). Na primeira execução da CI, os títulos de destaque da página inicial e do login quebraram em uma linha a mais em 320, 1024, 1280 e 1366 px. Os tamanhos desses dois títulos foram ajustados (inclinação menor no `clamp` e 1,3rem no login abaixo de 360 px) e medidos localmente com Segoe UI, Arial, Verdana e a própria DejaVu Sans, sem alterar o critério do teste.

## Qualidade estática

- `npm run lint` — ESLint 9 (flat config) em servidor, scripts, frontend e testes.
- `npm run format:check` — Prettier.
- `npm run check:comments` — `scripts/check-comments.js` analisa JS (respeitando strings, templates e regex), CSS, HTML, SVG, SQL, YAML e Dockerfile e falha se houver comentários ou marcadores TODO/FIXME/XXX.
- `npm run db:verify` — verificação estrutural do banco.

Todos esses comandos rodam no workflow `.github/workflows/ci.yml`.
