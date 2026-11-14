-- Run in the Supabase SQL editor before enabling account draft sync.
-- Each signed-in worker can only access their own unfinished draft.
create table if not exists public.support_shift_drafts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 draft jsonb not null check (jsonb_typeof(draft) = 'object' and pg_column_size(draft) <= 120000),
 updated_at timestamptz not null default now()
);
alter table public.support_shift_drafts enable row level security;
revoke all on public.support_shift_drafts from anon;
grant select, insert, update, delete on public.support_shift_drafts to authenticated;
drop policy if exists support_shift_drafts_self_select on public.support_shift_drafts;
drop policy if exists support_shift_drafts_self_insert on public.support_shift_drafts;
drop policy if exists support_shift_drafts_self_update on public.support_shift_drafts;
drop policy if exists support_shift_drafts_self_delete on public.support_shift_drafts;
create policy support_shift_drafts_self_select on public.support_shift_drafts for select to authenticated using (user_id = (select auth.uid()));
create policy support_shift_drafts_self_insert on public.support_shift_drafts for insert to authenticated with check (user_id = (select auth.uid()));
create policy support_shift_drafts_self_update on public.support_shift_drafts for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy support_shift_drafts_self_delete on public.support_shift_drafts for delete to authenticated using (user_id = (select auth.uid()));
