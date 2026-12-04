-- Automatic save history for every Covenant run.
-- Applied 2026-12-04, then seeded once with every run's current state
-- (insert ... select from runs on conflict do nothing), so each run had a
-- restore point before its next save. Every time a run's state changes, the version it replaced
-- is copied into public.run_revisions (the newest 200 per run are kept). Nothing
-- in the app reads or writes this table; it is for putting a run back after a
-- mistake, by hand:
--   select revision, saved_at from public.run_revisions where run_id = '<run id>' order by revision desc limit 20;
--   select * from public.tc_restore_run_revision('<run id>', <revision>);
-- A restore is saved as a new revision, so both phones pick it up through
-- realtime, and the state it replaced is kept in the history too.
-- Safety: the copy runs after the save inside its own sub-transaction; if it
-- ever fails, the save still goes through and Postgres logs a warning.
-- No foreign key to public.runs on purpose: history outlives the run row
-- (runs.created_by cascades from auth.users).

create table if not exists public.run_revisions (
  run_id uuid not null,
  revision bigint not null,
  state jsonb not null,
  saved_at timestamptz not null default now(),
  primary key (run_id, revision)
);
alter table public.run_revisions enable row level security;
-- No policies: players' phones can neither read nor write it.
revoke all on table public.run_revisions from anon, authenticated;

create or replace function public.tc_keep_run_revision()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.state is distinct from new.state then
    begin
      insert into public.run_revisions (run_id, revision, state, saved_at)
      values (old.id, old.revision, old.state, coalesce(old.updated_at, now()))
      on conflict (run_id, revision) do nothing;
      delete from public.run_revisions
      where run_id = old.id and revision < new.revision - 200;
    exception when others then
      raise warning 'run_revisions: % (the save itself went through)', sqlerrm;
    end;
  end if;
  return new;
end;
$$;
revoke all on function public.tc_keep_run_revision() from public, anon, authenticated;

drop trigger if exists tc_keep_run_revision on public.runs;
create trigger tc_keep_run_revision
  after update of state on public.runs
  for each row execute function public.tc_keep_run_revision();

create or replace function public.tc_restore_run_revision(p_run_id uuid, p_revision bigint)
returns table (restored_revision bigint, new_revision bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state jsonb;
begin
  select rr.state into v_state from public.run_revisions rr
  where rr.run_id = p_run_id and rr.revision = p_revision;
  if not found then
    raise exception 'No saved revision % for run %', p_revision, p_run_id;
  end if;
  return query
    update public.runs as r
    set state = v_state, revision = r.revision + 1, updated_at = now()
    where r.id = p_run_id
    returning p_revision, r.revision;
end;
$$;
revoke all on function public.tc_restore_run_revision(uuid, bigint) from public, anon, authenticated;
