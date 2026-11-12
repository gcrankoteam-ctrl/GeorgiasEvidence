begin;
create table if not exists public.support_cache_state (
  id boolean primary key default true check (id),
  generation bigint not null default 0,
  invalidated_at timestamptz not null default clock_timestamp()
);
insert into public.support_cache_state(id) values(true) on conflict do nothing;
create table if not exists public.support_app_snapshots (
  cache_key text primary key,
  generation bigint not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  published_at timestamptz not null default clock_timestamp(),
  source_hash text not null,
  expires_at timestamptz not null
);
alter table public.support_cache_state enable row level security;
alter table public.support_app_snapshots enable row level security;
revoke all on public.support_cache_state,public.support_app_snapshots from anon,authenticated;
grant all on public.support_cache_state,public.support_app_snapshots to service_role;
create or replace function public.support_cache_invalidate() returns bigint
language sql security invoker set search_path = '' as $$
  update public.support_cache_state set generation=generation+1,invalidated_at=clock_timestamp() where id=true returning generation;
$$;
create or replace function public.support_cache_generation() returns bigint
language sql security invoker set search_path = '' as $$
  select generation from public.support_cache_state where id=true;
$$;
create or replace function public.support_cache_publish(p_key text,p_generation bigint,p_payload jsonb,p_hash text,p_expires timestamptz)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.support_cache_state where id=true and generation=p_generation for update;
  if not found then return false; end if;
  insert into public.support_app_snapshots(cache_key,generation,payload,source_hash,expires_at)
    values(p_key,p_generation,p_payload,p_hash,p_expires)
    on conflict(cache_key) do update set generation=excluded.generation,payload=excluded.payload,source_hash=excluded.source_hash,expires_at=excluded.expires_at,published_at=clock_timestamp();
  return true;
end;
$$;
create or replace function public.support_cache_read(p_key text)
returns table(payload jsonb,published_at timestamptz,generation bigint)
language sql security invoker set search_path = '' as $$
  select s.payload,s.published_at,c.generation
  from public.support_cache_state c
  left join public.support_app_snapshots s
    on s.cache_key=p_key and s.generation=c.generation and s.expires_at>clock_timestamp()
  where c.id=true;
$$;
revoke all on function public.support_cache_invalidate(),public.support_cache_generation(),public.support_cache_publish(text,bigint,jsonb,text,timestamptz),public.support_cache_read(text) from public,anon,authenticated;
grant execute on function public.support_cache_invalidate(),public.support_cache_generation(),public.support_cache_publish(text,bigint,jsonb,text,timestamptz),public.support_cache_read(text) to service_role;
commit;
