# Auditoria técnica final

Realizada em 24/12/2026, depois da avaliação visual e dos testes manuais de CRUD feitos pelo proprietário. Todos os ensaios que alteram dados rodaram em bancos de teste do CondoSync (`condosync_teste` e um banco de teste descartável, criado e removido nesta auditoria no cluster exclusivo do projeto). O banco principal `condosync` foi apenas lido (`db:status`, `db:verify`, `pg_dump`). Nenhum outro projeto foi acessado.

Legenda de situação:

| Marca | Significado |
| --- | --- |
| **Aprovado** | Testado automaticamente ou manualmente, resultado conforme |
| **Corrigido** | Reprovado na auditoria, corrigido e testado de novo com sucesso |
| **Estático** | Analisado por leitura de código ou configuração, sem execução |
| **Não executado** | Não foi possível ou não foi autorizado executar (motivo informado) |
| **N/A** | Não se aplica ao projeto |

## 1. Problemas encontrados e corrigidos

| # | Problema | Impacto | Correção | Evidência |
| --- | --- | --- | --- | --- |
| 1 | A chave do eleitor era calculada só no momento do voto. Se a pessoa votasse sem CPF (ou com CPF errado) e o documento fosse incluído ou corrigido depois, um segundo cadastro com esse documento conseguia votar de novo na mesma enquete | Voto duplicado da mesma pessoa | Migration `007_garantias_votacao`: o gatilho `definir_eleitor_chave` recusa (23505 → 409) o voto quando outro cadastro com o mesmo documento **atual** já votou. A consulta de participação do portal usa a mesma regra | `portal.test.js`: "mantém um voto por pessoa quando o CPF é incluído depois do voto" e "... corrigido depois do voto" (painel, portal e `insert` direto no banco) |
| 2 | Votos do portal eram protegidos contra `update`, mas o papel da aplicação ainda podia apagá-los com `delete` | Voto "definitivo" removível por falha de código | Gatilho `impedir_exclusao_voto_portal` (exclusão só em cascata do condomínio, usada pela limpeza da demonstração; comportamento verificado empiricamente antes de escrever o gatilho) | `portal.test.js`: "impede que o papel da aplicação altere ou apague votos do portal e a auditoria"; `demo.test.js` continua aprovado |
| 3 | O papel da aplicação podia alterar e apagar a trilha de auditoria e o histórico de migrations | Trilha de auditoria adulterável | Migration 007 revoga `update`/`delete` em `auditoria` e escrita em `schema_migrations` do `condosync_app` | Mesmo teste (erro 42501); duas novas verificações no `db:verify` |
| 4 | Com `DATABASE_SSL=true`, a conexão usava `rejectUnauthorized: false`: TLS sem validar o certificado do servidor | Conexão vulnerável a interceptação em produção | `src/config/ssl.js`: validação ligada por padrão, CA própria opcional (`DATABASE_SSL_CA_FILE`), desativação recusada em produção; aplicado ao pool, ao migrador e ao `db:verify` (o migrador não usava TLS) | `tests/unit/config.test.js` |
| 5 | No zod 4, `.default('false')` num schema com `transform` devolve a string `'false'`, que é verdadeira em JavaScript. Sem a variável `DATABASE_SSL` (Docker Compose e CI), a aplicação tentava TLS sem validação e não conectaria ao PostgreSQL desses ambientes | Compose e CI quebrados; TLS inseguro implícito | Padrões tipados (`default(false)`, `default(true)`) | `config.test.js`: padrões sem variáveis definidas |
| 6 | O segredo de sessão de exemplo de `docker/compose.env.example` era aceito em produção | Sessões assináveis por quem lê o repositório | Incluído na lista de segredos recusados | `config.test.js` |
| 7 | O servidor dos testes e2e usava o banco principal (`.env` sem `NODE_ENV=test`): sessões demonstrativas e contas de portal de teste eram criadas em `condosync` | Validação alterando o banco principal (dados isolados e removidos, mas fora da regra) | O `webServer` do Playwright migra e popula `condosync_teste` e sobe com `NODE_ENV=test`; o CI deixou de popular o banco principal | Execução completa do e2e descrita na seção 9 |
| 8 | Contraste abaixo de WCAG AA: cor de destaque do portal como texto (3,6:1), botão de destaque da landing (3,7:1), selo "Encerrada" (4,2:1), botões contornados secundários (4,4:1), rodapé do menu (4,2:1) e asterisco de obrigatório (4,1:1) | Leitura difícil para pessoas com baixa visão | Destaque `#0f766e` (5,2:1 no fundo do portal, 5,5:1 com branco), selo com a cor do texto, contornados `#4b5563`, rodapé mais opaco, asterisco com `--bs-danger-text-emphasis`. A identidade (verde-azulado) foi mantida | `tests/e2e/accessibility.spec.js` |
| 9 | Documentação desatualizada ou exagerada: "cookie único", "não há login de moradores", "voto secreto garantido no banco" | Afirmações incorretas no portfólio | `deploy.md`, `seguranca.md`, `decisoes-tecnicas.md`, READMEs e relatório final corrigidos; anonimato não é afirmado | Esta auditoria |

