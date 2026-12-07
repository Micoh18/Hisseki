-- Atomic replacement of a work's timelapse markers (PUT /api/works/markers).
-- PostgREST runs each call in one transaction, so delete + insert either both
-- apply or neither does. Only the service role may call it.

create or replace function public.replace_timelapse_markers(p_work_id uuid, p_markers jsonb)
returns setof public.timelapse_markers
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if jsonb_typeof(p_markers) <> 'array' then
    raise exception 'p_markers must be a JSON array' using errcode = '22023';
  end if;

  delete from public.timelapse_markers where work_id = p_work_id;

  return query
  insert into public.timelapse_markers (work_id, milestone_index, at_seconds)
  select p_work_id,
         (m ->> 'milestone_index')::integer,
         (m ->> 'at_seconds')::numeric(10, 3)
  from jsonb_array_elements(p_markers) as m
  returning *;
end;
$$;

revoke execute on function public.replace_timelapse_markers(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.replace_timelapse_markers(uuid, jsonb) to service_role;
