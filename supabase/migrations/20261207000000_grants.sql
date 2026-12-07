-- New Supabase projects no longer grant table privileges to API roles by default.
-- RLS still decides which rows are visible; these grants only open the door.

grant usage on schema public to anon, authenticated, service_role;

-- Public, read-only data (rows filtered by the RLS policies in the init migration).
grant select on public.artists, public.works, public.evidence_files, public.timelapse_markers
  to anon, authenticated;

-- Trusted server code only. reports and moderation_actions stay invisible to anon.
grant select, insert, update, delete on all tables in schema public to service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
