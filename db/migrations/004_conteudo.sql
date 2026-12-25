create table noticias (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  titulo varchar(150) not null,
  slug varchar(170) not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  resumo varchar(300),
  conteudo text not null,
  categoria varchar(40) not null default 'comunicado',
  imagem_arquivo_id uuid,
  autor_admin_id bigint references administradores (id) on delete set null,
  autor_usuario_id bigint,
  status varchar(10) not null default 'rascunho' check (status in ('rascunho', 'publicado')),
  destaque boolean not null default false,
  publicado_em timestamptz,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  unique (condominio_id, slug),
  check (status = 'rascunho' or publicado_em is not null),
  foreign key (condominio_id, imagem_arquivo_id) references arquivos (condominio_id, id) on delete set null (imagem_arquivo_id),
  foreign key (condominio_id, autor_usuario_id) references usuarios (condominio_id, id)
);

create index noticias_publicadas_idx on noticias (condominio_id, publicado_em desc) where ativo and status = 'publicado';
create trigger noticias_atualizado_em before update on noticias
  for each row execute function definir_atualizado_em();

create table eventos (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  titulo varchar(150) not null,
  slug varchar(170) not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  descricao text not null,
  zona_id bigint not null,
  inicio timestamptz not null,
  fim timestamptz,
  imagem_arquivo_id uuid,
  autor_admin_id bigint references administradores (id) on delete set null,
  autor_usuario_id bigint,
  status varchar(10) not null default 'agendado' check (status in ('agendado', 'cancelado')),
  publico boolean not null default true,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  unique (condominio_id, slug),
  check (fim is null or fim > inicio),
  foreign key (condominio_id, zona_id) references zonas (condominio_id, id),
  foreign key (condominio_id, imagem_arquivo_id) references arquivos (condominio_id, id) on delete set null (imagem_arquivo_id),
  foreign key (condominio_id, autor_usuario_id) references usuarios (condominio_id, id)
);

create index eventos_condominio_inicio_idx on eventos (condominio_id, inicio) where ativo;
create trigger eventos_atualizado_em before update on eventos
  for each row execute function definir_atualizado_em();

create table enquetes (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  pergunta varchar(200) not null,
  descricao text,
  zona_id bigint,
  inicio timestamptz not null,
  fim timestamptz not null,
  status varchar(10) not null default 'rascunho' check (status in ('rascunho', 'publicada')),
  publica boolean not null default true,
  resultados_publicos boolean not null default true,
  autor_admin_id bigint references administradores (id) on delete set null,
  autor_usuario_id bigint,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  check (fim > inicio),
  foreign key (condominio_id, zona_id) references zonas (condominio_id, id),
  foreign key (condominio_id, autor_usuario_id) references usuarios (condominio_id, id)
);

create index enquetes_condominio_periodo_idx on enquetes (condominio_id, inicio, fim) where ativo;
create trigger enquetes_atualizado_em before update on enquetes
  for each row execute function definir_atualizado_em();

create table enquete_opcoes (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  enquete_id bigint not null,
  texto varchar(120) not null,
  ordem smallint not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, enquete_id, id),
  foreign key (condominio_id, enquete_id) references enquetes (condominio_id, id)
);

create unique index enquete_opcoes_texto_unico on enquete_opcoes (enquete_id, lower(texto)) where ativo;
create trigger enquete_opcoes_atualizado_em before update on enquete_opcoes
  for each row execute function definir_atualizado_em();

create table enquete_votos (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  enquete_id bigint not null,
  opcao_id bigint not null,
  usuario_id bigint not null,
  registrado_por_admin_id bigint references administradores (id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  foreign key (condominio_id, enquete_id, opcao_id) references enquete_opcoes (condominio_id, enquete_id, id),
  foreign key (condominio_id, usuario_id) references usuarios (condominio_id, id)
);

create unique index enquete_votos_eleitor_unico on enquete_votos (enquete_id, usuario_id) where ativo;
create index enquete_votos_opcao_idx on enquete_votos (opcao_id) where ativo;
create trigger enquete_votos_atualizado_em before update on enquete_votos
  for each row execute function definir_atualizado_em();
