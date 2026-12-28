select format(
  'select %L as tabela, count(*), md5(coalesce(string_agg(linha::text, E''\n'' order by linha::text), '''')) from public.%I as linha',
  tablename,
  tablename
)
from pg_tables
where schemaname = 'public'
order by tablename
\gexec
select 'sequencia', sequencename, last_value from pg_sequences where schemaname = 'public' order by sequencename;
select 'indice', indexname, indexdef from pg_indexes where schemaname = 'public' order by indexname;
select 'restricao', conrelid::regclass::text, conname, case when contype = 'c' then regexp_replace(pg_get_constraintdef(oid), '::(character varying|text)(\[\])?|[()]', '', 'g') else pg_get_constraintdef(oid) end from pg_constraint where connamespace = 'public'::regnamespace order by 2, 3;
select 'gatilho', tgrelid::regclass::text, tgname, tgenabled, pg_get_triggerdef(oid) from pg_trigger where not tgisinternal order by 2, 3;
select 'permissao', table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema = 'public' order by 2, 3, 4;