Hipóteses investigadas e descartadas: CPF gravado com e sem máscara criando duplicatas (a API normaliza o documento antes de gravar; 0 duplicatas normalizadas nos dados atuais); logotipo do condomínio com imagem de outro condomínio (`assertImagesBelong` já recusa).

## 2. Funcionalidades verificadas

| Área | Como | Situação |
| --- | --- | --- |
| CRUDs e relacionamentos (24 recursos, vínculos unidade–morador, empresa–colaborador, equipe, sala) | `crud.test.js`, `tenancy.test.js`, e2e do painel; 24 requisitos funcionais rastreados em `rastreabilidade.md` | Aprovado |
| Busca, filtros, ordenação (whitelist) e paginação | `crud.test.js`, `security.test.js` | Aprovado |
| Inativação e reativação, com bloqueio por dependências e conflito ao reativar | `crud.test.js` | Aprovado |
| Indicadores e gráficos | `system.test.js`, `tenancy.test.js`, e2e | Aprovado |
| Relatórios PDF (todos, sem parâmetros obrigatórios; enquete do próprio condomínio) | `system.test.js` | Aprovado |
| Integração painel ↔ portal (publicação, enquetes, votos, origem, sigilo) | `uploads-public.test.js`, `portal.test.js`, `portal-area.spec.js` | Aprovado |
| Gestão residencial, empresarial e mista (perfis, público elegível, termos) | `portal.test.js`, `demo.test.js`, `responsive.spec.js` (24 páginas em dois tipos) | Aprovado |
| Autenticação administrativa | `auth.test.js`, `security.test.js` | Aprovado |
| Autenticação comunitária (portal) | `portal.test.js`, `security.test.js`, `portal-area.spec.js` | Aprovado |
| Ambiente demonstrativo (admin e portal) | `demo.test.js`, e2e | Aprovado |
| Comparação com o TCC original | `requisitos.md` e `rastreabilidade.md` revisados: todos os RF têm implementação e teste | Estático |

## 3. Segurança

Testes controlados apenas contra o CondoSync, em aplicação de teste ligada a `condosync_teste`.

| Vetor | Evidência | Situação |
| --- | --- | --- |
| Acesso administrativo sem autenticação | `auth.test.js` (401 e redirecionamento) | Aprovado |
| Escalonamento de privilégios (administrador de condomínio promovendo a si mesmo, criando administradores, editando outro condomínio) | `security.test.js`, `tenancy.test.js` (403; papel inalterado no banco) | Aprovado |
| IDOR/BOLA | `tenancy.test.js` (leitura, alteração, inativação e relações cruzadas), `security.test.js` | Aprovado |
| SQL injection (busca, `sort`, filtros, ids, login do painel e do portal, busca pública) | `security.test.js`: 4 cargas em 7 pontos, nenhum 500, nenhum vazamento, tabela intacta; SQL sempre parametrizado (estático) | Aprovado |
| XSS | Nenhum `innerHTML`, `insertAdjacentHTML`, `eval` ou `new Function` no frontend (estático); SEO renderizado no servidor com escape (`uploads-public.test.js`); CSP sem `unsafe-inline` em scripts (`system.test.js`) | Aprovado |
| CSRF | Painel e portal: token sincronizado e verificação de origem (`auth.test.js`, `security.test.js`) | Aprovado |
| Campos não autorizados (mass assignment) | `strictObject`: `condominio_id`, `id`, `ativo`, `senha_hash`, `tipo`, `slug` recusados (`security.test.js`, `tenancy.test.js`) | Aprovado |
| Acesso cruzado entre condomínios | FKs compostas (23503 no banco), 403 na aplicação, sessão do portal presa ao próprio slug | Aprovado |
| Exposição de informações privadas | Portal público sem e-mails, documentos ou ids sensíveis; respostas do portal sem dados de outros moradores | Aprovado |
| Hashes, tokens e credenciais | Nenhuma resposta com `senha_hash`, hash scrypt, token de sessão ou `csrf_token` do banco; varredura de 225 arquivos publicáveis contra os segredos locais de desenvolvimento, padrões de chaves e o e-mail do proprietário: nenhuma ocorrência | Aprovado |
| Uploads inválidos | Conteúdo falso com extensão de imagem, SVG, GIF, finalidade inválida, 413 (`uploads-public.test.js`) | Aprovado |
| Path traversal | 11 caminhos codificados em `/media`, `/assets`, `/vendor`, `/blog/js`, `/admin/js` e arquivos do projeto: 400, 404 ou redirecionamento ao login, sem conteúdo (`security.test.js`) | Aprovado |
| Expiração e invalidação de sessões | Painel: expiração, logout, troca de senha; portal: expiração ociosa e absoluta, desativação da conta, nova senha (`security.test.js`, `portal.test.js`) | Aprovado |
| Fixação de sessão | Cookie forjado é apagado e um novo token é emitido no login; o token não aparece no corpo | Aprovado |
| Limitação de tentativas de login | Painel e portal: 5 falhas e depois 429 (`auth.test.js`, `security.test.js`) | Aprovado |
| Isolamento das sessões demonstrativas | `demo.test.js` (11) | Aprovado |
| Dependências vulneráveis | `npm audit` e `npm audit --omit=dev`: 0 vulnerabilidades | Aprovado |
| Teste de intrusão externo e independente | — | Não executado (fora do escopo autorizado) |

