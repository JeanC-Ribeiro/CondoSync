# Portal de moradores e colaboradores

O portal público de cada condomínio (`/blog/:slug`) tem uma área exclusiva para **moradores** (condomínios residenciais e mistos) e **colaboradores das empresas** (empresariais e mistos). Notícias, eventos, informações institucionais e resultados liberados continuam abertos a qualquer visitante.

## Quem pode entrar

- Não há cadastro público. O acesso é criado pela administração **a partir do cadastro já existente** da pessoa (`usuarios`), sem duplicar registros.
- A conta do portal (`portal_contas`) é única por pessoa e condomínio (`unique (condominio_id, usuario_id)`).
- Para habilitar o acesso, a pessoa precisa estar ativa, ter e-mail e possuir **vínculo ativo**:
  - morador: vínculo com uma unidade residencial ativa (`unidade_usuarios`), em condomínio residencial ou misto;
  - colaborador: vínculo com uma empresa ativa (`empresa_usuarios`), em condomínio empresarial ou misto.
- Os perfis são recalculados a cada requisição: se o vínculo acaba, a elegibilidade acaba junto. Quem tem os dois vínculos recebe os dois perfis, mas continua sendo **uma única pessoa e um único eleitor**.
- Funcionários não acessam o portal.

## Fluxo da administração

No detalhe de um morador ou colaborador, a seção **Acesso ao portal** mostra a situação (sem acesso, ativo ou desativado), os perfis, o e-mail de acesso e o último login. As ações disponíveis são:

| Ação | Endpoint | Efeito |
| --- | --- | --- |
| Habilitar ou reativar | `POST /condominios/{id}/{moradores\|colaboradores\|usuarios}/{id}/portal` | Gera uma senha temporária, exibida **uma única vez**, e define `troca_senha_obrigatoria = true` |
| Gerar nova senha | mesmo `POST` | Substitui a senha e encerra as sessões abertas no portal |
| Desativar | `DELETE …/{id}/portal` | `ativo = false` e encerra as sessões; os votos já registrados são mantidos |

Cada ação gera um registro de auditoria (`acao = 'acesso_portal'`). Inativar a pessoa também desativa a conta do portal e encerra as sessões. As listas de moradores e colaboradores ganharam a coluna **Portal** e o filtro **Acesso ao portal**.

## Autenticação

- `POST /api/v1/portal/{slug}/login` com e-mail e senha. A conta precisa pertencer ao condomínio do slug: a mesma pessoa em outro condomínio tem outra conta.
- Senhas usam scrypt, o mesmo esquema do painel. Contas inexistentes passam por uma verificação fictícia para não revelar e-mails cadastrados.
- A sessão fica em `portal_sessoes`, separada das sessões administrativas. O cookie é `condosync_portal_sid` (em produção, `__Host-condosync_portal_sid`), HttpOnly e SameSite=Lax, e o token é armazenado como HMAC.
- A sessão expira por inatividade e por um limite absoluto; na demonstração, o limite é a expiração da demonstração.
- As escritas exigem o cabeçalho `X-CSRF-Token` com o token da própria sessão do portal. O CSRF administrativo não se aplica ao prefixo `/portal/`.
- A sessão do portal **não autentica** nenhum endpoint administrativo: `/auth/me` e as rotas `/condominios/...` respondem 401. Uma sessão vinculada a outro slug é ignorada.
- Há rate limits próprios: 30 tentativas de login por IP e 5 por conta a cada 15 minutos, além de 120 votos por IP a cada 15 minutos.
- `GET /sessao` devolve `data: null` quando não há sessão, para evitar erros 401 no console de visitantes anônimos. Os demais endpoints protegidos respondem 401.
- No primeiro acesso, a troca da senha temporária é obrigatória antes de votar. Trocar a senha encerra as outras sessões da conta.

### Encerramento da sessão

