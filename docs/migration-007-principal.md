# Migration 007 no banco principal (25/12/2026)

Aplicação controlada da migration `007_garantias_votacao.sql` no banco de desenvolvimento `condosync`, autorizada pelo proprietário. Somente a 007 foi aplicada, pelo executor oficial (`npm run db:migrate`). Nenhuma migration existente foi alterada.

## 1. Pré-verificações

| Verificação | Resultado |
|---|---|
| Destino | `condosync`, host `localhost`, porta 5433 (`current_database()` e `inet_server_port()` conferidos na própria sessão) |
| Responsável pelas migrations | `condosync_migrator` (`current_user` = `session_user`), não superusuário, sem `createrole` e sem `createdb` |
| Estado das migrations | 001–006 aplicadas com checksums iguais aos arquivos; 007 pendente e única pendente; nenhuma versão aplicada ausente do código |
| Processos concorrentes | Nenhuma outra conexão ao banco e nenhum lock em `enquete_votos`, `usuarios`, `auditoria` ou `schema_migrations`; conferido de novo imediatamente antes da execução. O servidor da 3001 estava parado |
| Dados incompatíveis com a nova regra | 0 pares de votos ativos de cadastros diferentes com o mesmo documento na mesma enquete |

## 2. Backup

| Item | Valor |
|---|---|
| Arquivo | Backup completo em formato custom do `pg_dump` 18, executado como `condosync_migrator` e guardado fora do repositório |
| Tamanho | 226 567 bytes, 419 entradas no índice (`pg_restore --list`) |
| Integridade | Checksum SHA-256 registrado junto ao arquivo e reconferido depois de todo o procedimento |
| Restauração | Restaurado com `pg_restore --exit-on-error --single-transaction` num banco de teste isolado e descartável, sem erros |
| Comparação com o original | 36 tabelas, 2122 linhas nos dois, nenhuma tabela com contagem diferente, `schema_migrations` idêntico, 144 permissões do papel da aplicação e 165 objetos nos dois |

O backup está preservado fora do repositório; os padrões de backup estão no `.gitignore`. O arquivo contém hashes de senha e a relação entre votantes e escolhas, por isso deve ficar com acesso restrito. O banco de restauração era descartável: foi removido depois do ensaio.

## 3. Revisão do SQL

- `create or replace function definir_eleitor_chave()`: mantém o cálculo da chave (`doc:<dígitos>` ou `usr:<id>`). Passa também a recusar o voto, com `unique_violation`, quando outro cadastro do mesmo condomínio, cujo documento **atual** é igual, já tem voto ativo na enquete.
- `create function impedir_exclusao_voto_portal()` e o gatilho `enquete_votos_exclusao` (`before delete`): impedem apagar votos `origem = 'portal'` enquanto o condomínio existir. A exclusão em cascata de um condomínio continua possível.
- Bloco `do`: revoga de `condosync_app` o `update`/`delete` em `auditoria` e o `insert`/`update`/`delete` em `schema_migrations`.
- Não há `update`, `delete`, `insert`, `drop` nem `alter table` sobre dados. A migration roda numa única transação do executor.

## 4. Ensaio antes da execução

A 007 foi aplicada primeiro na cópia restaurada (banco de teste cujo nome foi validado por `assertTestDatabase`), com sucesso e 7/7 aplicadas.

## 5. Execução

```
Banco alvo: condosync
Aplicada: 007_garantias_votacao.sql
```

## 6. Verificações posteriores

| Verificação | Resultado |
|---|---|
| `npm run db:status` | 001–007 aplicadas |
| `npm run db:verify` | **47/47 aprovadas** (antes: 43/47) |
| Pendentes, divergentes ou desconhecidas | Nenhuma |
| Contagens antes × depois | Iguais em todas as 36 tabelas, exceto `schema_migrations` 6 → 7 (total 2122 → 2123) |
| Gatilhos em `enquete_votos` | `enquete_votos_atualizado_em`, `enquete_votos_eleitor_chave`, `enquete_votos_exclusao` (novo), `enquete_votos_protecao` |
| Permissões de `condosync_app` no principal (`has_table_privilege`, sessão somente leitura) | `auditoria`: insert e select sim, update e delete não. `schema_migrations`: select sim, insert/update/delete não. Antes: as quatro em ambas |

### Garantias de votação, exercitadas como `condosync_app`

Os testes de comportamento exigem escrita. Por isso rodaram na cópia restaurada, idêntica ao principal e já com a 007, dentro de transações desfeitas por rollback. O banco principal só foi lido.

| Tentativa | Resultado |
|---|---|
| Alterar ou apagar `auditoria` | Recusado (42501) |
| Inserir ou apagar em `schema_migrations` | Recusado (42501) |
| Registrar voto pelo portal | Permitido |
| Repetir o voto do mesmo eleitor | Recusado (23505, `enquete_votos_eleitor_chave_unico`) |
| Alterar voto do portal | Recusado (P0001, "Votos registrados pelo portal são definitivos.") |
| Apagar voto do portal | Recusado (P0001, mesma mensagem) |
| Primeiro voto registrado sem documento (chave `usr:<id>`), os dois cadastros passam a ter o mesmo CPF e o segundo tenta votar (regra nova da 007) | Recusado (23505, "Esta pessoa já participou desta enquete.") |

### Regressão em ambiente isolado

Destino confirmado antes da execução: `condosync_teste`, porta 5433.

| Suíte | Resultado |
|---|---|
| `npm test`: unitários | 31/31 |
| `npm test`: integração | 106/106 |
| `E2E_BROWSER_CHANNEL=chrome npm run test:e2e` (porta 3101) | 36 aprovados, 2 ignorados de propósito, 7,9 min |

### Servidor de desenvolvimento

`node src/server.js` iniciou na porta 3001 sem o aviso `migrations_inconsistentes`. `/healthz` respondeu 200 com banco `ok`, e `/admin/` respondeu 302 para o login. A rotina de limpeza de início removeu 1 sessão administrativa expirada (`limpeza_concluida`, `sessions: 1`), que é o comportamento normal do servidor. Nenhuma navegação ou teste foi feito nele.

## 7. Restauração, se necessária

Com o servidor parado, restaure o backup num banco novo e confira o resultado antes de trocar o `DATABASE_URL`. Os comandos estão em [deploy.md](deploy.md#backups-e-restauração). Confira o checksum do arquivo antes de restaurar.

## Confirmações

- Nenhum outro projeto, banco ou serviço local foi acessado ou alterado.
- Nenhuma migration existente nem checksum foi modificado. Só a 007 foi aplicada no principal.
- No banco principal houve apenas:
  - leituras (pré e pós-verificação, `db:status`, `db:verify`, `has_table_privilege`);
  - o backup com `pg_dump`;
  - a aplicação da 007;
  - a limpeza normal de sessões expiradas na inicialização do servidor.
- Os testes que escrevem dados usaram somente `condosync_teste` e um banco de teste descartável de restauração (removido).
- Nenhum commit, push, deploy ou publicação foi realizado.