## 4. Integridade das votações

| Cenário | Garantia no banco | Garantia na aplicação | Teste | Situação |
| --- | --- | --- | --- | --- |
| Votos simultâneos da mesma pessoa | Índice único parcial `(enquete_id, eleitor_chave) where ativo` e `(enquete_id, usuario_id) where ativo` | 409 | 8 requisições simultâneas, 1 aceita | Aprovado |
| Votos em sessões ou dispositivos diferentes | Mesmos índices | 409 | `portal.test.js` | Aprovado |
| Pessoa inativa ou conta desativada | Não | Login recusado, sessões apagadas, perfis recalculados a cada voto | `portal.test.js` | Aprovado |
| Fora do período / rascunho / inativa | Não | 409 (futura, encerrada) ou 404, com a enquete bloqueada na transação | `portal.test.js`, `operations.test.js` | Aprovado |
| Outro condomínio | FK composta | 404; sessão não vale em outro slug | `portal.test.js` | Aprovado |
| Opção de outra enquete | FK `(condominio_id, enquete_id, opcao_id)` (23503) | 422 no portal e no painel | `portal.test.js` | Aprovado |
| Recadastro com o mesmo CPF | `eleitor_chave = doc:<dígitos>` | 409 | `portal.test.js` | Aprovado |
| CPF incluído ou corrigido depois do voto | Gatilho da migration 007 | Participação considera o documento atual | `portal.test.js` | Corrigido |
| CPF removido depois do voto, com recadastro sem CPF | Não há como reconhecer a pessoa | — | — | Limitação documentada |
| Anulação e novo voto | Só votos administrativos podem ser anulados (gatilho e regra); o índice só considera votos ativos | Anulação de voto do portal → 409; após anular um voto administrativo, a pessoa pode votar uma vez | `portal.test.js` | Aprovado (comportamento intencional, auditado) |
| Conflito portal × administração | Mesma chave e mesmo índice para as duas origens | 409 nas duas direções | `portal.test.js`, `operations.test.js` | Aprovado |
| Alterar ou apagar voto do portal | Gatilhos de `update` e de `delete`; o papel da aplicação não pode desativá-los | — | `portal.test.js` | Corrigido |
| Privacidade da escolha | **Não**: a linha do voto guarda `usuario_id` e `opcao_id` | Painel mostra "Voto secreto", histórico sem escolha, API pública e PDF só com totais | `portal.test.js`, `portal-area.spec.js` | Sigilo nas saídas: aprovado. Anonimato no banco: **não oferecido** |

**Não há anonimato absoluto.** Quem tem acesso ao banco ou a um backup consegue relacionar pessoa e escolha.

## 5. Banco de dados

