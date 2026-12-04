-- Deleting a Covenant for good, and deleting one Past Covenant.
-- Applied 2026-12-04 (v2.4).
--
-- delete_covenant_run(run, expected_revision): any member of the room may
--   delete it, but only if their phone has the latest save (same revision
--   check as every save). Deletes the runs row; its members and Past
--   Covenants go with it (existing ON DELETE CASCADE), and any automatic save
--   history for it (public.run_revisions, if that table exists). What's kept:
--   one line in public.deleted_runs (run id, room code, when, who) with no run
--   data, so the partner's phone can tell "deleted" apart from "can't reach
--   the server" and empty its slot instead of retrying forever.
-- covenant_run_deleted(run): read-only; true only when that line exists.
-- delete_covenant_archive(archive): any member of the archive's room.

create table if not exists public.deleted_runs (
  run_id uuid primary key,
  join_code text,
  deleted_at timestamptz not null default now(),
  deleted_by text
);
alter table public.deleted_runs enable row level security;
revoke all on table public.deleted_runs from anon, authenticated;

create or replace function public.delete_covenant_run(p_run_id uuid, p_expected_revision bigint)
returns table (success boolean, revision bigint)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_name text;
  v_code text;
  v_revision bigint;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select m.display_name into v_name from public.run_members m
  where m.run_id = p_run_id and m.user_id = v_user;
  if not found then raise exception 'Not a member of this Covenant'; end if;

  select r.revision, r.join_code into v_revision, v_code
  from public.runs r where r.id = p_run_id for update;
  if not found then raise exception 'Covenant not found'; end if;

  if v_revision <> p_expected_revision then
    return query select false, v_revision;
    return;
  end if;

  insert into public.deleted_runs (run_id, join_code, deleted_by)
  values (p_run_id, v_code, v_name)
  on conflict (run_id) do nothing;
  if to_regclass('public.run_revisions') is not null then
    execute 'delete from public.run_revisions where run_id = $1' using p_run_id;
  end if;
  delete from public.runs r where r.id = p_run_id;

  return query select true, v_revision;
end;
$$;
revoke all on function public.delete_covenant_run(uuid, bigint) from public, anon;
grant execute on function public.delete_covenant_run(uuid, bigint) to authenticated;

create or replace function public.covenant_run_deleted(p_run_id uuid)
returns table (deleted boolean, deleted_at timestamptz, deleted_by text)
language sql
stable
security definer
set search_path = public
as $$
  select true, d.deleted_at, d.deleted_by from public.deleted_runs d where d.run_id = p_run_id
  union all
  select false, null::timestamptz, null::text
  where not exists (select 1 from public.deleted_runs d where d.run_id = p_run_id)
$$;
revoke all on function public.covenant_run_deleted(uuid) from public, anon;
grant execute on function public.covenant_run_deleted(uuid) to authenticated;

create or replace function public.delete_covenant_archive(p_archive_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_run uuid;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select a.run_id into v_run from public.run_archives a where a.id = p_archive_id;
  if not found then raise exception 'Past Covenant not found'; end if;
  if not exists (select 1 from public.run_members m where m.run_id = v_run and m.user_id = v_user) then
    raise exception 'Not a member of this Covenant';
  end if;
  delete from public.run_archives a where a.id = p_archive_id;
  return true;
end;
$$;
revoke all on function public.delete_covenant_archive(uuid) from public, anon;
grant execute on function public.delete_covenant_archive(uuid) to authenticated;
