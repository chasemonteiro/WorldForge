-- Run safety, 2026-12-04 (v2.5).
--
-- 1. A sign-in can't take a run with it. runs.created_by used to be
--    ON DELETE CASCADE from auth.users, so deleting the (anonymous) account
--    that created a room would silently delete the room, its members and its
--    Past Covenants. Now such a delete is refused while the account owns a
--    run. Deleting a run on purpose (delete_covenant_run) is unaffected.
--
-- 2. undo_covenant_save(run, expected_revision): puts back the version the
--    latest save replaced (from public.run_revisions, see run-revisions.sql)
--    as a new revision, so both phones pick it up through realtime. Only a
--    member; only if nobody has saved since (expected_revision); only within
--    five minutes of that save. Undoing twice in a row puts the action back.

alter table public.runs drop constraint if exists runs_created_by_fkey;
alter table public.runs
  add constraint runs_created_by_fkey foreign key (created_by)
  references auth.users(id) on delete restrict;

create or replace function public.undo_covenant_save(p_run_id uuid, p_expected_revision bigint)
returns table (success boolean, state jsonb, revision bigint)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_state jsonb;
  v_revision bigint;
  v_updated timestamptz;
  v_previous jsonb;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if not exists (select 1 from public.run_members m where m.run_id = p_run_id and m.user_id = v_user) then
    raise exception 'Not a member of this Covenant';
  end if;

  select r.state, r.revision, r.updated_at into v_state, v_revision, v_updated
  from public.runs r where r.id = p_run_id for update;
  if not found then raise exception 'Covenant not found'; end if;

  if v_revision <> p_expected_revision then
    return query select false, v_state, v_revision;
    return;
  end if;
  if v_updated < now() - interval '5 minutes' then
    raise exception 'Too late to undo that';
  end if;

  select rr.state into v_previous from public.run_revisions rr
  where rr.run_id = p_run_id and rr.revision = v_revision - 1;
  if not found then raise exception 'Nothing to undo'; end if;

  update public.runs as r
  set state = v_previous, revision = r.revision + 1, updated_at = now()
  where r.id = p_run_id
  returning r.state, r.revision into v_state, v_revision;

  return query select true, v_state, v_revision;
end;
$$;
revoke all on function public.undo_covenant_save(uuid, bigint) from public, anon;
grant execute on function public.undo_covenant_save(uuid, bigint) to authenticated;
