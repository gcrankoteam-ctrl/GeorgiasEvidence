begin;
do $$
declare g bigint; accepted boolean;
begin
  g:=public.support_cache_generation();
  accepted:=public.support_cache_publish('verification-only',g,'{"check":true}'::jsonb,'test',clock_timestamp()+interval '1 minute');
  if not accepted then raise exception 'Current source generation was rejected'; end if;
  if (select count(*) from public.support_cache_read('verification-only'))<>1 then raise exception 'Published snapshot not readable'; end if;
  perform public.support_cache_invalidate();
  if (select count(*) from public.support_cache_read('verification-only'))<>0 then raise exception 'Invalidated snapshot remained readable'; end if;
  accepted:=public.support_cache_publish('verification-only',g,'{"check":true}'::jsonb,'old',clock_timestamp()+interval '1 minute');
  if accepted then raise exception 'Outdated publisher overwrote a newer source generation'; end if;
  if has_table_privilege('anon','public.support_app_snapshots','select') or has_table_privilege('authenticated','public.support_app_snapshots','select') then raise exception 'Browser role can read private records'; end if;
  if has_function_privilege('anon','public.support_cache_read(text)','execute') or has_function_privilege('authenticated','public.support_cache_read(text)','execute') then raise exception 'Browser role can call private read RPC'; end if;
end;
$$;
rollback;
select c.relname,c.relrowsecurity,
 has_table_privilege('anon',c.oid,'select') as anonymous_can_read,
 has_table_privilege('authenticated',c.oid,'select') as signed_in_user_can_read,
 (select count(*) from public.support_app_snapshots) as stored_snapshots
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('support_cache_state','support_app_snapshots');
