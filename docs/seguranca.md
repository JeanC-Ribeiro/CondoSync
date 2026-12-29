# Segurança

Controles implementados, onde estão e como são verificados. Este documento descreve o que existe no código; não é um relatório de auditoria externa nem de teste de intrusão.

## Autenticação e sessões

- Senhas de administradores com **scrypt** (`node:crypto`, N=32768, r=8, p=1, sal aleatório de 16 bytes). Política: 10 a 128 caracteres com letras e números. O hash nunca é retornado pela API (verificado em `auth.test.js` e na especificação OpenAPI).
- Login com mensagem idêntica para e-mail inexistente, senha errada e conta inativa; quando o e-mail não existe, uma verificação scrypt fictícia é executada para reduzir diferenças de tempo.
- Sessões no PostgreSQL: token aleatório de 32 bytes no cookie; no banco fica apenas o **HMAC-SHA256** do token (chave `SESSION_SECRET`). Expiração por inatividade (`SESSION_IDLE_MINUTES`, padrão 120) e absoluta (`SESSION_ABSOLUTE_HOURS`, padrão 12).
- Cookie `HttpOnly`, `SameSite=Lax`, `Path=/`; em produção `Secure` e prefixo `__Host-`.
- Logout, troca de senha (encerra as demais sessões) e inativação de administrador (encerra todas) removem sessões.
- `SESSION_SECRET` precisa ter ao menos 32 caracteres e o valor de exemplo é recusado em produção.

### Encerramento de sessão

O painel e os portais seguem as mesmas regras:

- A interface só conclui a saída quando o servidor responde `204` ou informa que não existe mais sessão.
- Em erro 500, falha de rede ou resposta inesperada, a sessão é consultada no servidor. Se ela já terminou, a saída é concluída; se não for possível confirmar, a interface avisa que a conta pode continuar conectada e permite repetir.
- Se outra aba tiver iniciado uma nova sessão, da mesma conta ou de outra, ela é mantida. A comparação usa o token CSRF, que é único por sessão, e só um novo pedido encerra a sessão atual.
- Enquanto o encerramento está em andamento, os botões ficam desabilitados e novos cliques não geram outra requisição.
- Cookies e armazenamento do navegador não são apagados indiscriminadamente, porque as sessões do painel e do portal são independentes.

### Portal de moradores e colaboradores

- As contas (`portal_contas`) são criadas apenas pela administração, a partir de pessoas com vínculo ativo; não há cadastro público. A senha temporária usa `crypto.randomInt`, é exibida uma única vez e precisa ser trocada no primeiro acesso.
- As sessões ficam em `portal_sessoes`, separadas das administrativas, com cookie próprio (`condosync_portal_sid`, `__Host-` em produção), token guardado como HMAC com prefixo de domínio, as mesmas expirações e CSRF próprio.
- Cada sessão é vinculada ao slug do condomínio e é ignorada em outros portais. Ela nunca autentica rotas administrativas.
- Desativar o acesso, gerar nova senha ou inativar a pessoa encerra as sessões do portal.
- O voto é validado inteiramente no servidor e garantido no banco: índice único por `eleitor_chave`, gatilho que impede alterar votos do portal e transação com bloqueio da enquete. O sigilo é mantido em todas as saídas. Ver [portal-moradores.md](portal-moradores.md).

## CSRF e origem

- Token sincronizado por sessão, enviado em `X-CSRF-Token` e comparado em tempo constante nos métodos que alteram estado. As exceções são os logins, o início das demonstrações e o encerramento da demonstração do painel (`DELETE /demo/sessoes`), protegidos pela verificação de origem e por `SameSite=Lax`.
- Verificação de `Origin`/`Referer`: quando presentes, devem ser a própria origem, `PUBLIC_URL` ou `ALLOWED_ORIGINS`.
- `SameSite=Lax` como camada adicional.

## Autorização e isolamento