- **Sair** e, na demonstração, **Encerrar demonstração** executam a mesma operação. A conta comum volta à página de entrada; a demonstração leva à lista de portais públicos (`/blog`), porque a cópia temporária pode deixar de existir.
- A saída só é confirmada pelo servidor. Em caso de falha, a sessão é consultada; sem confirmação, a página avisa que a conta pode continuar conectada e permite repetir.
- Uma sessão iniciada em outra aba, da mesma conta ou de outra, é mantida e informada. Só um novo pedido a encerra.
- Uma cópia expirada ou já removida mostra **Demonstração encerrada**, com acesso aos portais públicos, em vez de "Conteúdo não encontrado".
- Depois da saída, uma página do portal restaurada pelo navegador permanece oculta e é recarregada do servidor. Os detalhes e limites estão em [seguranca.md](seguranca.md#cache-de-respostas-privadas).

## Votação

`POST /api/v1/portal/{slug}/enquetes/{id}/votos` com `{ "opcao_id": n }`. A operação roda numa transação:

1. Bloqueia a enquete (`for share`) e exige que esteja ativa, publicada no portal e dentro do período. Enquete futura ou encerrada retorna 409; rascunho, inativa ou de outro condomínio retorna 404.
2. Valida que a opção pertence à enquete.
3. Recalcula os perfis da pessoa e aplica o **público elegível** da enquete (`todos`, `moradores` ou `colaboradores`). Pessoa fora do público recebe 403.
4. Insere o voto com `origem = 'portal'` e sem `registrado_por_admin_id`.

### Garantias no banco

- `enquete_votos.eleitor_chave` identifica o eleitor: `doc:<CPF/CNPJ só com dígitos>` quando há documento, `usr:<id>` quando não há. É preenchida por gatilho (`definir_eleitor_chave`).
- O índice único parcial `(enquete_id, eleitor_chave) where ativo` impede o segundo voto da mesma pessoa, mesmo com requisições simultâneas, sessões ou dispositivos diferentes, ou um voto administrativo concorrente. Também bloqueia um cadastro recriado com o mesmo CPF. Um conflito retorna 409.
- O índice anterior `(enquete_id, usuario_id) where ativo` continua valendo.
- Desde a migration 007, o gatilho também recusa o voto (erro 23505, respondido como 409) quando outro cadastro do mesmo condomínio, cujo CPF/CNPJ **atual** é igual ao do eleitor, já tem voto ativo na enquete. Isso cobre o caso em que o documento foi incluído ou corrigido depois do voto, situação em que a chave gravada no voto antigo (`usr:<id>` ou o documento antigo) já não coincide com a do novo cadastro.
- O gatilho `proteger_voto_portal` impede qualquer `update` em voto do portal (o voto é **definitivo**). Em votos administrativos, permite apenas a anulação.
- O gatilho `impedir_exclusao_voto_portal` (migration 007) impede o `delete` de voto do portal enquanto o condomínio existir; a exclusão em cascata de um condomínio inteiro (limpeza da demonstração) continua possível. O papel da aplicação não é dono das tabelas e, por isso, não pode desativar esses gatilhos.
- `check (origem = 'administrativo' or registrado_por_admin_id is null)`.
- FKs compostas `(condominio_id, …)` impedem relacionar votos, enquetes, opções e pessoas de condomínios diferentes.

### Compatibilidade com votos administrativos

- Os 231 votos existentes no banco de desenvolvimento foram preservados como `origem = 'administrativo'`. A migration calculou `eleitor_chave` para cada um sem inventar identidades: todos já tinham `usuario_id`, e o primeiro voto de cada documento por enquete recebeu `doc:`, os demais `usr:`. Não havia duplicidade por documento.
- A administração continua registrando votos presenciais (por exemplo, em assembleia), agora com a mesma regra de elegibilidade e o mesmo limite de um voto por pessoa. Assim, quem votou pelo portal não pode ter outro voto registrado pela administração, e vice-versa.
- Somente votos administrativos podem ser anulados (409 para votos do portal).
- O público elegível não pode ser alterado depois do primeiro voto.

### O que é garantido e por quem

| Garantia | Banco | Aplicação |
| --- | --- | --- |
| Um voto ativo por pessoa e enquete, inclusive com requisições simultâneas | Sim: índices únicos parciais por `eleitor_chave` e por `usuario_id` | Converte o conflito em 409 |
| Cadastro recriado com o mesmo CPF/CNPJ não vota de novo | Sim: `eleitor_chave` e verificação do documento atual no gatilho | Também considera o documento atual na tela de participação |
| Opção pertence à enquete e ao condomínio | Sim: FK composta `(condominio_id, enquete_id, opcao_id)` | Também exige opção ativa (422) |
| Voto e pessoa no mesmo condomínio | Sim: FK composta | Sessão do portal limitada ao próprio condomínio |
| Voto do portal imutável e não anulável | Sim: gatilhos de `update` e `delete` | Anulação recusada com 409 |
| Período, situação publicada e enquete pública | Não | Sim, na transação, com a enquete bloqueada (`for share`) |
| Pessoa ativa, conta ativa e vínculo compatível com o público elegível | Não | Sim, recalculado a cada voto |
| Sigilo da escolha nas saídas da aplicação | Não | Sim: painel, histórico, API pública e relatórios |

Casos não cobertos:
- Um voto **administrativo** anulado libera um novo voto da mesma pessoa, pelo portal ou pela administração. É o comportamento esperado para corrigir um registro errado, e a anulação fica registrada na auditoria.
- Se o documento de quem já votou for **removido** e a pessoa for recadastrada sem documento, não há como reconhecê-la; a nova pessoa vota com `usr:<id>`.
- Dois cadastros ativos de pessoas diferentes que já votaram não são revistos se, depois, a administração atribuir a um deles o documento do outro.

### Sigilo

- Na lista de votos do painel, os votos do portal aparecem com participante, data e origem, mas a opção vem como `null` e é exibida como "Voto secreto". Os votos administrativos continuam mostrando a opção, como antes.
- O histórico **Minhas participações** mostra apenas em quais enquetes a pessoa participou e quando, nunca a escolha.
- A API pública e os relatórios divulgam apenas totais agregados por opção. O relatório PDF informa quantos votos vieram do portal e quantos da administração.
- **O voto não é anônimo no banco.** `enquete_votos` guarda `usuario_id` e `opcao_id` na mesma linha, porque a unicidade e a integridade referencial dependem disso. Quem tem acesso direto ao banco ou a um backup consegue relacionar pessoa e escolha. O sigilo vale para tudo o que a aplicação exibe, não contra administradores do banco. Anonimato real exigiria separar o registro de participação do registro da escolha, sem ligação entre eles, o que não foi implementado.

## Interface do portal

- **Cabeçalho**: botão **Entrar** ou o primeiro nome da pessoa, com link para **Minha conta** e botão **Sair**.
- **`/blog/:slug/entrar`**: página responsiva de login, com validação dos campos e mensagens genéricas de erro. É `noindex`.
- **`/blog/:slug/minha-conta`**: dados de acesso, perfis, troca de senha e histórico de participações. Quando a troca é obrigatória, mostra somente o formulário de nova senha.
- **Enquete**: pergunta, descrição, período, situação, público elegível, e o resultado com gráfico de barras e percentuais (quando liberado). O painel **Sua participação** mostra as opções; ao clicar em **Votar**, abre um diálogo de confirmação, e depois aparece a confirmação da participação, sem possibilidade de votar de novo. Visitantes anônimos veem **Entrar para votar**.
- **Lista de enquetes**: indica as enquetes em que a pessoa já participou e mostra o botão **Participar** nas abertas.
- O roteador do portal descarta renderizações obsoletas, de modo que uma navegação rápida não é sobrescrita por uma carga anterior.

## Demonstração

- Nos portais dos três condomínios de vitrine há o bloco **Conheça a área exclusiva**, com **Experimentar como morador** e/ou **Experimentar como colaborador**, conforme o tipo.
- `POST /api/v1/demo/portal` (`{ slug, perfil }`) cria uma sessão demonstrativa isolada e escolhe uma pessoa fictícia elegível, de preferência com enquete aberta ainda não votada. Também cria a conta do portal com senha aleatória que ninguém conhece e redireciona para a cópia (`/blog/<slug>-demo-<token>`). Se o visitante já tiver uma sessão demonstrativa no painel, a cópia dela é reaproveitada.
- Os votos e as contas ficam apenas na cópia: nenhuma enquete ou sessão de outros visitantes, nem os condomínios de vitrine, é alterada. Nenhuma conta administrativa real é exposta.
- **Encerrar demonstração** (`DELETE /api/v1/demo/portal`) apaga a cópia quando não há sessão administrativa ativa da mesma demonstração; a limpeza periódica também remove as sessões do portal expiradas.
- No painel da demonstração, o visitante pode habilitar o acesso de um morador, entrar no portal da cópia com a senha temporária, trocá-la e votar. Esse fluxo de ponta a ponta é coberto pelo e2e.

## Indicadores e relatórios

- Dashboard: o card **Enquetes abertas** mostra os votos pelo portal nos últimos 30 dias, e o gráfico da enquete mais recente mostra quantos votos vieram do portal. Os indicadores também incluem `contas_portal_ativas`.
- Enquetes no painel: a coluna de votos mostra quantos vieram do portal; o detalhe mostra o público elegível e a participação por origem.
- O relatório PDF de resultado da enquete inclui os totais por origem e a nota de sigilo.

## Testes

- `tests/integration/portal.test.js` (15 cenários), entre eles:
  - habilitação de acesso: sem vínculo, sem e-mail, funcionário e outro condomínio;
  - login e logout, troca obrigatória de senha e CSRF;
  - bloqueio de endpoints administrativos;
  - conta desativada e pessoa inativa;
  - voto válido, duplicado, em outra sessão e administrativo concorrente;
  - sigilo e imutabilidade do voto;
  - 8 votos simultâneos da mesma pessoa, dos quais exatamente 1 é aceito;
  - enquetes futura, encerrada, em rascunho e inativa, e público elegível;
  - voto em outro condomínio;
  - múltiplos vínculos;
  - CPF recriado.
- `tests/integration/demo.test.js` (2 cenários do portal): isolamento da demonstração do portal e perfil de colaborador.
- `tests/integration/portal-logout.test.js` (15 cenários) e `tests/e2e/portal-logout.spec.js`: encerramento de contas comuns e demonstrativas, falhas, sessões expiradas e substituídas.
- `tests/integration/session-pages.test.js`, `tests/integration/api-cache.test.js` e `tests/e2e/restored-pages.spec.js`: cabeçalhos e páginas restauradas.
- `tests/e2e/portal-area.spec.js`:
  - login sem cadastro público;
  - voto único do morador da demonstração, com histórico;
  - colaborador em tela de tablet, com o painel administrativo bloqueado;
  - fluxo administração → senha temporária → troca → voto → "Voto secreto" no painel.

  Roda em desktop e mobile.
