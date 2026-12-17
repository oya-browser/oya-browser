-- An explicit desktop opt-in is independent of version, license and historical activity.
-- Never infer consent from a presence record or backfill a legacy usage day.
alter table oya_browser.keel_usage add column if not exists report_source text;
alter table oya_browser.keel_usage add column if not exists last_desktop_fill text;
alter table oya_browser.keel_installs add column if not exists report_source text;

-- An installation can change senders without losing its earlier receipt or reported license.
-- The original one-row-per-install table remains the combined view for older clients.
create table if not exists oya_browser.keel_install_sources (
  install_id text not null,
  source text not null check (source in ('legacy', 'desktop-opt-in')),
  first_seen timestamptz not null,
  last_seen timestamptz not null,
  version text not null,
  os text not null,
  license_id text,
  primary key (install_id, source),
  check (source = 'legacy' or license_id is null)
);
grant all on oya_browser.keel_install_sources to service_role;
alter table oya_browser.keel_install_sources enable row level security;

-- A deployment can rerun this migration. Only seed historical records, never replace later receipts.
insert into oya_browser.keel_install_sources (install_id, source, first_seen, last_seen, version, os, license_id)
select install_id, 'legacy', first_seen, last_seen, version, os, license_id
from oya_browser.keel_installs
where report_source is null
on conflict (install_id, source) do nothing;

-- During rollout or rollback an older receiver writes only the combined row. It cannot clear
-- a previous desktop marker. A new receiver always writes its own source before the combined row.
create or replace function oya_browser.keep_keel_legacy_receipt() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.report_source is not null and not exists (
    select 1 from oya_browser.keel_install_sources
    where install_id = new.install_id and source = 'desktop-opt-in' and last_seen < new.last_seen
  ) then
    return null;
  end if;

  insert into oya_browser.keel_install_sources as prior
    (install_id, source, first_seen, last_seen, version, os, license_id)
  values (new.install_id, 'legacy', new.last_seen, new.last_seen, new.version, new.os, new.license_id)
  on conflict (install_id, source) do update set
    last_seen = excluded.last_seen, version = excluded.version, os = excluded.os, license_id = excluded.license_id
  where prior.last_seen < excluded.last_seen;
  return null;
end;
$$;

drop trigger if exists keep_keel_legacy_receipt on oya_browser.keel_installs;
create trigger keep_keel_legacy_receipt after insert or update of last_seen on oya_browser.keel_installs
for each row execute function oya_browser.keep_keel_legacy_receipt();

-- Older receivers fill missing values by installation and day alone. A desktop retry names
-- the measurement it supplies. Each field can be filled only once, so the name must change.
create or replace function oya_browser.guard_keel_desktop_fill() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.last_desktop_fill is not distinct from old.last_desktop_fill then
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_keel_desktop_fill on oya_browser.keel_usage;
create trigger guard_keel_desktop_fill before update of runtime_ms, project_ids on oya_browser.keel_usage
for each row when (old.report_source = 'desktop-opt-in')
execute function oya_browser.guard_keel_desktop_fill();
