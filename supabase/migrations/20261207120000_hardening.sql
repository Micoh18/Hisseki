-- Hardening after the first advisor run (supabase db advisors --linked).

-- ---------------------------------------------------------------------------
-- 1. rls_auto_enable() is the platform's event-trigger function. It is
--    SECURITY DEFINER and was executable by anon/authenticated through
--    /rest/v1/rpc. Event triggers do not need EXECUTE for API roles.
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ) then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- Functions created later in public must not be callable by API roles by default.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. timelapse_markers had no primary key.
-- ---------------------------------------------------------------------------

alter table public.timelapse_markers
  add column id uuid not null default gen_random_uuid();
alter table public.timelapse_markers
  add constraint timelapse_markers_pkey primary key (id);

-- ---------------------------------------------------------------------------
-- 3. reports and moderation_actions are service-role only. State that
--    explicitly instead of relying on "RLS on, no policy".
-- ---------------------------------------------------------------------------

create policy "reports are private"
  on public.reports as restrictive for all
  to anon, authenticated
  using (false) with check (false);

create policy "moderation actions are private"
  on public.moderation_actions as restrictive for all
  to anon, authenticated
  using (false) with check (false);

-- ---------------------------------------------------------------------------
-- 4. Evidence bucket: enforce the Contract B limits in Storage as well, so a
--    signed upload URL cannot be used to store anything else. The route
--    handlers check the same limits per kind (25 MB images, 200 MB video).
-- ---------------------------------------------------------------------------

update storage.buckets
set file_size_limit = 200 * 1024 * 1024,
    allowed_mime_types = array[
      'image/png', 'image/jpeg', 'image/webp', 'image/tiff',
      'video/mp4', 'video/quicktime'
    ]
where id = 'evidence';

-- ---------------------------------------------------------------------------
-- 5. Orphans: objects uploaded through a signed URL but never registered
--    (hash mismatch that could not be cleaned, abandoned upload). Only the
--    service role may call it. supabase/scripts/cleanup-orphans.mjs lists them
--    here and deletes them through the Storage API (deleting storage.objects
--    rows directly would leave the bytes behind).
-- ---------------------------------------------------------------------------

create or replace function public.evidence_orphans(older_than interval default interval '1 hour')
returns table (name text, created_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select o.name, o.created_at
  from storage.objects o
  where o.bucket_id = 'evidence'
    and o.created_at < now() - older_than
    and not exists (
      select 1 from public.evidence_files f where f.storage_path = o.name
    )
  order by o.created_at;
$$;

revoke execute on function public.evidence_orphans(interval) from public, anon, authenticated;
grant execute on function public.evidence_orphans(interval) to service_role;

-- Registration looks rows up by path; the orphan sweep anti-joins on it.
create unique index if not exists evidence_files_storage_path_uq
  on public.evidence_files (storage_path);
