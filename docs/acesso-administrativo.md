# Acesso administrativo

O CondoSync não tem cadastro público de administradores. Contas são criadas e alteradas apenas por linha de comando, no servidor, ou por um administrador geral já autenticado (tela **Administração → Administradores**). O ambiente demonstrativo continua separado: as contas da demonstração são temporárias e nenhum dos comandos abaixo as altera.

Todos os comandos usam o banco indicado em `DATABASE_URL` do `.env`. No PowerShell, use `npm.cmd` se `npm` for bloqueado pela política de execução.

## Ver as contas existentes

```bash
npm run admin:list
```

Mostra e-mail, nome, papel, situação, condomínios vinculados e último login. Nunca mostra senhas ou hashes.

## Definir a senha de uma conta existente

```bash
npm run admin:password -- --email admin@example.com
```

A nova senha é digitada duas vezes **sem eco** no terminal. A regra é de 10 a 128 caracteres, com letras e números. Ao trocar a senha, as sessões abertas dessa conta são encerradas. Se a conta estiver inativa, acrescente `--reativar`.

Em execução não interativa (CI, Docker), o comando lê a senha de `ADMIN_PASSWORD`. Prefira o modo interativo na máquina local, porque variáveis de ambiente podem ficar no histórico do shell.

## Criar a própria conta de administrador geral

```bash
npm run admin:create -- --email voce@example.com --nome "Seu Nome" --papel plataforma
```

A senha é pedida sem eco. Alternativas:

- `ADMIN_PASSWORD` no ambiente, para automação;
- `--gerar-senha`, que gera uma senha forte e a exibe uma única vez.

Para um administrador de condomínio, use `--papel condominio --condominios residencial-aurora,urban-life`.

Depois de criar a própria conta, a conta local inicial pode ser inativada pela tela de administradores.

## Cluster local de desenvolvimento

Com o cluster exclusivo do projeto (`npm run local-db:start`, dados em `.local/pgdata`, porta 5433), crie a conta inicial com `npm run admin:create` como descrito acima. Se uma senha for gerada com `--gerar-senha`, guarde-a fora do repositório e troque-a com `npm run admin:password`. A pasta `.local/` é ignorada pelo Git.

## Login

1. Suba o servidor com `npm run dev` e abra http://localhost:3001/admin/login.
2. Entre com o e-mail e a senha definidos acima.
3. O login tem limite de 5 tentativas por conta e 30 por IP a cada 15 minutos. Mensagens de erro não revelam se o e-mail existe.
