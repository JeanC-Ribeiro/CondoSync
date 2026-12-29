# API REST

Base: `/api/v1`. A especificação completa (OpenAPI 3.1, gerada a partir das definições dos recursos) está em `/api/v1/openapi.json` e pode ser explorada em `/api/docs` (Swagger UI somente leitura: o envio de requisições está restrito a `GET`).

## Convenções

- JSON em UTF-8; corpo limitado a 256 kB (uploads usam `multipart/form-data`, até `UPLOAD_MAX_BYTES`).
- Sucesso: `{ "data": ... }`. Listagens: `{ "data": [...], "meta": { "page", "pageSize", "total", "totalPages" } }`.
- Erro: `{ "error": { "code", "message", "details": [{ "campo", "mensagem" }] } }`.
- Datas com horário em ISO 8601. Valores sem fuso (`2026-05-01T08:00`) são interpretados em `America/Sao_Paulo`; respostas em UTC.
- Campos `id`, `condominio_id`, `ativo`, autoria e datas de controle nunca são aceitos no corpo: os esquemas são `strictObject` e campos desconhecidos geram `400`.
- As respostas saem com `Cache-Control: no-store`, exceto a API pública de portais publicados (`public, max-age=60`) e os documentos `/health`, `/openapi.json` e `/demo`, que não definem cache.

| Status | Significado |
| --- | --- |
| 200 / 201 / 204 | Sucesso / criado / sem conteúdo |
| 400 | Validação (`validacao`) ou requisição malformada |
| 401 | Sem sessão válida (`nao_autenticado`) |
| 403 | Sem permissão, CSRF ou Origin inválidos, operação indisponível na demonstração |
| 404 | Inexistente **ou de outro condomínio** (`nao_encontrado`); rota inexistente (`rota_inexistente`) |
| 409 | Duplicidade, transição de status inválida, dependências ativas |
| 413 | Arquivo acima do limite |
| 422 | Regra de negócio ou referência inválida (`regra_violada`, `referencia_invalida`) |
| 429 | Limite de requisições ou cota da demonstração |

## Autenticação

1. `POST /auth/login` com `{ "email", "senha" }` define o cookie de sessão (HttpOnly, SameSite=Lax, Secure em produção) e devolve `csrfToken`.
2. Requisições que alteram estado (`POST`, `PUT`, `PATCH`, `DELETE`) enviam `X-CSRF-Token: <csrfToken>`; quando o navegador envia `Origin` (ou `Referer`), ele precisa ser a própria origem do servidor, `PUBLIC_URL` ou um item de `ALLOWED_ORIGINS`. Clientes que não enviam `Origin` continuam sujeitos ao token CSRF.
3. `GET /auth/me` devolve administrador, token CSRF, expiração e condomínios acessíveis.
4. `POST /auth/logout` encerra a sessão e responde `204`; `POST /auth/senha` troca a senha e encerra as demais sessões.

Um cliente só deve considerar a sessão encerrada ao receber `204` ou quando `GET /auth/me` responder `401` com o código `nao_autenticado`. Qualquer outra resposta, ou a falta dela, não confirma a saída.

Exceções ao token CSRF administrativo: `/auth/login`, `/demo/sessoes` (início e encerramento), `/demo/portal` e o prefixo `/portal/`. A verificação de Origin continua valendo para todas. O encerramento em `DELETE /demo/portal` e as escritas de `/portal/`, exceto o login, exigem o token da sessão do portal.

## Recursos do condomínio

Todos sob `/condominios/{condominioId}` e protegidos por `requireCondominioAccess`.

| Recurso | Caminho | Observações |
| --- | --- | --- |
| Usuários (todos os tipos) | `/usuarios` | Visão geral |
| Moradores, funcionários, colaboradores | `/moradores`, `/funcionarios`, `/colaboradores` | Escopos de `usuarios` com tipo fixo; `GET /:id/historico` |
| Zonas e setores | `/zonas` | `GET /:id/resumo` (unidades, equipes, pessoas, eventos, enquetes, alertas) |
| Unidades, residências, salas | `/unidades`, `/residencias`, `/salas` | Vínculo de moradores em `/:id/usuarios` |
| Empresas | `/empresas` | Colaboradores em `/:id/usuarios`, salas em `/:id/unidades` |
| Equipes | `/equipes` | Membros em `/:id/membros` |
| Visitas | `/visitas` | `POST /:id/saida`; filtro `presentes=true` |
| Prestadores | `/prestadores` | `GET /:id/atendimentos` |
| Serviços | `/servicos` | `prestador_ids` na criação/edição |
| Chamados | `/chamados` | `POST /:id/status`, `GET /:id/historico` |
| Agendamentos | `/agendamentos` | Vinculados a chamado |
| Alertas | `/alertas` | Prioridade e status |
| Notícias, eventos, enquetes | `/noticias`, `/eventos`, `/enquetes` | Votos em `/enquetes/:id/votos` |

Operações de cada recurso:

| Método | Caminho | Ação |
| --- | --- | --- |
| `GET` | `/recurso` | Lista com `page`, `pageSize` (≤ 100), `q`, `sort`, `order`, `ativo=ativos\|inativos\|todos` e filtros próprios |
| `POST` | `/recurso` | Cria |
| `GET` | `/recurso/{id}` | Detalha (inclui inativos) |
| `PATCH` | `/recurso/{id}` | Atualização parcial (ao menos um campo) |
| `PUT` | `/recurso/{id}` | Substituição completa |
| `DELETE` | `/recurso/{id}` | Inativa (exclusão lógica) |
| `POST` | `/recurso/{id}/reativar` | Reativa |

Vínculos: `GET` lista, `POST` cria e `DELETE /{childId}` inativa o vínculo.

