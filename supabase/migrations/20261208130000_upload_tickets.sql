-- ---------------------------------------------------------------------------
-- Upload tickets: every signed upload URL issued by POST /api/evidence/upload-url.
--
-- The evidence bucket is public-read and a signed upload URL cannot enforce the
-- declared size or type, so an issued URL is a way to put bytes in a public
-- place before POST /api/evidence has checked them. The route now refuses a URL
-- for a slot that is not anchored on Stellar yet or is already registered, and
-- caps the URLs a work may hold open (open_upload_tickets). Orphans (uploaded,
-- never registered) are swept per work when a URL is issued
-- (evidence_orphans_under) and globally by GET /api/maintenance/sweep-orphans.
-- ---------------------------------------------------------------------------

create table public.upload_tickets (
  storage_path text primary key check (octet_length(storage_path) <= 300),
  work_id      uuid not null references public.works(id) on delete cascade,
  created_at   timestamptz not null default now()
);

create index upload_tickets_work_created_idx on public.upload_tickets (work_id, created_at);

alter table public.upload_tickets enable row level security;
create policy upload_tickets_no_api_access on public.upload_tickets
  for all to anon, authenticated using (false) with check (false);
revoke all on public.upload_tickets from anon, authenticated;
grant select, insert, delete on public.upload_tickets to service_role;

-- URLs issued for a work in the last `within` (the signed-token lifetime is
-- 2 hours) whose object has not been registered as evidence.
create or replace function public.open_upload_tickets(work uuid, within interval default interval '2 hours')
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
  from public.upload_tickets t
  where t.work_id = work
    and t.created_at > now() - within
    and not exists (select 1 from public.evidence_files f where f.storage_path = t.storage_path);
$$;

-- Same as evidence_orphans(), limited to one key prefix (one work's folder).
-- A plain prefix comparison, not LIKE: keys may contain "_".
create or replace function public.evidence_orphans_under(prefix text, older_than interval default interval '3 hours')
returns table (name text, created_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select o.name, o.created_at
  from storage.objects o
  where o.bucket_id = 'evidence'
    and left(o.name, length(prefix)) = prefix
    and o.created_at < now() - older_than
    and not exists (select 1 from public.evidence_files f where f.storage_path = o.name)
  order by o.created_at;
$$;

revoke execute on function public.open_upload_tickets(uuid, interval) from public, anon, authenticated;
revoke execute on function public.evidence_orphans_under(text, interval) from public, anon, authenticated;
grant execute on function public.open_upload_tickets(uuid, interval) to service_role;
grant execute on function public.evidence_orphans_under(text, interval) to service_role;