| Item | Evidência | Situação |
| --- | --- | --- |
| Migrations 001–006 e checksums | `db:status` no banco principal: todas aplicadas, checksums conferem; nenhum arquivo aplicado foi alterado | Aprovado |
| Migration 007 | Aplicada em `condosync_teste` e num banco de teste descartável; ensaiada numa cópia restaurada do banco principal (47/47, contagens iguais antes e depois). Pendente no banco principal na data desta auditoria; aplicada em 25/12/2026 ([migration-007-principal.md](migration-007-principal.md)) | Aprovado |
| Instalação reprodutível em banco vazio | Banco novo: 6 migrations, `db:verify` 44/44, seed duas vezes (3 condomínios, depois 0); `pg_dump --schema-only` idêntico ao do banco principal; depois a 007 (47/47) | Aprovado |
| Integridade referencial e isolamento | FKs compostas verificadas pelo `db:verify`; teste de relação cruzada no banco (23503) | Aprovado |
| Índices e restrições | Índices únicos de votos, documentos e contas; collation natural | Aprovado |
| Privilégios | Migrador dono das tabelas; aplicação sem DDL, sem superusuário, sem dono, sem escrita em auditoria e migrations (após 007); privilégios idênticos entre banco novo e principal | Aprovado |
| Segurança dos backups | `.local/`, `*.dump`, `*.backup`, `backups/` no `.gitignore` e `.dockerignore`; recomendações de guarda em `deploy.md` | Estático |
| TLS com validação de certificado em produção | Seção 1, itens 4 e 5 | Corrigido (sem servidor TLS real disponível para teste de ponta a ponta) |

## 6. Interface e qualidade

| Item | Evidência | Situação |
| --- | --- | --- |
| Responsividade | `responsive.spec.js` (10 resoluções e redimensionamento contínuo) | Aprovado |
| Acessibilidade básica (rótulos, nomes acessíveis, `alt`, ids únicos, `lang`, `h1`) | `accessibility.spec.js` em 8 páginas públicas e do portal, dashboard, listagem e formulário, nos temas claro e escuro reais (preferência do sistema emulada) | Aprovado |
| Contraste WCAG AA | Mesmo teste; falhas corrigidas (seção 1, item 8). Logotipos são isentos pela WCAG | Corrigido |
| Navegação por teclado | Link "Pular para o conteúdo" no portal e no painel, ordem de foco no login, modal fecha com Esc, gaveta do menu fecha com Esc | Aprovado |
| Formulários e mensagens de erro | Validação com mensagens por campo, mensagem genérica no login, 409/422 com texto claro | Aprovado |
| Erros no console e recursos quebrados | Nenhum erro de console e nenhuma resposta ≥ 400 nas páginas auditadas | Aprovado |
| Estados vazios | Revisados nas listagens e no histórico do portal | Estático |
| Desempenho | Respostas locais entre 6 e 24 ms (mediana de 5 medições por página/endpoint, via 127.0.0.1); sem compressão e com `max-age=0` em arquivos de terceiros, a cargo do proxy em produção | Aprovado, com recomendação |
| Ausência de comentários | `check:comments`: 164 arquivos sem comentários | Aprovado |
| Auditoria com leitor de tela e ferramentas como axe/Lighthouse | — | Não executado (sem essas ferramentas instaladas; verificações próprias no lugar) |

## 7. Preparação para GitHub e hospedagem

| Item | Situação |
| --- | --- |
| `.gitignore`: `.env`, `.local/`, backups, `storage/`, PDF acadêmico, relatórios de teste, `.playwright-mcp/`, `docker/compose.env` | Aprovado (estático) |
| Arquivos publicáveis sem segredos nem dados pessoais | Aprovado (varredura da seção 3) |
| README em português e inglês | Atualizados |
| Documentação da API (OpenAPI 3.1 e `api.md`) | Aprovado (`system.test.js`) |
| Dockerfile e Docker Compose | Estático: imagem multiestágio, usuário não root, healthcheck, segredos obrigatórios. **Não executado**: Docker não está instalado nesta máquina |
| GitHub Actions | Estático; corrigido para não popular o banco principal. **Não executado**: o repositório não está no GitHub |
| Variáveis de produção | Validadas na inicialização; segredos de exemplo e TLS sem validação recusados (`config.test.js`) |
| HTTPS, armazenamento persistente e domínio | Documentados em `deploy.md` (proxy com TLS, `TRUST_PROXY`, cookies `__Host-`, volume de uploads, DNS); nada foi contratado nem publicado |
| Plano de commits | `commits-propostos.md` (revisado depois para 16 commits) |
| Portas | Aplicação 3001, e2e 3101, PostgreSQL local 5433 (mantidas) |

