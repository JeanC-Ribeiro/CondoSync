create table usuarios (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  tipo_usuario_id smallint not null references tipos_usuario (id),
  nome varchar(120) not null,
  email varchar(160),
  telefone varchar(20),
  documento varchar(18),
  data_nascimento date check (data_nascimento is null or data_nascimento >= date '1900-01-01'),
  foto_arquivo_id uuid,
  cargo varchar(80),
  setor_zona_id bigint,
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  foreign key (condominio_id, foto_arquivo_id) references arquivos (condominio_id, id) on delete set null (foto_arquivo_id)
);

create unique index usuarios_documento_unico on usuarios (condominio_id, documento) where ativo and documento is not null;
create unique index usuarios_email_unico on usuarios (condominio_id, lower(email)) where ativo and email is not null;
create index usuarios_condominio_tipo_idx on usuarios (condominio_id, tipo_usuario_id, ativo);
create index usuarios_nome_idx on usuarios (condominio_id, lower(nome));
create trigger usuarios_atualizado_em before update on usuarios
  for each row execute function definir_atualizado_em();

create table zonas (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  tipo_zona_id smallint not null references tipos_zona (id),
  nome varchar(100) not null,
  descricao text,
  responsavel_usuario_id bigint,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  foreign key (condominio_id, responsavel_usuario_id) references usuarios (condominio_id, id)
);

create unique index zonas_nome_unico on zonas (condominio_id, lower(nome)) where ativo;
create index zonas_condominio_tipo_idx on zonas (condominio_id, tipo_zona_id, ativo);
create trigger zonas_atualizado_em before update on zonas
  for each row execute function definir_atualizado_em();

alter table usuarios
  add constraint usuarios_setor_fk foreign key (condominio_id, setor_zona_id) references zonas (condominio_id, id);

create table unidades (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  zona_id bigint not null,
  tipo varchar(15) not null check (tipo in ('residencial', 'comercial')),
  identificador varchar(40) not null,
  bloco varchar(30),
  numero varchar(15),
  andar smallint check (andar is null or andar between -5 and 200),
  area_m2 numeric(8, 2) check (area_m2 is null or area_m2 > 0),
  status_ocupacao varchar(15) not null default 'disponivel' check (status_ocupacao in ('ocupada', 'disponivel', 'manutencao')),
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  foreign key (condominio_id, zona_id) references zonas (condominio_id, id)
);

create unique index unidades_identificador_unico on unidades (condominio_id, zona_id, lower(identificador)) where ativo;
create index unidades_condominio_tipo_idx on unidades (condominio_id, tipo, ativo);
create trigger unidades_atualizado_em before update on unidades
  for each row execute function definir_atualizado_em();

create table unidade_usuarios (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  unidade_id bigint not null,
  usuario_id bigint not null,
  vinculo varchar(15) not null default 'proprietario' check (vinculo in ('proprietario', 'inquilino', 'dependente', 'responsavel')),
  principal boolean not null default false,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  foreign key (condominio_id, unidade_id) references unidades (condominio_id, id),
  foreign key (condominio_id, usuario_id) references usuarios (condominio_id, id)
);

create unique index unidade_usuarios_unico on unidade_usuarios (unidade_id, usuario_id) where ativo;
create index unidade_usuarios_usuario_idx on unidade_usuarios (condominio_id, usuario_id) where ativo;
create trigger unidade_usuarios_atualizado_em before update on unidade_usuarios
  for each row execute function definir_atualizado_em();

create table empresas (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  razao_social varchar(150) not null,
  nome_fantasia varchar(120),
  documento varchar(18),
  ramo varchar(80),
  cep varchar(9) check (cep is null or cep ~ '^\d{5}-?\d{3}$'),
  endereco varchar(160),
  telefone varchar(20),
  email varchar(160),
  logo_arquivo_id uuid,
  responsavel_usuario_id bigint,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  foreign key (condominio_id, logo_arquivo_id) references arquivos (condominio_id, id) on delete set null (logo_arquivo_id),
  foreign key (condominio_id, responsavel_usuario_id) references usuarios (condominio_id, id)
);

create unique index empresas_documento_unico on empresas (condominio_id, documento) where ativo and documento is not null;
create index empresas_nome_idx on empresas (condominio_id, lower(razao_social));
create trigger empresas_atualizado_em before update on empresas
  for each row execute function definir_atualizado_em();

create table empresa_usuarios (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  empresa_id bigint not null,
  usuario_id bigint not null,
  cargo varchar(80),
  responsavel boolean not null default false,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  foreign key (condominio_id, empresa_id) references empresas (condominio_id, id),
  foreign key (condominio_id, usuario_id) references usuarios (condominio_id, id)
);

create unique index empresa_usuarios_unico on empresa_usuarios (empresa_id, usuario_id) where ativo;
create trigger empresa_usuarios_atualizado_em before update on empresa_usuarios
  for each row execute function definir_atualizado_em();

create table empresa_unidades (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  empresa_id bigint not null,
  unidade_id bigint not null,
  inicio date not null default current_date,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  foreign key (condominio_id, empresa_id) references empresas (condominio_id, id),
  foreign key (condominio_id, unidade_id) references unidades (condominio_id, id)
);

create unique index empresa_unidades_unidade_unica on empresa_unidades (unidade_id) where ativo;
create trigger empresa_unidades_atualizado_em before update on empresa_unidades
  for each row execute function definir_atualizado_em();

create table equipes (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  zona_id bigint not null,
  nome varchar(80) not null,
  descricao text,
  responsavel_usuario_id bigint,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  foreign key (condominio_id, zona_id) references zonas (condominio_id, id),
  foreign key (condominio_id, responsavel_usuario_id) references usuarios (condominio_id, id)
);

create unique index equipes_nome_unico on equipes (condominio_id, lower(nome)) where ativo;
create trigger equipes_atualizado_em before update on equipes
  for each row execute function definir_atualizado_em();

create table equipe_usuarios (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  equipe_id bigint not null,
  usuario_id bigint not null,
  funcao varchar(60),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  foreign key (condominio_id, equipe_id) references equipes (condominio_id, id),
  foreign key (condominio_id, usuario_id) references usuarios (condominio_id, id)
);

create unique index equipe_usuarios_unico on equipe_usuarios (equipe_id, usuario_id) where ativo;
create trigger equipe_usuarios_atualizado_em before update on equipe_usuarios
  for each row execute function definir_atualizado_em();