- Perfis: administrador geral (`plataforma`) e administrador de condomínio. Criação e inativação de condomínios, alteração de slug e gestão de administradores exigem o perfil geral.
- `requireCondominioAccess` verifica, **em toda requisição**, o vínculo do administrador com o condomínio da URL. Condomínio sem vínculo: 403 para administradores de condomínio; condomínios demonstrativos são invisíveis (404) até para o administrador geral.
- Consultas sempre filtram por `condominio_id`; um ID de outro condomínio retorna 404 (sem revelar existência).
- Referências recebidas no corpo são validadas no mesmo condomínio, ativas e do tipo esperado; o banco reforça com **chaves estrangeiras compostas**.
- Condomínio inativo bloqueia escrita.
- Testes: `tenancy.test.js` (IDOR em leitura e escrita, relações cruzadas, busca, gráficos, dashboard, relatórios, arquivos) e `demo.test.js`.

## Validação de entrada

- zod `strictObject` em todos os corpos: campos não previstos (incluindo `id`, `condominio_id`, `ativo`) são rejeitados — proteção contra mass assignment.
- Textos normalizados (trim, remoção de caracteres de controle) e com tamanho máximo; CPF/CNPJ com dígitos verificadores; e-mail, telefone, CEP, datas e enumerações validados.
- Ordenação e colunas apenas por whitelist; SQL sempre parametrizado; `q` é tratado como texto literal em `ILIKE` (curingas escapados).
- Corpo JSON limitado a 256 kB.

## Uploads

- Apenas JPEG, PNG e WebP: tipo MIME e extensão são conferidos, mas a decisão final é do **conteúdo real** lido pelo sharp (um arquivo PHP renomeado para `.png` é rejeitado). SVG e GIF não são aceitos.
- Limite de tamanho (`UPLOAD_MAX_BYTES`, padrão 3 MB → `413`), limite de pixels de entrada, um arquivo por requisição.
- Toda imagem é rotacionada pelo EXIF, redimensionada e **regravada em WebP** — metadados e conteúdo extra são descartados.
- Nomes de arquivo são UUIDs gerados pelo servidor; não há caminho controlado pelo usuário.
- Imagens privadas (fotos de pessoas) só são entregues a administradores com acesso ao condomínio; respostas de mídia incluem `X-Content-Type-Options: nosniff`.

## Cabeçalhos e frontend

