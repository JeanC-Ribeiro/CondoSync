# Decisões técnicas

Registro das principais escolhas, com o motivo e as alternativas consideradas.

| # | Decisão | Motivo | Alternativas consideradas |
| --- | --- | --- | --- |
| 1 | **Monólito modular** (um processo, um banco) | Escopo e escala de um sistema condominial não justificam filas, cache externo ou serviços separados; simplifica deploy, transações e testes | Microsserviços por setor, como no projeto original (descartado: custo operacional sem benefício) |
| 2 | **Node.js + Express 5 em ESM** | Tratamento nativo de erros assíncronos, ecossistema maduro, mesma linguagem no servidor e no navegador | Fastify (bom, porém menos familiar ao público do portfólio) |
| 3 | **PostgreSQL** com SQL explícito (`pg`), sem ORM | Controle total sobre chaves compostas, índices parciais, `on delete set null (coluna)` e consultas de relatório | ORM (Prisma, Sequelize): esconderiam justamente as garantias de isolamento que o projeto quer demonstrar |
| 4 | **Isolamento por coluna `condominio_id` + FKs compostas** | Uma única base atende todos os condomínios; o banco impede relações cruzadas mesmo diante de um bug na aplicação | Schema por condomínio (migrations multiplicadas); row-level security (exigiria definir o tenant por conexão, mais difícil de testar e de usar com pool) |
| 5 | **Motor CRUD declarativo** | Dezenove recursos com as mesmas regras (validação, referências, busca, paginação, exclusão lógica, auditoria) sem duplicar código; a OpenAPI sai da mesma definição | Controllers escritos à mão por recurso (mais código e mais inconsistências) |
| 6 | **zod 4 com `strictObject`** | Validação e mensagens em português num único lugar; campos extras são recusados (mass assignment) | Joi, express-validator |
| 7 | **Sessões no PostgreSQL** com token opaco | Revogação imediata (logout, troca de senha, inativação), sem dependência extra | JWT (revogação difícil), Redis (proibido pelo escopo e desnecessário) |
| 8 | **CSRF por token sincronizado + Origin** | Cookies de sessão exigem proteção CSRF; o token por sessão é simples e testável | Double-submit cookie; depender apenas de `SameSite` |
| 9 | **Frontend sem framework** (módulos ES, Bootstrap) | Exigência do projeto; mostra domínio de DOM, roteamento e estado sem abstrações | React/Vue (proibidos) |
| 10 | **Bibliotecas servidas de `node_modules`** em `/vendor` | CSP estrita sem CDN, funcionamento offline, versões travadas pelo lockfile | CDN (exigiria liberar domínios externos na CSP) |
| 11 | **PDF com PDFKit no servidor** | Relatórios consistentes e com dados filtrados pelo servidor | Geração no navegador (jsPDF) ou Chromium headless (dependência pesada) |
| 12 | **Imagens reprocessadas com sharp para WebP** | Valida o conteúdo real, remove metadados e padroniza tamanho | Aceitar o arquivo original após checar MIME (insuficiente) |
| 13 | **Armazenamento local ou no banco** | Sem serviços pagos; o driver `database` facilita hospedagem sem disco persistente | S3 e similares (exigiriam contratação) |
| 14 | **Demonstração por cópia de dados por visitante** | Cada pessoa testa livremente sem afetar outras; limpeza por cascata | Conta demo compartilhada (alterações de um visitante afetariam outros) ou modo somente leitura (pouco demonstrativo) |
| 15 | **Votos pelo portal (pessoa autenticada) e pela administração (presencial), com um único voto por pessoa** | A área de moradores e colaboradores permite votar com conta habilitada pela administração; o registro presencial continua necessário em assembleias. As duas origens compartilham a mesma chave de eleitor e o mesmo índice único | Votação pública anônima (sem garantia de um voto por pessoa); voto anônimo no banco, com participação e escolha em tabelas sem ligação (não implementado: exigiria outro desenho de unicidade e de auditoria) |
| 16 | **Unidades unificadas** (residencial/comercial) | Uma estrutura atende residências e salas, permitindo condomínios mistos | Tabelas separadas por tipo |
| 17 | **`timestamptz` e fuso `America/Sao_Paulo` na borda** | Armazenamento sem ambiguidade; entradas e saídas no horário local | Colunas separadas de data e hora (como no original) |
| 18 | **Migrations SQL próprias com checksum** | Poucas linhas de código, sem dependência, detecta alteração de migrations aplicadas | node-pg-migrate, Knex |
| 19 | **`node:test` + supertest** | Executor nativo, sem configuração; supertest testa o app sem abrir porta | Jest, Vitest |
| 20 | **Playwright** | Desktop e mobile no mesmo arquivo, captura de telas para a documentação | Cypress |
| 21 | **Cluster PostgreSQL exclusivo em desenvolvimento** | O ambiente não tinha credenciais do servidor global, e as restrições proibiam alterá-lo; um cluster em `.local/` isola totalmente o projeto | Usar o servidor global (sem credenciais e sem autorização) |
| 22 | **Código sem comentários** | Exigência do projeto; a explicação fica na documentação e em nomes descritivos; um script na CI garante a regra | — |
| 23 | **Finais de linha LF fixados no Git (`.gitattributes`)** | O checksum das migrations é calculado sobre os bytes do arquivo; um checkout com CRLF (padrão do Git para Windows) mudaria os checksums e faria o servidor de produção recusar iniciar diante de um banco migrado com LF | Normalizar finais de linha no cálculo do checksum (mudaria os checksums já gravados) |
| 24 | **Logout confirmado pelo servidor** | Uma falha não pode ser apresentada como saída concluída, sobretudo em computador compartilhado; o token CSRF, único por sessão, permite reconhecer uma sessão nova sem expor o cookie | Redirecionar sempre após o clique (esconde a falha); repetir o pedido automaticamente (poderia encerrar uma sessão iniciada em outra aba) |
| 25 | **`no-store` por padrão na API**, com exceções explícitas | Uma rota nova nasce protegida; esquecer um cabeçalho não expõe dados | Definir o cabeçalho rota a rota (69 das 72 consultas privadas documentadas estavam sem ele) |
| 26 | **Ocultar e recarregar páginas privadas restauradas** (`pagehide`/`pageshow`) | O `no-store` não impede, sozinho, a restauração pelo bfcache; visitantes sem sessão mantêm a restauração imediata | Evento `unload` (pouco confiável e desativa o bfcache); depender apenas do cabeçalho |
