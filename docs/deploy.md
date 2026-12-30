# Deploy e configuração

O CondoSync está hospedado em https://condosync.jeancr.dev/. A seção [Ambiente de produção atual](#ambiente-de-produção-atual) descreve essa instalação. As demais são um guia genérico para executar o projeto localmente, em containers ou em outro servidor: os comandos, domínios e valores delas são exemplos, não a configuração do servidor em uso.

## Ambiente de produção atual

| Aspecto | Implementação |
| --- | --- |
| Servidor | VPS Hostinger com Ubuntu 24.04 LTS |
| Aplicação e banco | Node.js e PostgreSQL em contêineres, com Docker Compose |
| Proxy reverso | Caddy instalado diretamente na VPS, como serviço do systemd |
| HTTPS | Certificados emitidos e renovados automaticamente pelo Caddy |
| Acesso administrativo | SSH com autenticação por chave |
| Rede | Firewall no servidor; aplicação e banco não ficam expostos diretamente à internet |
| Backup | Rotina diária automatizada, com retenção diária e semanal e execução monitorada por heartbeat no Better Stack |
| Cópia externa dos backups | Criptografada, feita manualmente |
| Recuperação | Restauração do banco testada, com 47 de 47 verificações do `db:verify` aprovadas |
| Disponibilidade da aplicação | Monitoramento externo pelo Better Stack a cada três minutos, com envio de notificações por e-mail testado |

```
internet ──HTTPS──► Caddy (serviço do systemd na VPS)
                      │
                      ▼
                    Docker Compose
                      app (Node.js) ──► db (PostgreSQL, sem porta publicada)
```

- O serviço `proxy` do `docker-compose.yml` **não é usado** nesse ambiente. Ele é uma alternativa para quem prefere executar também o Caddy em contêiner; os dois não devem ser ativados juntos, porque disputariam as portas 80 e 443.
- O `docker/Caddyfile` do repositório atende a esse perfil opcional e não representa a configuração do Caddy instalado na VPS.
- O deploy é uma etapa separada da CI: o workflow valida o código e não publica no servidor.
- Endereço IP, credenciais e configurações internas do servidor não são documentados neste repositório.

### Versão implantada

