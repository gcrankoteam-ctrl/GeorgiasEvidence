begin;
create table if not exists public.support_personal_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  kind text not null check (kind in ('finance','evidence','goal','risk','appointment','admin')),
  status text not null check (status in ('open','ongoing','waiting','done','review')),
  title text not null check (length(title) between 1 and 160),
  record_date date not null,
  due_date date,
  notes text not null default '' check (length(notes)<=8000),
  outcome text not null default '' check (length(outcome)<=8000),
  link text not null default '' check (length(link)<=2000 and (link='' or link ~* '^https://')),
  amount_cents bigint,
  direction text,
  effectiveness text,
  updated_at timestamptz not null default now(),
  primary key(user_id,id),
  check ((kind='appointment' and effectiveness is not null and effectiveness in ('unknown','helpful','partly','not_helpful','worse')) or (kind<>'appointment' and effectiveness is null)),
  check ((kind='finance' and amount_cents is not null and amount_cents between 0 and 1000000000 and direction is not null and direction in ('expense','income')) or (kind<>'finance' and amount_cents is null and direction is null))
);
alter table public.support_personal_records enable row level security;
revoke all on public.support_personal_records from public,anon,authenticated;
grant select,insert,update,delete on public.support_personal_records to authenticated;
drop policy if exists personal_owner_only on public.support_personal_records;
create policy personal_owner_only on public.support_personal_records
  for all to authenticated
  using (user_id=(select auth.uid()) and (select lower(auth.jwt()->>'email'))='georgia.cranko@gmail.com')
  with check (user_id=(select auth.uid()) and (select lower(auth.jwt()->>'email'))='georgia.cranko@gmail.com');
commit;
