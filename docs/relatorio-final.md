# Relatório final

Estado do CondoSync ao fim do desenvolvimento (24/12/2026). Os números abaixo vêm de execuções reais neste ambiente (Windows 11, Node.js 20.15.1, PostgreSQL 18 em cluster local do projeto, Chrome instalado no sistema para os testes e2e). O que não pôde ser executado está indicado explicitamente.

> **Atualização de 29/12/2026**: após a conclusão da etapa descrita neste relatório, o CondoSync foi implantado com sucesso em https://condosync.jeancr.dev/. O ambiente em uso está descrito em [deploy.md](deploy.md#ambiente-de-produção-atual). O restante do documento preserva o registro histórico da etapa original.

## Resultado das verificações

| Verificação | Comando | Resultado |
| --- | --- | --- |
| Lint | `npm run lint` | Sem erros nem avisos |
| Formatação | `npm run format:check` | Todos os arquivos conformes |
| Ausência de comentários | `npm run check:comments` | 167 arquivos de código analisados, nenhum comentário ou marcador |
| Estrutura do banco | `npm run db:verify` | 47/47 nos bancos de teste e no banco de desenvolvimento (migration 007 aplicada em 25/12/2026, com autorização) |
| Testes unitários | `npm run test:unit` | 35/35 aprovados |
| Testes de integração | `npm run test:integration` | 106/106 aprovados (banco `condosync_teste`) |
| Testes end-to-end | `npm run test:e2e` com `E2E_BROWSER_CHANNEL=chrome` | 36 aprovados, 2 ignorados de propósito, no banco `condosync_teste` (desktop e mobile, 10 resoluções de 320×568 a 2560×1440, redimensionamento contínuo, área exclusiva do portal, acessibilidade e capturas) |

Verificações manuais no navegador (Playwright via MCP) durante o desenvolvimento: todas as 24 páginas do painel sem erros de console numa sessão demonstrativa; formulários com mensagens de validação; modais de detalhe com vínculos, histórico e votos; layout em 360 px sem rolagem horizontal, no tema escuro; rotas do portal (notícias, notícia, eventos, enquetes com gráfico, sobre, 404); conteúdo do PDF de visitas por unidade conferido (4 páginas, documentos mascarados).

## Critérios de conclusão

| Critério | Situação |
| --- | --- |
| Servidor sobe e responde | Atendido (`/api/v1/health` com banco `ok`) |
| Migrations e seeds consistentes | Atendido: 7 migrations com checksum, todas aplicadas em todos os bancos; instalação do zero reprodutível; seeds idempotentes; `db:verify` 47/47 |
| API e autenticação funcionais | Atendido: 123 caminhos documentados em OpenAPI 3.1; `auth.test.js`, `portal.test.js` |
| Isolamento entre condomínios validado | Atendido: `tenancy.test.js` (13), `demo.test.js` (11) e `portal.test.js` (10); FKs compostas no banco |
| Portal de moradores e votação segura | Atendido: contas habilitadas pela administração, sessões próprias, voto único e definitivo garantido no banco, escolha sigilosa nas saídas da aplicação (não anônima no banco), concorrência testada (8 requisições simultâneas, 1 aceita), demonstração isolada; ver [portal-moradores.md](portal-moradores.md) |
| Módulos originais das quatro equipes + empresarial | Atendido (ver [rastreabilidade](rastreabilidade.md)) |
| Frontend administrativo e portal integrados à API | Atendido |
| Imagens, gráficos e PDFs reais | Atendido: uploads WebP, 7 gráficos, 9 relatórios PDF |
| Ambiente demonstrativo isolado | Atendido |
| Responsivo e com temas | Atendido: `responsive.spec.js` em 10 resoluções e redimensionamento contínuo; capturas revisadas em desktop, tablet e smartphone; tema claro/escuro/sistema persistido |
| Testes aprovados | Atendido (35 + 106 + 68, 2 e2e ignorados de propósito) |
| Código sem comentários | Atendido (`check:comments`, também na CI) |
| Documentação completa | Atendido: README bilíngue e 13 documentos em `docs/`, incluindo a [auditoria técnica](auditoria-tecnica.md) |

## Não executado ou não verificado

- **HTTPS do Compose**: a pilha (banco, preparação e aplicação) e o procedimento de backup e restauração são executados no job `compose` da CI. O perfil `proxy` (Caddy com certificado automático) foi validado só na configuração, porque depende de um domínio real.
- **Navegadores**: os testes e2e rodaram no Chrome do sistema. Firefox, Safari e o Chromium do Playwright não foram testados (o Chromium do Playwright não estava instalado e não foi baixado).
- **Acessibilidade**: há HTML semântico, rótulos de formulário, `aria-*` em controles, foco visível e contraste definido nos dois temas, mas **nenhuma auditoria automatizada** (axe, Lighthouse) foi executada.
- **Desempenho e carga**: não medidos.
- **Segurança**: os controles estão descritos em [seguranca.md](seguranca.md) e cobertos por testes; não houve auditoria independente nem teste de intrusão.

## Limitações conhecidas

- Sem recuperação de senha por e-mail e sem autenticação multifator, no painel e no portal. No portal, a administração gera uma nova senha temporária.
- O sigilo do voto vale para as saídas da aplicação. No banco, o voto ainda guarda `usuario_id` e `opcao_id` (necessários para impedir duplicidade e para a integridade referencial), de modo que quem tem acesso direto ao banco consegue relacionar pessoa e escolha. Um voto anônimo no banco exigiria separar o registro de participação do registro de escolha, o que não foi feito.
- Votos administrativos antigos sem documento contam como eleitor `usr:<id>`: um recadastro sem CPF não é reconhecido como a mesma pessoa.
- Rate limiting em memória, por instância.
- Armazenamento de arquivos em disco local ou no PostgreSQL; sem armazenamento em nuvem.

## Ambiente de desenvolvimento

- O PostgreSQL global (porta 5432) **não foi alterado**: não havia credenciais e as restrições proibiam modificá-lo. Foi criado um cluster exclusivo do projeto em `.local/pgdata` (porta 5433) com superusuário local próprio; papéis `condosync_migrator`/`condosync_app` e bancos `condosync`/`condosync_teste`.
- `.env`, `.local/` (senhas locais, cluster, logs), `storage/` e o PDF acadêmico ficam fora do versionamento.
- Nenhum outro projeto, banco ou credencial local foi acessado ou modificado. A API do professor não foi acessada.

## Pendências que dependem de autorização

1. **Versionamento**: repositório Git criado em 25/12/2026 com os 16 commits de [commits-propostos.md](commits-propostos.md), seguidos de commits de correção de compatibilidade e metadados.
2. **Publicação**: repositório no GitHub em https://github.com/JeanC-Ribeiro/CondoSync, com a CI aprovada; o **deploy** não foi realizado nesta etapa (ver a atualização de 29/12/2026 no início do documento).
3. **Licença**: `LICENSE` (MIT) com o titular "Jean Ribeiro and CondoSync contributors", confirmado pelo proprietário; os créditos do trabalho coletivo original ficam na seção Autoria do README.
4. **README**: a reconstrução é atribuída a Jean Ribeiro; a seção de origem descreve o trabalho coletivo da turma sem nomear os demais integrantes.