- helmet com **CSP estrita**: `default-src 'self'`, `script-src 'self'` (sem scripts inline), `style-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`. A página `/api/docs` permite estilos inline por exigência do Swagger UI.
- `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restritiva, `X-Content-Type-Options`, HSTS em produção, `X-Powered-By` desativado.
- Bibliotecas de frontend servidas localmente (sem CDN).
- O DOM é construído com `textContent`; dados do usuário nunca são inseridos com `innerHTML`. Metadados do portal são escapados no servidor (testado com nome contendo `<script>`).
- Redirecionamento pós-login só aceita caminhos internos de `/admin`.

## Cache de respostas privadas

| Resposta | `Cache-Control` |
| --- | --- |
| API (`/api/v1`), por padrão, inclusive erros e respostas de escrita | `no-store` |
| Relatórios em PDF, imagens privadas ou de demonstração e pré-visualização de portal na API pública | `private, no-store` |
| Painel, login do painel, seções privadas do portal, pré-visualização e qualquer página do portal com sessão ativa | `no-store` |
| Demais páginas HTML | `no-cache` |
| API pública de portais publicados | `public, max-age=60` |
| Imagens públicas | `public, max-age=86400` |
| `/sitemap.xml` | `public, max-age=3600` |
| `/api/v1/health`, `/api/v1/openapi.json` e `/api/v1/demo` | Não definido (documentos públicos) |

A regra padrão fica em `src/app.js`: uma rota nova da API é privada até que defina outra política.

O `no-store` não garante, sozinho, que o navegador deixe de restaurar uma página pelo cache de navegação (bfcache). Por isso, o painel e os portais com sessão ou em pré-visualização ocultam o documento ao sair da página (`pagehide`) e o recarregam quando ele é restaurado (`pageshow`). Sem rede, a recarga falha e o conteúdo anterior não é exibido. Páginas públicas de visitantes sem sessão continuam sendo restauradas normalmente.

## Limites de requisição

| Limite | Janela | Padrão |
| --- | --- | --- |
| API autenticada | 15 min | 900 por IP |
| API pública | 15 min | 600 por IP |
| Login por IP | 15 min | 30 |
| Login por conta (IP + e-mail, falhas) | 15 min | 5 |
| Login do portal por IP | 15 min | 30 |
| Login do portal por conta (slug + e-mail, falhas) | 15 min | 5 |
| Votos pelo portal | 15 min | 120 por IP |
| Início de demonstração | 60 min | 6 por IP |
| Uploads | 60 min | 60 |
| Relatórios PDF | 15 min | 60 |

`RATE_LIMIT_MULTIPLIER` multiplica esses valores apenas fora de produção (usado nos testes end-to-end); em produção qualquer valor diferente de 1 impede a inicialização.

## Ambiente demonstrativo

- Cada visitante recebe administrador e condomínios próprios, com e-mail aleatório em domínio `.invalid` e senha aleatória descartada; não há credenciais fixas.
- Cotas por sessão (novos registros, uploads e bytes), limite de sessões ativas simultâneas e expiração absoluta.
- Troca de senha e criação de condomínios são bloqueadas; condomínios demonstrativos não aparecem na plataforma, no portal público nem no sitemap.
- O IP de origem é guardado apenas como HMAC.

## Dados, logs e segredos

- Logs estruturados em JSON com método, caminho e mensagem de erro; não registram corpo, cookies, tokens, senhas nem query string.
- `.env` fica fora do controle de versão; `.env.example` contém apenas valores de exemplo. Credenciais de banco são geradas pelo `db:setup`.
- A aplicação roda com um papel PostgreSQL sem DDL; migrations usam outro papel. O papel da aplicação não altera nem apaga a trilha de auditoria (migration 007).
- Conexão TLS com o PostgreSQL (`DATABASE_SSL=true`) valida o certificado do servidor por padrão (`DATABASE_SSL_REJECT_UNAUTHORIZED=true`, CA própria opcional em `DATABASE_SSL_CA_FILE`). Desativar a validação é recusado em produção, assim como os segredos de sessão de exemplo.
- Exclusão lógica preserva histórico e auditoria das ações administrativas (`auditoria`).
- Todos os dados de exemplo são fictícios.

## Limitações e próximos passos

- Não há autenticação multifator nem recuperação de senha por e-mail (não há serviço de e-mail integrado).
- Rate limiting em memória do processo: com várias instâncias, cada uma conta separadamente.
- Não há sincronização entre abas: depois do logout, outra aba já aberta e visível mantém os dados carregados até a próxima ação ou recarga. As requisições dela são recusadas pelo servidor.
- A proteção de páginas restauradas depende de JavaScript e dos eventos do navegador, e foi testada somente no Chrome. Ela não alcança capturas de tela, arquivos baixados nem um dispositivo comprometido.
- Uma imagem marcada como pública é entregue a quem tiver o endereço dela, mesmo antes da publicação do portal, e pode permanecer em cache por até um dia. Imagens de demonstração e fotos de pessoas não seguem essa regra.
- Requisições recusadas antes de chegar à API, como as de JSON malformado, não recebem `no-store`; a resposta contém apenas a mensagem de erro.
- Antivírus e varredura de conteúdo de imagens não estão integrados; a mitigação é o reprocessamento completo para WebP.
- Melhoria futura: exigir o token CSRF também em `DELETE /demo/sessoes`. Hoje a rota depende da verificação de origem e de `SameSite=Lax`, e só encerra a demonstração do próprio visitante.
- Não foi realizada auditoria de segurança independente. A auditoria técnica interna (testes controlados, somente contra o CondoSync) está em [auditoria-tecnica.md](auditoria-tecnica.md).
- O voto é sigiloso nas saídas da aplicação, mas não anônimo no banco (ver [portal-moradores.md](portal-moradores.md#sigilo)).
