# Requisitos

Este documento consolida os requisitos do projeto acadêmico original — o TCC coletivo da turma, identificado como Situação de Aprendizagem DESI 2023/02 — e os requisitos adicionais definidos para a reconstrução. O PDF original não é publicado no repositório; os requisitos abaixo foram transcritos e reorganizados a partir dele.

## 1. Contexto do projeto original

A turma simulava a empresa fictícia CondoSync, dividida em quatro setores (equipes). Cada equipe desenvolvia módulos próprios que consumiam uma API central do professor (usuários, zonas, residências, chamados, serviços, empresas, equipes, notícias, eventos, enquetes) e, em alguns casos, um banco local. As tecnologias previstas eram PHP, MySQL, HTML, CSS e JavaScript.

### 1.1 Requisitos gerais por equipe

| ID | Requisito |
| --- | --- |
| RG-01 | Ao menos 3 módulos CRUD funcionais |
| RG-02 | Consumir ao menos 2 APIs (uma obrigatoriamente a central) |
| RG-03 | Ao menos 1 gráfico dinâmico |
| RG-04 | Exportação de dados em PDF |
| RG-05 | Ao menos 1 funcionalidade de busca |
| RG-06 | Bônus: integração em cadeia com a equipe seguinte (1→2→3→4→1) |
| RG-07 | Exclusão lógica (`ativo`) em todos os endpoints, exceto tipos e status; buscas consideram apenas registros ativos (alteração #8) |
| RG-08 | Campos de criação e atualização automáticos (`timestamp`, `timestamp_update`) (alteração #9) |

### 1.2 Equipe 1 — Gestão de Moradores e Visitas

| ID | Requisito |
| --- | --- |
| E1-01 | CRUD de moradores (usuários do tipo "morador") |
| E1-02 | CRUD de unidades/zonas residenciais |
| E1-03 | CRUD de residências e vínculo residência↔morador (`/residencia_usuario`) |
| E1-04 | CRUD de visitas: visitante, documento, residência, entrada, saída |
| E1-05 | Gráfico de visitas por semana |
| E1-06 | PDF de visitas por residência |
| E1-07 | Busca por morador ou data |
| E1-08 | Bônus: histórico de chamados do morador (dados da Equipe 2) |

### 1.3 Equipe 2 — Central de Reclamações e Serviços Comunitários

| ID | Requisito |
| --- | --- |
| E2-01 | CRUD de chamados (usuário, serviço, título, descrição, status, abertura, fechamento) |
| E2-02 | CRUD de serviços disponíveis (com responsável) |
| E2-03 | CRUD de agendamentos vinculados ao chamado (data, hora, observações) |
| E2-04 | Gráfico de serviços mais agendados |
| E2-05 | PDF da agenda da semana |
| E2-06 | Busca por serviço ou período |
| E2-07 | Bônus: responsáveis administrativos pelos serviços (dados da Equipe 3) |

### 1.4 Equipe 3 — Painel Administrativo e Relatórios

| ID | Requisito |
| --- | --- |
| E3-01 | CRUD de funcionários (usuários do tipo "funcionário") |
| E3-02 | CRUD de setores/zonas administrativas (com responsável) |
| E3-03 | CRUD de equipes e vínculo equipe↔usuário (`/equipe_usuario`) |
| E3-04 | CRUD de alertas: usuário, residência, tipo, chamado opcional, descrição, prioridade, data/hora |
| E3-05 | Gráfico de ações por setor |
| E3-06 | PDF de atividades administrativas |
| E3-07 | Busca por setor ou funcionário |
| E3-08 | Bônus: enquetes e eventos vinculados ao setor (dados da Equipe 4) |

### 1.5 Equipe 4 — Portal de Notícias, Eventos e Enquetes

| ID | Requisito |
| --- | --- |
| E4-01 | CRUD de notícias (título, conteúdo, data de publicação, autor, imagem) |
| E4-02 | CRUD de eventos (título, descrição, data, zona, autor) |
| E4-03 | CRUD de enquetes (pergunta, opções, votos, autor) |
| E4-04 | Gráfico de resultados das enquetes |
| E4-05 | PDF do resultado consolidado das votações |
| E4-06 | Busca por status (ativa/inativa) ou período |
| E4-07 | Bônus: autoria e destaques de moradores (dados da Equipe 1) |

### 1.6 API central — entidades adicionais

| ID | Requisito |
| --- | --- |
| API-01 | Tipos de usuário, tipos de zona e status de chamado como tabelas de referência |
| API-02 | Empresas com documento, CEP, endereço, telefone, foto e vínculo empresa↔usuário (`/empresa_usuario`) |
| API-03 | Senha do usuário só é alterada quando uma nova é informada (alteração #16) |

## 2. Requisitos da reconstrução

### 2.1 Funcionais

| ID | Requisito |
| --- | --- |
| RF-01 | Plataforma multicondomínios: residencial, empresarial e misto |
| RF-02 | Perfis de administrador: geral da plataforma e administrador de condomínio (síndico) |
| RF-03 | Autenticação por e-mail e senha, logout, troca de senha e sessão com expiração |
| RF-04 | Todos os módulos das quatro equipes em uma única aplicação, com integrações entre eles nativas (substituem os bônus) |
| RF-05 | Módulo empresarial: empresas, salas comerciais, colaboradores e visitas empresariais |
| RF-06 | Prestadores de serviço vinculados a serviços, chamados e agendamentos |
| RF-07 | Fluxo de status do chamado com histórico de transições |
| RF-08 | Registro de saída de visitas e indicação de visitantes presentes |
| RF-09 | Votos de enquete registrados administrativamente, com um voto por eleitor e anulação (somente de votos administrativos) |
| RF-10 | Dashboard com indicadores reais e gráficos por perfil de condomínio |
| RF-11 | Agenda (calendário mensal e semana corrente) |
| RF-12 | Nove relatórios PDF gerados no servidor |
| RF-13 | Upload de imagens (logotipo, capa, notícias, eventos, empresas, fotos) |
| RF-14 | Portal público por condomínio com notícias, eventos, enquetes e página institucional |
| RF-15 | Ambiente demonstrativo isolado por visitante, com cotas, restauração e expiração |
| RF-16 | Auditoria das ações administrativas |
| RF-17 | API REST versionada e documentada (OpenAPI) |
| RF-18 | Endpoints equivalentes aos de referência da API original (`/tipos_usuario`, `/tipos_zona`, `/status_chamado`) |
| RF-19 | Acesso exclusivo ao portal para moradores e colaboradores, habilitado pela administração a partir de cadastros existentes, sem cadastro público, com senha temporária e troca obrigatória |
| RF-20 | Login, identificação do usuário, Minha conta, troca de senha, logout e histórico de participações sem a opção escolhida |
| RF-21 | Votação pelo portal: somente pessoas ativas, autenticadas e elegíveis (público definido na enquete), um voto definitivo por pessoa, enquete ativa e no período, mesmo condomínio, sem duplicidade em requisições concorrentes, sessões ou dispositivos, e compatível com votos administrativos |
| RF-22 | Sigilo do voto: identidade e escolha nunca vinculadas publicamente; resultados agregados com gráfico e percentuais |
| RF-23 | Demonstração da área exclusiva como morador ou colaborador fictício, isolada por visitante |
| RF-24 | Terminologia por tipo de condomínio (unidades × salas), ordenação natural de unidades e autoria correta das publicações |

### 2.2 Não funcionais

| ID | Requisito |
| --- | --- |
| RNF-01 | Isolamento entre condomínios garantido no servidor e no banco (sem IDOR) |
| RNF-02 | Proteções: CSRF, CSP, rate limiting, hash de senha, validação estrita de entrada, uploads seguros |
| RNF-03 | Node.js + Express + PostgreSQL; frontend sem frameworks (HTML, CSS, JavaScript) |
| RNF-04 | Interface responsiva (360 px a 1920 px), acessível, em português, com tema claro/escuro/sistema |
| RNF-05 | Identidade visual própria; portal público visualmente distinto do painel |
| RNF-06 | Código sem comentários, sem TODO/FIXME e sem funcionalidades fictícias |
| RNF-07 | Testes unitários, de integração, de segurança, multicondomínio e end-to-end |
| RNF-08 | Testes destrutivos apenas em banco explicitamente identificado como de teste |
| RNF-09 | Dados exclusivamente fictícios e reproduzíveis |
| RNF-10 | Documentação bilíngue no README e técnica em `docs/` |
| RNF-11 | Execução com Docker e integração contínua |

## 3. Adaptações em relação ao original

- **API central substituída**: a aplicação possui banco e API próprios; não acessa a API do professor. Os módulos que eram "via API" e os "locais" convivem no mesmo banco.
- **Integrações bônus** tornaram-se relacionamentos nativos: histórico do morador mostra chamados e visitas; serviços mostram responsável e equipe; zonas mostram eventos, enquetes e alertas; notícias, eventos e enquetes podem ter morador como autor.
- **Data e hora** separadas no original (`data_entrada` + `hora_entrada`) foram unificadas em `timestamptz`.
- **Opções e votos de enquete**, que eram JSON em uma coluna, viraram tabelas (`enquete_opcoes`, `enquete_votos`), permitindo garantir um voto por eleitor.
- **Residências e salas** são unidades (`unidades.tipo` residencial/comercial) dentro de zonas, unificando `/zonas` e `/residencias`.
- **Acesso de moradores e colaboradores**: no original, moradores e colaboradores eram apenas cadastros. Na reconstrução, a administração pode habilitar o acesso deles ao portal (`portal_contas`) para votar e acompanhar suas participações. Os votos presenciais continuam sendo registrados pela administração, e cada pessoa é contada uma única vez. Funcionários continuam sem login.
