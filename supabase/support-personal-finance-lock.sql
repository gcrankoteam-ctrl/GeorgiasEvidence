-- Private records are only accessible through the verified owner + finance-password API.
begin;
revoke all on public.support_personal_records from public,anon,authenticated;
grant select,insert,update,delete on public.support_personal_records to service_role;
commit;
