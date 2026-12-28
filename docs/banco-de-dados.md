# Banco de dados

PostgreSQL 15 ou superior (usa `on delete set null (coluna)` em chaves compostas). Desenvolvido e testado em PostgreSQL 18.

## Papéis e bancos

| Papel | Uso | Privilégios |
| --- | --- | --- |
| `condosync_migrator` | Migrations e `db:verify` (`MIGRATION_DATABASE_URL`) | Dono do schema e das tabelas (DDL) |
| `condosync_app` | Aplicação em execução e seeds (`DATABASE_URL`) | `select/insert/update/delete` e uso de sequências; não cria objetos. Desde a migration 007, não altera nem apaga `auditoria` (só insere e lê) e só lê `schema_migrations` |

Bancos: `condosync` (desenvolvimento/produção) e `condosync_teste` (testes). `scripts/db-setup.js` cria papéis, bancos e privilégios a partir de um usuário administrador informado em `PG_ADMIN_URL`; o superusuário não é usado pela aplicação. `npm run db:verify` confere migrations, checksums, colunas de condomínio, chaves compostas, os gatilhos de integridade dos votos e que o papel da aplicação não é superusuário, não é dono de tabelas e não altera a auditoria nem o histórico de migrations (47 verificações).

## Migrations

`db/migrations/NNN_nome.sql`, aplicadas em ordem por `src/db/migrator.js` dentro de transação, com `pg_advisory_lock` para evitar execuções concorrentes e checksum SHA-256 gravado em `schema_migrations`. Alterar uma migration já aplicada é detectado por `db:status`/`db:verify`. O servidor **não** aplica migrations ao iniciar.

| Migration | Conteúdo |
| --- | --- |
| `001_fundacao` | Tipos de referência, `demo_sessoes`, `condominios`, `administradores`, `admin_condominios`, `sessoes`, `arquivos`, `arquivo_conteudos`, `auditoria`, função de `atualizado_em` |
| `002_cadastros` | `usuarios`, `zonas`, `unidades`, `unidade_usuarios`, `empresas`, `empresa_usuarios`, `empresa_unidades`, `equipes`, `equipe_usuarios` |
| `003_operacao` | `visitas`, `prestadores`, `servicos`, `servico_prestadores`, `chamados`, `chamado_historico`, `agendamentos`, `alertas` |
| `004_conteudo` | `noticias`, `eventos`, `enquetes`, `enquete_opcoes`, `enquete_votos` |
| `005_portal` | `portal_contas`, `portal_sessoes`; `enquetes.publico_elegivel`; `enquete_votos.origem` e `eleitor_chave`, com preenchimento dos votos existentes, índice único por eleitor e gatilhos `definir_eleitor_chave` e `proteger_voto_portal`; ação de auditoria `acesso_portal` |
| `006_ordenacao_natural` | Collation ICU `ordenacao_natural` (`und-u-kn-true`), que ordena "Apto 2" antes de "Apto 10", e índice correspondente em `unidades` |
| `007_garantias_votacao` | `definir_eleitor_chave` passa a recusar voto de cadastro cujo documento atual já votou por outro cadastro; gatilho `impedir_exclusao_voto_portal`; revoga do papel da aplicação `update`/`delete` em `auditoria` e escrita em `schema_migrations` |

A migration 005 preserva todos os dados: antes de aplicá-la no banco de desenvolvimento, foi feito um backup (`pg_dump`), guardado fora do repositório. Os 231 votos existentes permaneceram, com `origem = 'administrativo'`.

A migration 007 foi aplicada nos bancos de teste e, em 25/12/2026, com autorização do proprietário, no banco de desenvolvimento (backup prévio validado por restauração; procedimento em [migration-007-principal.md](migration-007-principal.md)). Antes disso, foi ensaiada numa cópia restaurada desse banco (`pg_dump` somente leitura, restauração num banco `condosync_teste_*` descartável), com 47/47 verificações aprovadas e as mesmas contagens de votos, pessoas e condomínios antes e depois. Uma instalação do zero num banco vazio, com as 7 migrations, resultou em schema idêntico ao do desenvolvimento (comparação de `pg_dump --schema-only`, antes da 007).

Backups: `.local/` e os padrões `*.dump`, `*.backup` e `backups/` estão no `.gitignore` e no `.dockerignore`. Um dump contém hashes de senha e a relação entre votantes e escolhas; guarde-o com acesso restrito e fora de diretórios publicados.

## Modelo

