create or replace function definir_atualizado_em() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create table tipos_usuario (
  id smallint primary key,
  codigo varchar(40) not null unique,
  nome varchar(50) not null
);

create table tipos_zona (
  id smallint primary key,
  codigo varchar(40) not null unique,
  nome varchar(50) not null
);

create table status_chamado (
  id smallint primary key,
  codigo varchar(40) not null unique,
  nome varchar(50) not null,
  finaliza boolean not null default false,
  ordem smallint not null
);

insert into tipos_usuario (id, codigo, nome) values
  (1, 'morador', 'Morador'),
  (2, 'funcionario', 'Funcionário'),
  (3, 'responsavel_empresa', 'Responsável por empresa'),
  (4, 'colaborador_empresa', 'Colaborador de empresa');

insert into tipos_zona (id, codigo, nome) values
  (1, 'residencial', 'Residencial'),
  (2, 'comercial', 'Comercial'),
  (3, 'administrativo', 'Administrativo'),
  (4, 'area_comum', 'Área comum'),
  (5, 'servico', 'Serviço');

insert into status_chamado (id, codigo, nome, finaliza, ordem) values
  (1, 'aberto', 'Aberto', false, 1),
  (2, 'em_andamento', 'Em andamento', false, 2),
  (3, 'resolvido', 'Resolvido', true, 3),
  (4, 'cancelado', 'Cancelado', true, 4);

create table demo_sessoes (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  criacoes integer not null default 0 check (criacoes >= 0),
  uploads integer not null default 0 check (uploads >= 0),
  upload_bytes bigint not null default 0 check (upload_bytes >= 0),
  origem_hash char(64)
);

create index demo_sessoes_expira_em_idx on demo_sessoes (expira_em);

create table condominios (
  id bigint generated always as identity primary key,
  nome varchar(120) not null,
  slug varchar(80) not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  tipo varchar(20) not null check (tipo in ('residencial', 'empresarial', 'misto')),
  descricao text,
  documento varchar(18),
  endereco varchar(160),
  cep varchar(9) check (cep is null or cep ~ '^\d{5}-?\d{3}$'),
  cidade varchar(80),
  uf char(2) check (uf is null or uf ~ '^[A-Z]{2}$'),
  telefone varchar(20),
  email varchar(120),
  logo_arquivo_id uuid,
  capa_arquivo_id uuid,
  portal_publicado boolean not null default true,
  portal_slogan varchar(160),
  portal_sobre text,
  portal_email_publico varchar(120),
  portal_telefone_publico varchar(20),
  portal_mostrar_eventos boolean not null default true,
  portal_mostrar_enquetes boolean not null default true,
  origem varchar(10) not null default 'manual' check (origem in ('manual', 'seed', 'demo')),
  demo_sessao_id bigint references demo_sessoes (id) on delete cascade,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check ((origem = 'demo') = (demo_sessao_id is not null))
);

create index condominios_demo_sessao_idx on condominios (demo_sessao_id);
create trigger condominios_atualizado_em before update on condominios
  for each row execute function definir_atualizado_em();

create table administradores (
  id bigint generated always as identity primary key,
  nome varchar(120) not null,
  email varchar(160) not null,
  senha_hash varchar(255) not null,
  papel varchar(20) not null check (papel in ('plataforma', 'condominio')),
  demo_sessao_id bigint references demo_sessoes (id) on delete cascade,
  ativo boolean not null default true,
  ultimo_login_em timestamptz,
  senha_alterada_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (demo_sessao_id is null or papel = 'condominio')
);

create unique index administradores_email_unico on administradores (lower(email));
create trigger administradores_atualizado_em before update on administradores
  for each row execute function definir_atualizado_em();

create table admin_condominios (
  admin_id bigint not null references administradores (id) on delete cascade,
  condominio_id bigint not null references condominios (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (admin_id, condominio_id)
);

create index admin_condominios_condominio_idx on admin_condominios (condominio_id);

create table sessoes (
  id char(64) primary key,
  admin_id bigint not null references administradores (id) on delete cascade,
  csrf_token varchar(64) not null,
  criado_em timestamptz not null default now(),
  ultimo_acesso_em timestamptz not null default now(),
  expira_em timestamptz not null,
  expira_absoluto_em timestamptz not null,
  user_agent varchar(200)
);

create index sessoes_admin_idx on sessoes (admin_id);
create index sessoes_expira_idx on sessoes (expira_em);

create table arquivos (
  id uuid primary key default gen_random_uuid(),
  condominio_id bigint not null references condominios (id) on delete cascade,
  visibilidade varchar(10) not null check (visibilidade in ('publico', 'privado')),
  driver varchar(10) not null check (driver in ('static', 'local', 'database')),
  chave varchar(200) not null,
  mime varchar(40) not null check (mime in ('image/webp', 'image/jpeg', 'image/png')),
  tamanho integer not null check (tamanho > 0),
  largura integer,
  altura integer,
  finalidade varchar(20) not null check (finalidade in ('logo', 'capa', 'foto', 'noticia', 'evento', 'empresa')),
  criado_por_admin_id bigint references administradores (id) on delete set null,
  criado_em timestamptz not null default now(),
  unique (condominio_id, id)
);

create table arquivo_conteudos (
  arquivo_id uuid primary key references arquivos (id) on delete cascade,
  dados bytea not null
);

alter table condominios
  add constraint condominios_logo_fk foreign key (id, logo_arquivo_id)
    references arquivos (condominio_id, id) on delete set null (logo_arquivo_id),
  add constraint condominios_capa_fk foreign key (id, capa_arquivo_id)
    references arquivos (condominio_id, id) on delete set null (capa_arquivo_id);

create table auditoria (
  id bigint generated always as identity primary key,
  condominio_id bigint references condominios (id) on delete cascade,
  admin_id bigint references administradores (id) on delete set null,
  entidade varchar(40) not null,
  registro_id bigint,
  acao varchar(20) not null check (acao in ('criar', 'atualizar', 'inativar', 'reativar', 'status', 'vincular', 'desvincular', 'votar', 'upload', 'remover_arquivo')),
  detalhes jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);

create index auditoria_condominio_idx on auditoria (condominio_id, criado_em desc);