## 8. Arquivos modificados nesta auditoria

- Novos: `db/migrations/007_garantias_votacao.sql`, `src/config/ssl.js`, `tests/unit/config.test.js`, `tests/integration/security.test.js`, `tests/e2e/accessibility.spec.js`, `docs/auditoria-tecnica.md`.
- Código: `src/config/env.js`, `src/config/database.js`, `src/db/migrator.js`, `src/services/portalVoteService.js`, `scripts/db-verify.js`, `public/assets/css/blog.css`, `public/assets/css/tokens.css`, `public/assets/css/admin.css`, `public/admin/js/forms.js`, `public/blog/js/portal.js`.
- Testes e configuração: `tests/integration/portal.test.js`, `playwright.config.js`, `.github/workflows/ci.yml`, `.env.example`.
- Documentação: `README.md`, `README.en.md`, notas internas de desenvolvimento, `docs/deploy.md`, `docs/seguranca.md`, `docs/banco-de-dados.md`, `docs/portal-moradores.md`, `docs/decisoes-tecnicas.md`, `docs/testes.md`, `docs/relatorio-final.md`, `docs/commits-propostos.md`.

## 9. Testes executados

| Comando | Resultado real |
| --- | --- |
| `npm run lint` | Sem problemas |
| `npm run format:check` | Todos os arquivos conformes |
| `npm run check:comments` | 164 arquivos, nenhum comentário |
| `npm audit` / `npm audit --omit=dev` | 0 vulnerabilidades |
| `npm run test:unit` | 31/31 |
| `npm run test:integration` | 95/95 (inclui `security.test.js` 9/9 e `portal.test.js` 15/15) |
| `E2E_BROWSER_CHANNEL=chrome npm run test:e2e` | 36 aprovados, 2 ignorados de propósito (painel restrito ao desktop), 7,7 min, banco `condosync_teste` |
| `db:verify` em `condosync_teste` | 47/47 |
| `db:verify` no banco principal (leitura) | 43/47; as 4 falhas são as verificações que dependem da 007 pendente |
| Instalação do zero num banco de teste descartável | 6 migrations, 44/44, seed idempotente, schema idêntico ao principal; depois a 007, 47/47 |
| Ensaio da 007 numa cópia do banco principal | 47/47; votos, pessoas e condomínios iguais antes e depois |

## 10. Não executado

- Aplicar a migration 007 no banco principal: exigia autorização. Atualização de 25/12/2026: aplicada com autorização, `db:verify` 47/47 (ver [migration-007-principal.md](migration-007-principal.md)).
- Docker build e Docker Compose: Docker ausente na máquina.
- GitHub Actions: repositório não publicado.
- TLS de ponta a ponta com um PostgreSQL com certificado: não há servidor assim disponível; a configuração do driver foi testada.
- Teste de intrusão externo, leitor de tela, axe/Lighthouse, navegadores Firefox e Safari.
- Campo de senha interativo do `admin:create` em terminal real (TTY).

## 11. Limitações conhecidas

- Voto sigiloso nas saídas, mas não anônimo no banco.
- Pessoa recadastrada sem documento depois de remover o CPF não é reconhecida como a mesma.
- Sem recuperação de senha por e-mail e sem autenticação multifator.
- Rate limiting em memória, por instância.
- Sem compressão de respostas na aplicação.

## 12. Pendências para publicação

1. Autorizar e aplicar a migration 007 no banco principal (recomendado fazer backup antes, como na 005).
2. Autorizar `git init` e os commits do plano; publicar o repositório e verificar o workflow de CI.
3. Executar `docker compose up --build` numa máquina com Docker.
4. Para hospedagem: servidor ou serviço, domínio, proxy com TLS e compressão, backups externos e criptografados, volume persistente de uploads, `SESSION_SECRET` aleatório.

## 13. Parecer

O CondoSync está **pronto para publicação como projeto de portfólio no GitHub**: os testes de todas as camadas passaram, não há vulnerabilidades conhecidas nas dependências, não há segredos nem dados pessoais nos arquivos publicáveis, e os problemas encontrados nesta auditoria foram corrigidos e cobertos por testes.

Para **hospedagem pública**, a aplicação está tecnicamente preparada, mas depende das pendências acima. As principais são: aplicar a 007 no banco que for usado, validar o Docker e o CI num ambiente que os execute, e configurar o proxy com TLS e compressão. O sistema não deve ser apresentado como votação anônima. Ele oferece votação **única, definitiva e sigilosa nas saídas da aplicação**.
