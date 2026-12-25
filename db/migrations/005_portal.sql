create table portal_contas (
  id bigint generated always as identity primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  usuario_id bigint not null,
  senha_hash text not null,
  troca_senha_obrigatoria boolean not null default true,
  ativo boolean not null default true,
  habilitado_por_admin_id bigint references administradores (id) on delete set null,
  ultimo_login_em timestamptz,
  senha_alterada_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (condominio_id, id),
  unique (condominio_id, usuario_id),
  foreign key (condominio_id, usuario_id) references usuarios (condominio_id, id) on delete cascade
);

create trigger portal_contas_atualizado_em before update on portal_contas
  for each row execute function definir_atualizado_em();

create table portal_sessoes (
  id char(64) primary key,
  condominio_id bigint not null references condominios (id) on delete cascade,
  conta_id bigint not null,
  csrf_token varchar(64) not null,
  criado_em timestamptz not null default now(),
  ultimo_acesso_em timestamptz not null default now(),
  expira_em timestamptz not null,
  expira_absoluto_em timestamptz not null,
  user_agent varchar(200),
  foreign key (condominio_id, conta_id) references portal_contas (condominio_id, id) on delete cascade
);

create index portal_sessoes_conta_idx on portal_sessoes (conta_id);
create index portal_sessoes_expira_idx on portal_sessoes (expira_em);

alter table enquetes
  add column publico_elegivel varchar(15) not null default 'todos'
    check (publico_elegivel in ('todos', 'moradores', 'colaboradores'));

alter table enquete_votos
  add column origem varchar(15) not null default 'administrativo'
    check (origem in ('administrativo', 'portal')),
  add column eleitor_chave varchar(40);

update enquete_votos v
   set eleitor_chave = ranked.chave
  from (
    select v2.id,
           case
             when u.documento is not null
                  and row_number() over (
                    partition by v2.enquete_id, v2.ativo, regexp_replace(u.documento, '\D', '', 'g')
                    order by v2.criado_em, v2.id) = 1
               then 'doc:' || regexp_replace(u.documento, '\D', '', 'g')
             else 'usr:' || v2.usuario_id
           end as chave
      from enquete_votos v2
      join usuarios u on u.condominio_id = v2.condominio_id and u.id = v2.usuario_id
  ) ranked
 where ranked.id = v.id;

alter table enquete_votos
  alter column eleitor_chave set not null,
  add constraint enquete_votos_origem_registro check (origem = 'administrativo' or registrado_por_admin_id is null);

create unique index enquete_votos_eleitor_chave_unico on enquete_votos (enquete_id, eleitor_chave) where ativo;

create function definir_eleitor_chave() returns trigger
language plpgsql as $$
declare
  documento_normalizado text;
begin
  select nullif(regexp_replace(coalesce(u.documento, ''), '\D', '', 'g'), '')
    into documento_normalizado
    from usuarios u
   where u.condominio_id = new.condominio_id and u.id = new.usuario_id;
  new.eleitor_chave := coalesce('doc:' || documento_normalizado, 'usr:' || new.usuario_id);
  return new;
end;
$$;

create trigger enquete_votos_eleitor_chave before insert on enquete_votos
  for each row execute function definir_eleitor_chave();

create function proteger_voto_portal() returns trigger
language plpgsql as $$
begin
  if old.origem = 'portal' then
    raise exception 'Votos registrados pelo portal são definitivos.' using errcode = 'P0001';
  end if;
  if new.enquete_id <> old.enquete_id or new.opcao_id <> old.opcao_id or new.usuario_id <> old.usuario_id
     or new.eleitor_chave <> old.eleitor_chave or new.origem <> old.origem then
    raise exception 'O conteúdo de um voto não pode ser alterado.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger enquete_votos_protecao before update on enquete_votos
  for each row execute function proteger_voto_portal();

alter table auditoria drop constraint auditoria_acao_check;
alter table auditoria add constraint auditoria_acao_check check (acao in (
  'criar', 'atualizar', 'inativar', 'reativar', 'status', 'vincular', 'desvincular', 'votar', 'upload',
  'remover_arquivo', 'acesso_portal'));
