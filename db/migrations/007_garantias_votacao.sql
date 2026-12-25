create or replace function definir_eleitor_chave() returns trigger
language plpgsql as $$
declare
  documento_normalizado text;
begin
  select nullif(regexp_replace(coalesce(u.documento, ''), '\D', '', 'g'), '')
    into documento_normalizado
    from usuarios u
   where u.condominio_id = new.condominio_id and u.id = new.usuario_id;
  new.eleitor_chave := coalesce('doc:' || documento_normalizado, 'usr:' || new.usuario_id);
  if documento_normalizado is not null and exists (
    select 1
      from enquete_votos v
      join usuarios u on u.condominio_id = v.condominio_id and u.id = v.usuario_id
     where v.condominio_id = new.condominio_id
       and v.enquete_id = new.enquete_id
       and v.ativo
       and v.usuario_id <> new.usuario_id
       and regexp_replace(coalesce(u.documento, ''), '\D', '', 'g') = documento_normalizado
  ) then
    raise exception 'Esta pessoa já participou desta enquete.' using errcode = 'unique_violation';
  end if;
  return new;
end;
$$;

create function impedir_exclusao_voto_portal() returns trigger
language plpgsql as $$
begin
  if old.origem = 'portal' and exists (select 1 from condominios where id = old.condominio_id) then
    raise exception 'Votos registrados pelo portal são definitivos.' using errcode = 'P0001';
  end if;
  return old;
end;
$$;

create trigger enquete_votos_exclusao before delete on enquete_votos
  for each row execute function impedir_exclusao_voto_portal();

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'condosync_app') then
    revoke update, delete on auditoria from condosync_app;
    revoke insert, update, delete on schema_migrations from condosync_app;
  end if;
end;
$$;