```
condominios ─┬─ admin_condominios ── administradores ── sessoes
             ├─ usuarios (morador | funcionário | responsável por empresa | colaborador de empresa)
             │      portal_contas ── portal_sessoes (acesso de moradores e colaboradores ao portal)
             ├─ zonas (residencial | comercial | administrativo | área comum | serviço) ── unidades (residencial | comercial)
             │      unidade_usuarios (morador↔unidade)   empresa_unidades (empresa↔sala)
             ├─ empresas ── empresa_usuarios (colaboradores)
             ├─ equipes ── equipe_usuarios
             ├─ visitas (unidade, empresa opcional)
             ├─ servicos ── servico_prestadores ── prestadores
             ├─ chamados ── chamado_historico, agendamentos
             ├─ alertas (usuário, zona, unidade, chamado opcionais)
             ├─ noticias, eventos, enquetes ── enquete_opcoes ── enquete_votos
             ├─ arquivos ── arquivo_conteudos (quando STORAGE_DRIVER=database)
             └─ auditoria
```

Tabelas de referência globais: `tipos_usuario`, `tipos_zona`, `status_chamado` (equivalentes aos endpoints de referência da API original).

## Isolamento por condomínio

- Toda tabela de negócio possui `condominio_id not null references condominios (id) on delete cascade` e `unique (condominio_id, id)`.
- Toda chave estrangeira entre entidades de negócio é **composta**: por exemplo `foreign key (condominio_id, unidade_id) references unidades (condominio_id, id)`. Mesmo que a aplicação falhasse, o banco rejeitaria uma visita de um condomínio apontando para uma unidade de outro (testado em `tests/integration/tenancy.test.js`, erro `23503`).
- Quando a referência é opcional, usa-se `on delete set null (coluna)` para anular apenas a coluna referenciada, preservando `condominio_id`.
- `enquete_opcoes` tem chave `(condominio_id, enquete_id, id)` e o voto referencia essa chave inteira, garantindo que a opção pertence à mesma enquete do voto.
- Condomínios demonstrativos têm `origem = 'demo'` e `demo_sessao_id` obrigatório (restrição `check`); administradores demonstrativos só podem ter papel `condominio`.

## Integridade e unicidade

Unicidades valem apenas entre registros ativos (índices parciais `where ativo`), permitindo recadastrar após inativação: documento e e-mail de usuário por condomínio, nome de zona, identificador de unidade por zona, documento de empresa, nome de equipe, nome de serviço, texto de opção por enquete, um voto ativo por eleitor e enquete (por `usuario_id` e por `eleitor_chave`, que usa o documento quando existe), uma conta de portal por pessoa, uma empresa ativa por sala. Votos do portal não podem ser alterados (gatilho `proteger_voto_portal`). Restrições `check` validam formatos (slug, CEP, UF), domínios (tipos, status, prioridades) e coerência temporal (`saida_em >= entrada_em`, fim posterior ao início).

Datas com horário usam `timestamptz` (UTC no banco); a API interpreta entradas sem fuso no horário de `America/Sao_Paulo`. `criado_em` e `atualizado_em` existem em todas as tabelas de negócio; `atualizado_em` é mantido por gatilho, inclusive em inativações.

## Exclusão lógica e exceções

Entidades de negócio não são apagadas: `DELETE` define `ativo = false` (com verificação de dependências ativas) e `POST /:id/reativar` desfaz, checando conflitos de unicidade. Listagens, buscas, contagens, gráficos e relatórios consideram apenas registros ativos. Vínculos N:N (`unidade_usuarios`, `empresa_usuarios`, `empresa_unidades`, `equipe_usuarios`) e votos também são inativados, preservando histórico.

Exceções em que há remoção física, todas sem valor histórico de negócio:

| Dado | Motivo |
| --- | --- |
| `sessoes` | Removidas no logout, troca de senha (outras sessões), inativação do administrador e expiração |
| Dados demonstrativos | `demo_sessoes` e condomínios da sessão são apagados (em cascata) ao encerrar, restaurar ou expirar |
| `servico_prestadores` | Associação sem atributos próprios, substituída integralmente ao editar o serviço |
| `admin_condominios` | Vínculos de acesso substituídos integralmente ao editar o administrador; a alteração é auditada |
| `arquivos` | Remoção explícita de uma imagem; referências opcionais passam a `null` |

## Seeds

`npm run db:seed` cria, de forma idempotente, os condomínios fictícios *Residencial Aurora*, *Business Tower* e *Urban Life* (pula os que já existem pelo slug); `-- --refresh` recria-os. Os dados são gerados com semente fixa (`db/seeds/random.js`), com datas relativas ao momento da execução e nunca no futuro para eventos já ocorridos. As mesmas rotinas criam as cópias do ambiente demonstrativo.