### Votos de enquete

`POST /enquetes/{id}/votos` com `{ "usuario_id", "opcao_id" }` registra um voto presencial **em nome do eleitor**, feito pela administração (por exemplo, em assembleia). As regras são:

- a enquete está publicada e dentro do período;
- a pessoa está ativa e tem vínculo de morador ou de colaborador compatível com o `publico_elegivel` da enquete;
- a opção pertence à própria enquete;
- há um único voto ativo por eleitor (mesma pessoa ou mesmo documento), somando votos do portal e da administração.

`GET /enquetes/{id}/votos` lista os votos com `origem`. Nos votos do portal, a opção vem `null`, porque o voto é secreto. `DELETE /enquetes/{id}/votos/{votoId}` anula apenas votos administrativos; para votos do portal, que são definitivos, responde 409.

### Acesso ao portal

`GET`, `POST` e `DELETE /{moradores|colaboradores|usuarios}/{id}/portal` consultam, habilitam (gerando uma senha temporária exibida uma única vez) e desativam o acesso da pessoa ao portal. Ver [portal-moradores.md](portal-moradores.md).

### Status de chamado

`POST /chamados/{id}/status` com `{ "status", "observacao" }`. Transições: `aberto → em_andamento | resolvido | cancelado`; `em_andamento → aberto | resolvido | cancelado`; `resolvido → aberto`; `cancelado` é final. Resolver ou cancelar preenche `fechado_em`; cancelar também cancela agendamentos pendentes.

## Painel, gráficos e relatórios

| Caminho | Conteúdo |
| --- | --- |
| `GET /condominios/{id}/dashboard` | Indicadores do período, registros recentes e séries de todos os gráficos do painel |
| `GET /condominios/{id}/graficos/{nome}` | `visitas-semana`, `chamados-status`, `servicos-agendados`, `servicos-solicitados`, `atividades-setor`, `ocupacao`, `enquete` (`enquete_id`); período por `periodo_de`/`periodo_ate` |
| `GET /condominios/{id}/relatorios` | Lista dos relatórios |
| `GET /condominios/{id}/relatorios/{nome}.pdf` | `visitas-por-unidade`, `agenda-semanal`, `atividades-administrativas`, `enquete-resultados`, `moradores-por-unidade`, `empresas`, `chamados-periodo`, `servicos-realizados`, `ocupacao-unidades` |
| `GET /condominios/{id}/auditoria` | Registro de ações administrativas |

## Arquivos

`POST /condominios/{id}/arquivos` (`multipart/form-data`, campos `finalidade` e `arquivo`). Finalidades: `logo`, `capa`, `noticia`, `evento`, `empresa` (públicas) e `foto` (privada). A resposta traz `id` e `url` (`/media/{id}`), usados nos campos `*_arquivo_id` dos recursos.

## Plataforma

| Caminho | Acesso |
| --- | --- |
| `GET /condominios` | Condomínios acessíveis ao administrador |
| `POST /condominios`, `DELETE /condominios/{id}`, `POST /condominios/{id}/reativar` | Somente administrador geral |
| `GET/PATCH /condominios/{id}` | Dados e configurações do portal (o slug só é alterado pelo administrador geral) |
| `/administradores` | CRUD de administradores (somente administrador geral) |

## Referências

`GET /referencias` (tipos e enumerações usados nos formulários) e os equivalentes da API original: `GET /tipos_usuario`, `/tipos_zona`, `/status_chamado` e `/{...}/{id}`.

## API pública (somente leitura, sem autenticação)

`/publico/condominios`, `/publico/condominios/{slug}`, `/sobre`, `/noticias` e `/noticias/{slug}`, `/eventos` e `/eventos/{slug}`, `/enquetes` e `/enquetes/{id}`. Retorna apenas conteúdo publicado e público de portais publicados; nunca dados pessoais de moradores, funcionários ou administradores.

## Portal de moradores e colaboradores

Os endpoints ficam em `/api/v1/portal/{slug}` e usam o cookie `condosync_portal_sid`. As escritas exigem `X-CSRF-Token` com o token da sessão do portal.

| Caminho | Ação |
| --- | --- |
| `POST /login` | Entra com e-mail e senha (rate limit por IP e por conta) |
| `POST /logout` | Encerra a sessão (`204`) |
| `GET /sessao` | Conta, perfis, condomínio e token CSRF (`data: null` sem sessão) |
| `POST /senha` | Troca a própria senha (`senha_atual`, `nova_senha`) |
| `GET /participacoes` | Histórico de participação, sem a opção escolhida |
| `GET /enquetes/{id}/participacao` | Elegibilidade, situação e se a pessoa já votou |
| `POST /enquetes/{id}/votos` | Voto definitivo `{ "opcao_id" }` (201; 409 se já votou ou se a enquete está fora do período; 403 se a pessoa não é elegível) |

A sessão do portal não autentica nenhuma rota administrativa.

## Demonstração

| Caminho | Ação |
| --- | --- |
| `GET /demo` | Configuração e limites |
| `POST /demo/sessoes` | Cria sessão demonstrativa isolada (define o cookie) |
| `GET /demo/status` | Expiração e uso das cotas |
| `POST /demo/restaurar` | Recria os dados iniciais da sessão |
| `DELETE /demo/sessoes` | Encerra e apaga os dados da sessão (`204`) |
| `POST /demo/portal` | `{ slug, perfil }`: entra no portal da cópia demonstrativa como morador ou colaborador fictício |
| `DELETE /demo/portal` | Encerra a demonstração do portal (`204`) |

## Saúde

`GET /api/v1/health` e `GET /healthz` verificam o processo e a conexão com o banco.
