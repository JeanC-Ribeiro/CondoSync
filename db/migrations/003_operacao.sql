create table visitas (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  unidade_id bigint not null,
  empresa_id bigint,
  visitante_nome varchar(120) not null,
  visitante_documento varchar(20) not null,
  tipo varchar(15) not null default 'pessoal' check (tipo in ('pessoal', 'empresarial', 'prestador', 'entrega')),
  motivo varchar(160),
  entrada_em timestamptz not null,
  saida_em timestamptz,
  registrado_por_admin_id bigint references administradores (id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  check (saida_em is null or saida_em >= entrada_em),
  foreign key (condominio_id, unidade_id) references unidades (condominio_id, id),
  foreign key (condominio_id, empresa_id) references empresas (condominio_id, id)
);

create index visitas_condominio_entrada_idx on visitas (condominio_id, entrada_em desc) where ativo;
create index visitas_unidade_idx on visitas (condominio_id, unidade_id);
create trigger visitas_atualizado_em before update on visitas
  for each row execute function definir_atualizado_em();

create table prestadores (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  nome varchar(150) not null,
  tipo_pessoa char(2) not null check (tipo_pessoa in ('PF', 'PJ')),
  documento varchar(18),
  telefone varchar(20),
  email varchar(160),
  especialidade varchar(80) not null,
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id)
);

create unique index prestadores_documento_unico on prestadores (condominio_id, documento) where ativo and documento is not null;
create trigger prestadores_atualizado_em before update on prestadores
  for each row execute function definir_atualizado_em();

create table servicos (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  nome varchar(100) not null,
  descricao text,
  categoria varchar(40),
  responsavel_usuario_id bigint,
  equipe_id bigint,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  foreign key (condominio_id, responsavel_usuario_id) references usuarios (condominio_id, id),
  foreign key (condominio_id, equipe_id) references equipes (condominio_id, id)
);

create unique index servicos_nome_unico on servicos (condominio_id, lower(nome)) where ativo;
create trigger servicos_atualizado_em before update on servicos
  for each row execute function definir_atualizado_em();

create table servico_prestadores (
  condominio_id bigint not null references condominios (id) on delete cascade,
  servico_id bigint not null,
  prestador_id bigint not null,
  criado_em timestamptz not null default now(),
  primary key (servico_id, prestador_id),
  foreign key (condominio_id, servico_id) references servicos (condominio_id, id),
  foreign key (condominio_id, prestador_id) references prestadores (condominio_id, id)
);

create table chamados (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  usuario_id bigint not null,
  servico_id bigint not null,
  unidade_id bigint,
  prestador_id bigint,
  titulo varchar(120) not null,
  descricao text not null,
  prioridade varchar(5) not null default 'media' check (prioridade in ('baixa', 'media', 'alta')),
  status_id smallint not null default 1 references status_chamado (id),
  aberto_em timestamptz not null default now(),
  fechado_em timestamptz,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  check (fechado_em is null or fechado_em >= aberto_em),
  foreign key (condominio_id, usuario_id) references usuarios (condominio_id, id),
  foreign key (condominio_id, servico_id) references servicos (condominio_id, id),
  foreign key (condominio_id, unidade_id) references unidades (condominio_id, id),
  foreign key (condominio_id, prestador_id) references prestadores (condominio_id, id)
);

create index chamados_condominio_status_idx on chamados (condominio_id, status_id) where ativo;
create index chamados_condominio_aberto_idx on chamados (condominio_id, aberto_em desc);
create index chamados_usuario_idx on chamados (condominio_id, usuario_id);
create trigger chamados_atualizado_em before update on chamados
  for each row execute function definir_atualizado_em();

create table chamado_historico (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  chamado_id bigint not null,
  status_anterior_id smallint references status_chamado (id),
  status_novo_id smallint not null references status_chamado (id),
  observacao varchar(500),
  admin_id bigint references administradores (id) on delete set null,
  criado_em timestamptz not null default now(),
  foreign key (condominio_id, chamado_id) references chamados (condominio_id, id)
);

create index chamado_historico_chamado_idx on chamado_historico (chamado_id, criado_em);

create table agendamentos (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  chamado_id bigint not null,
  inicio timestamptz not null,
  fim timestamptz,
  status varchar(12) not null default 'agendado' check (status in ('agendado', 'confirmado', 'concluido', 'cancelado')),
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  check (fim is null or fim > inicio),
  foreign key (condominio_id, chamado_id) references chamados (condominio_id, id)
);

create index agendamentos_condominio_inicio_idx on agendamentos (condominio_id, inicio) where ativo;
create trigger agendamentos_atualizado_em before update on agendamentos
  for each row execute function definir_atualizado_em();

create table alertas (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  tipo varchar(30) not null check (tipo in ('acao_administrativa', 'mudanca_morador', 'alteracao_zona', 'seguranca', 'manutencao', 'comunicado', 'outro')),
  descricao text not null,
  prioridade varchar(5) not null default 'media' check (prioridade in ('baixa', 'media', 'alta')),
  status varchar(10) not null default 'pendente' check (status in ('pendente', 'lido', 'resolvido')),
  usuario_id bigint,
  unidade_id bigint,
  chamado_id bigint,
  zona_id bigint,
  ocorrido_em timestamptz not null default now(),
  criado_por_admin_id bigint references administradores (id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  foreign key (condominio_id, usuario_id) references usuarios (condominio_id, id),
  foreign key (condominio_id, unidade_id) references unidades (condominio_id, id),
  foreign key (condominio_id, chamado_id) references chamados (condominio_id, id),
  foreign key (condominio_id, zona_id) references zonas (condominio_id, id)
);

create index alertas_condominio_ocorrido_idx on alertas (condominio_id, ocorrido_em desc) where ativo;
create trigger alertas_atualizado_em before update on alertas
  for each row execute function definir_atualizado_em();