Em 30/12/2026, a versão em produção é o commit `8c06cc47ffe2c7f57b692cc7f58eb5f46e0bc5f5`, aprovado na [execução 52648203637](https://github.com/JeanC-Ribeiro/CondoSync/actions/runs/52648203637) da CI. Ela inclui as correções de logout, sessão e cache. A `main` pode ter commits posteriores só de documentação, que não exigem um novo deploy.

O deploy substituiu somente o contêiner da aplicação. O PostgreSQL e o serviço `setup` foram preservados e nenhuma migration foi executada. Conferências:

| Conferência | Resultado |
| --- | --- |
| Backup anterior ao deploy | 6 de 6 checksums aprovados e heartbeat recebido |
| Imagem candidata | 182 arquivos conferidos |
| Banco de dados | 47 de 47 verificações do `db:verify` |
| Arquivos da correção | 7 de 7 conferidos em produção |
| Páginas públicas e HTTPS | 6 páginas com HTTP 200 e HTTPS operacional |
| Cabeçalhos de cache | Corretos |
| Logout e navegação | Testes manuais aprovados |
| Disponibilidade | Monitor do Better Stack normal após o deploy |

## Variáveis de ambiente

Validadas na inicialização (`src/config/env.js`); valores inválidos impedem o servidor de subir. Em desenvolvimento são lidas de `.env` (ignorado pelo Git); `CONDOSYNC_SKIP_DOTENV=1` desativa a leitura do arquivo.

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test` ou `production` |
| `PORT` / `HOST` | `3001` / `127.0.0.1` | Endereço de escuta (`0.0.0.0` em containers) |
| `TRUST_PROXY` | `0` | Saltos de proxy confiáveis (ex.: `1` atrás de um proxy reverso) — afeta IP do rate limit e `Secure` |
| `PUBLIC_URL` | `http://localhost:3001` | URL pública, usada em SEO, sitemap e verificação de origem |
| `ADMIN_URL` | `http://localhost:3001/admin` | URL do painel |
| `ALLOWED_ORIGINS` | localhost | Origens aceitas em requisições que alteram estado (separadas por vírgula) |
| `DATABASE_URL` | — | Conexão do papel `condosync_app` (obrigatória) |
| `MIGRATION_DATABASE_URL` | `DATABASE_URL` | Conexão do papel `condosync_migrator`, usada só por `db:migrate`, `db:verify` e testes. O servidor não precisa dela: não a defina no ambiente da aplicação |
| `TEST_DATABASE_URL` / `TEST_MIGRATION_DATABASE_URL` | — | Banco de testes (obrigatório com `NODE_ENV=test`) |
| `DATABASE_SSL` / `DATABASE_POOL_MAX` | `false` / `10` | TLS com o PostgreSQL e tamanho do pool |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | `true` | Valida o certificado do servidor PostgreSQL; `false` é recusado em produção |
| `DATABASE_SSL_CA_FILE` | — | Caminho de um certificado de autoridade (PEM) próprio do provedor, quando ele não for reconhecido pelo Node.js |
| `SESSION_SECRET` | — | Chave HMAC das sessões, ≥ 32 caracteres (obrigatória) |
| `SESSION_IDLE_MINUTES` / `SESSION_ABSOLUTE_HOURS` | `120` / `12` | Expiração de sessão |
| `STORAGE_DRIVER` | `local` | `local` (disco) ou `database` (PostgreSQL) |
| `STORAGE_LOCAL_DIR` | `storage/uploads` | Pasta dos uploads com driver local |
| `UPLOAD_MAX_BYTES` | `3145728` | Tamanho máximo por arquivo |
| `DEMO_ENABLED` | `true` | Habilita o ambiente demonstrativo |
| `DEMO_SESSION_MINUTES` | `120` | Duração de cada sessão demonstrativa |
| `DEMO_MAX_ACTIVE_SESSIONS` | `60` | Sessões demonstrativas simultâneas |
| `DEMO_MAX_CREATIONS` / `DEMO_MAX_UPLOADS` / `DEMO_MAX_UPLOAD_BYTES` | `150` / `12` / `15728640` | Cotas por sessão |
| `DEMO_CLEANUP_INTERVAL_MINUTES` | `10` | Intervalo da limpeza automática |
| `RATE_LIMIT_MULTIPLIER` | `1` | Multiplicador dos limites; somente fora de produção |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error`, `silent` |

## Banco de dados

```bash
PG_ADMIN_URL=postgres://ADMIN:SENHA@HOST:5432/postgres npm run db:setup -- --write-env
npm run db:migrate
npm run db:verify
npm run db:seed          # opcional: condomínios fictícios de exemplo
npm run admin:create -- --email admin@exemplo.com --nome "Administrador" --papel plataforma
```

- `db:setup` é idempotente: cria papéis e bancos que faltam e reaplica privilégios. As senhas podem ser fornecidas por `CONDOSYNC_MIGRATOR_PASSWORD` e `CONDOSYNC_APP_PASSWORD`; caso contrário, são geradas. `--write-env` grava o `.env` apenas quando ambos os papéis foram criados agora.
- Migrations nunca rodam automaticamente ao iniciar o servidor; execute `db:migrate` em cada deploy.
- `admin:create` pede a senha sem eco no terminal; em execução não interativa usa `ADMIN_PASSWORD` ou `--gerar-senha` (exibida uma única vez). `admin:password` redefine a senha de uma conta existente e `admin:list` lista as contas sem expor segredos. Detalhes em [acesso-administrativo.md](acesso-administrativo.md).

### Portas locais e convivência com outros projetos

| Uso | Porta |
| --- | --- |
| Servidor de desenvolvimento (`npm run dev`) | 3001 (`PORT`) |
| Servidor dos testes e2e (Playwright) | 3101 (`E2E_PORT`) |
| PostgreSQL do cluster local | 5433 |

A porta 3000 fica livre para outros projetos locais. O Playwright não reaproveita servidores já em execução (`reuseExistingServer: false`): se a porta 3101 estiver ocupada, o teste falha em vez de usar outra aplicação. Ao mudar `PORT`, atualize também `PUBLIC_URL`, `ADMIN_URL` e `ALLOWED_ORIGINS`, porque a verificação de origem das requisições com escrita depende deles.

Cookies em `localhost` não são separados por porta. Por isso os cookies têm nomes próprios: `condosync_sid` (painel) e `condosync_portal_sid` (área de moradores e colaboradores) em desenvolvimento, `__Host-condosync_sid` e `__Host-condosync_portal_sid` em produção. São os únicos cookies do CondoSync; os tokens CSRF trafegam no cabeçalho `X-CSRF-Token`. Preferências de interface (tema, condomínio selecionado e menu) ficam no `localStorage` com prefixo `condosync-`, que é isolado por origem (inclui a porta). Ao trocar de porta, essas preferências recomeçam.

### Cluster local isolado (desenvolvimento)

Quando não houver credenciais de um servidor PostgreSQL existente, `npm run local-db:start` inicializa e sobe um cluster exclusivo do projeto em `.local/pgdata` (porta 5433), usando os binários do PostgreSQL instalados, sem alterar serviços ou configurações globais. `local-db:stop` e `local-db:status` controlam o cluster.

## Docker Compose

```bash
cp docker/compose.env.example docker/compose.env
# preencha docker/compose.env antes de continuar
docker compose --env-file docker/compose.env up --build
```

Serviços:

1. `db` — PostgreSQL 16 com volume `db-data`; o superusuário do container (`condosync_bootstrap`) é usado apenas pelo passo de preparação.
2. `setup` — executa `db-setup`, `db-migrate up` e `db-seed` e termina.
3. `app` — imagem de produção (`NODE_ENV=production`, usuário não root, `HEALTHCHECK` em `/healthz`) com volume `uploads`, publicada somente em `127.0.0.1:3001` (inacessível de outras máquinas sem o proxy). `stop_grace_period: 15s` dá tempo ao encerramento controlado.
4. `proxy` (perfil opcional) — Caddy 2 com certificado automático (Let's Encrypt), HTTP/3, compressão zstd/gzip, HSTS, limite de 20 MB no corpo das requisições e redirecionamento de `www`. Configuração em `docker/Caddyfile`; certificados no volume `caddy-data`.

O perfil `proxy` é uma alternativa ao Caddy instalado no servidor, que é a opção adotada em produção. Para publicar com HTTPS por meio dele, defina `CONDOSYNC_DOMAIN`, `ACME_EMAIL` e `PUBLIC_URL=https://<domínio>` em `docker/compose.env`, aponte o DNS do domínio para o servidor e suba com o perfil:

```bash
docker compose --env-file docker/compose.env --profile proxy up -d --build
```

### Credenciais por serviço

| Serviço | Superusuário (`condosync_bootstrap`) | `condosync_migrator` | `condosync_app` |
| --- | --- | --- | --- |
| `db` | sim | não | não |
| `setup` (termina após a preparação) | sim | sim | sim |
| `app` | não | não | sim |
| `proxy` | não | não | não |

- Gere um valor diferente para cada senha e para o `SESSION_SECRET` com `openssl rand -hex 32`. As senhas entram em URLs de conexão: caracteres como `/`, `@`, `#` e `%` quebram a URL.
- Em produção, as senhas de exemplo de `.env.example` e de `docker/compose.env.example` são recusadas pelo `db:setup`, antes de criar qualquer papel, e pela aplicação. A mensagem indica a variável, sem o valor.
- O contêiner `db` grava a senha do superusuário quando o volume `db-data` é criado. Se a primeira tentativa usou a senha de exemplo, corrija `docker/compose.env` e, **somente numa instalação nova e sem dados**, recrie o volume com `docker compose --env-file docker/compose.env down --volumes`. Mudar o arquivo depois não troca as senhas de papéis já existentes.
- Comandos de migration e verificação rodam no serviço `setup`, nunca no `app`: `docker compose --env-file docker/compose.env run --rm --no-deps setup node scripts/db-verify.js`. Os comandos de administrador (`admin:create`, `admin:password`, `admin:list`) usam o papel da aplicação e rodam no `app`.
- `docker/compose.env` reúne todas as credenciais: mantenha-o fora do Git (já ignorado) e legível só pelo responsável (`chmod 600`).

O PostgreSQL não publica portas: só os containers da mesma rede o alcançam. `TRUST_PROXY=1` faz a aplicação usar o IP real do cliente informado pelo proxy (rate limiting e auditoria); mantenha esse valor somente quando houver exatamente um proxy à frente.

Com `NODE_ENV=production` os cookies de sessão são `Secure`: navegadores aceitam esses cookies em `http://localhost` (comportamento verificado com o servidor em modo produção numa porta local), mas em qualquer outro endereço é necessário HTTPS. O servidor recusa iniciar em produção com o `SESSION_SECRET` de exemplo de `.env.example` ou de `docker/compose.env.example`.

O Compose conecta a aplicação ao PostgreSQL pela rede interna dos containers, sem TLS (`DATABASE_SSL` desligado). Para um banco gerenciado externo, use `DATABASE_SSL=true` e, se necessário, `DATABASE_SSL_CA_FILE`.

## Exemplo genérico: servidor próprio sem Docker

Requisitos para instalar a aplicação diretamente em um servidor. A instalação em uso executa a aplicação e o banco com Docker Compose, conforme [Ambiente de produção atual](#ambiente-de-produção-atual).

1. Node.js 24 LTS e PostgreSQL 15+; `npm ci --omit=dev`.
2. `NODE_ENV=production`, `SESSION_SECRET` aleatório (por exemplo `openssl rand -base64 48`), `PUBLIC_URL`/`ADMIN_URL`/`ALLOWED_ORIGINS` com o domínio HTTPS. Forneça `MIGRATION_DATABASE_URL` e `PG_ADMIN_URL` apenas aos comandos que as usam, não ao processo do servidor.
3. Proxy reverso com TLS (nginx, Caddy) encaminhando para `HOST:PORT`, com `TRUST_PROXY=1`. A aplicação não comprime respostas: ative gzip, zstd ou brotli no proxy (o CSS do Bootstrap e o Chart.js somam cerca de 450 KB sem compressão; o `docker/Caddyfile` já faz isso). Em produção, `/vendor` é servido com `max-age=1 dia`; os arquivos do próprio aplicativo (`/assets`, `/admin/js`, `/blog/js`) usam `max-age=0` com ETag, porque as URLs não têm versão e um cache longo manteria JavaScript antigo misturado com o novo depois de uma atualização. Não configure cache longo para esses caminhos no proxy.
4. Banco PostgreSQL com TLS: `DATABASE_SSL=true`, mantendo `DATABASE_SSL_REJECT_UNAUTHORIZED=true`. Não coloque `sslmode` na URL: os parâmetros da URL têm precedência sobre essas variáveis no driver `pg`.
5. `STORAGE_DRIVER=local` com diretório persistente e backup, ou `database` para manter tudo no PostgreSQL.
6. Backups regulares do banco (`pg_dump`) e do diretório de uploads, guardados fora do diretório do projeto, com acesso restrito e, de preferência, criptografados: o dump contém hashes de senha e a relação entre votantes e escolhas.
7. Domínio próprio apontando para o proxy (registro A/AAAA ou CNAME), com certificado emitido pelo proxy (por exemplo, Let's Encrypt no Caddy). `PUBLIC_URL`, `ADMIN_URL` e `ALLOWED_ORIGINS` precisam usar exatamente esse domínio com `https://`.
8. Processo supervisionado (systemd, PM2 ou orquestrador). A limpeza das sessões demonstrativas roda dentro do processo; `npm run demo:cleanup` permite executá-la externamente (ex.: cron) ou ela pode ser desativada com `DEMO_ENABLED=false`.
9. O rate limiting é mantido em memória: para várias instâncias, prefira uma instância única ou aceite contagens por instância.

## Inicialização e encerramento

- O servidor **não aplica migrations**. Antes de abrir a porta, ele compara `schema_migrations` com os arquivos de `db/migrations`, só com leitura e pelo papel da aplicação. Em produção, migration pendente, alterada depois de aplicada ou presente só no banco impede a inicialização: o processo registra `migrations_inconsistentes` com os nomes e termina com código 1. Em desenvolvimento e teste, o mesmo diagnóstico aparece como aviso e o servidor sobe. Fluxo de atualização: backup → `npm run db:migrate` (papel migrator) → reiniciar a aplicação.
- `/healthz` e `/api/v1/health` respondem 200 com o banco acessível e 503 sem ele; o `HEALTHCHECK` do Dockerfile e o `docker/Caddyfile` usam `/healthz`.
- Em `SIGTERM` ou `SIGINT`, o servidor para de aceitar conexões, fecha as conexões ociosas, aguarda as requisições em andamento, encerra o pool do PostgreSQL e sai; se algo travar, sai com código 1 depois de 10 segundos.

## Exemplo genérico: Compose com o perfil `proxy` e domínios

Neste exemplo, o Caddy também roda em contêiner e alcança a aplicação pela rede interna do Compose.

```
internet ──443──► proxy (Caddy: TLS, compressão, HSTS)
                    │  rede interna
                    ▼
                  app :3001 (Node, usuário não root) ──► PostgreSQL :5432 (sem porta publicada)
                    │
                    └── volume uploads
```

- Um domínio atende tudo: `/` (apresentação), `/admin` (painel), `/blog/<slug>` (portais), `/api/v1` (API usada pelo painel e pelo portal). A API precisa ser alcançável pelo navegador, mas toda rota de dados exige sessão, vínculo com o condomínio e CSRF.
- **Subdomínios**: para separar painel e portal (por exemplo, `admin.exemplo.com` e `portal.exemplo.com`), crie um bloco por subdomínio no Caddyfile apontando para o mesmo `app:3001` e inclua as duas origens em `ALLOWED_ORIGINS`. Os cookies `__Host-` ficam presos ao host que os criou, então a sessão do painel não vale no subdomínio do portal, o que é o comportamento desejado. Subdomínio por condomínio (`aurora.exemplo.com`) não é suportado: o portal é resolvido pelo caminho `/blog/<slug>`.
- Registros DNS: A/AAAA do domínio (e de cada subdomínio) para o IP do servidor; portas 80 e 443 abertas para o emissor do certificado.

## Backups e restauração

A rotina em uso está resumida em [Ambiente de produção atual](#ambiente-de-produção-atual). Política recomendada para qualquer instalação:

- `pg_dump` diário em formato custom, com retenção de 7 diários e 4 semanais, mais uma cópia do volume `uploads` (ou nada além do dump, com `STORAGE_DRIVER=database`).
- Arquivos fora do servidor e fora do diretório do projeto, criptografados (por exemplo, `gpg --symmetric` ou `age`) e com acesso restrito: o dump contém hashes de senha, dados pessoais fictícios ou reais e a relação entre votantes e escolhas.
- Teste de restauração periódico num banco descartável.

Backup com o Compose (o superusuário do container só existe dentro da rede interna):

```bash
docker compose --env-file docker/compose.env exec -T db \
  pg_dump -U condosync_bootstrap -d condosync -Fc > condosync-$(date +%F).dump
docker run --rm -v condosync_uploads:/dados -v "$PWD":/destino alpine \
  tar czf /destino/uploads-$(date +%F).tar.gz -C /dados .
```

Restauração (substitua `DATA` pela data do arquivo):

1. Pare a aplicação e restaure num banco novo, sem tocar no atual:

   ```bash
   docker compose --env-file docker/compose.env stop app
   docker compose --env-file docker/compose.env exec -T db \
     createdb -U condosync_bootstrap -O condosync_migrator condosync_restaurado
   docker compose --env-file docker/compose.env exec -T db \
     pg_restore -U condosync_bootstrap -d condosync_restaurado --no-owner \
     --role=condosync_migrator --exit-on-error < condosync-DATA.dump
   ```

2. Confira o banco restaurado antes da troca:

   ```bash
   docker compose --env-file docker/compose.env run --rm --no-deps setup sh -c \
     'DATABASE_URL="${DATABASE_URL%/*}/condosync_restaurado" MIGRATION_DATABASE_URL="${MIGRATION_DATABASE_URL%/*}/condosync_restaurado" node scripts/db-verify.js'
   ```

3. Troque os bancos:

   ```bash
   docker compose --env-file docker/compose.env exec -T db \
     psql -U condosync_bootstrap -d postgres -v ON_ERROR_STOP=1 \
     -c 'alter database condosync rename to condosync_antigo' \
     -c 'alter database condosync_restaurado rename to condosync'
   ```

4. Restaure os uploads. A extração sobrescreve arquivos de mesmo nome e mantém os demais:

   ```bash
   docker run --rm -v condosync_uploads:/dados -v "$PWD":/origem alpine \
     tar xzf /origem/uploads-DATA.tar.gz -C /dados
   ```

5. Suba com `docker compose --env-file docker/compose.env up -d`. O serviço `setup` reaplica as permissões do banco. Só apague `condosync_antigo` depois de validar.

Esse procedimento é executado a cada CI por `tests/compose/backup-restore.sh`, com dados fictícios: backup, remoção de uma publicação e de todos os uploads, restauração, comparação do banco (contagem e hash de cada tabela, sequências, índices, restrições, gatilhos e permissões) e dos arquivos (hash, dono e permissões) e nova verificação da aplicação. O ensaio usa o mesmo servidor PostgreSQL; a restauração em outra máquina também exige recriar os papéis, o que o serviço `setup` faz.

## Integração contínua

`.github/workflows/ci.yml` executa, em push para `main` e em pull requests:

1. **qualidade** — `npm ci`, lint, Prettier, verificação de comentários e `npm audit`;
2. **imagem** — valida o Compose com e sem o perfil `proxy` (`docker compose config`) e constrói a imagem (`docker build`), sem publicar;
3. **testes** — PostgreSQL 16 como serviço, `db:setup`, `db:migrate`, `db:verify`, `npm test`, instalação do Chromium e `test:e2e` (o servidor dos testes e2e migra e popula o banco `condosync_teste` antes de subir); relatórios do Playwright são anexados em caso de falha;

4. **compose** — sobe a pilha completa com credenciais descartáveis geradas na execução e publicada só em `127.0.0.1`. Verifica a saúde do PostgreSQL, a conclusão do serviço `setup`, as migrations, `db:verify`, a ausência de porta publicada no banco, o usuário não root, a segregação das credenciais, a recusa das senhas de exemplo, os três portais, a demonstração, o envio de imagem, os relatórios em PDF, as sessões e a votação. Depois encerra os serviços conferindo o código de saída 0, recria os contêineres com os mesmos volumes, confere a persistência dos dados e das imagens, ensaia backup e restauração e remove tudo.

Na CI, o perfil `proxy` é validado só na configuração: a emissão do certificado depende de um domínio real apontado para o servidor.
