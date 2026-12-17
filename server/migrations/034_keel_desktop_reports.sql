-- An explicit desktop opt-in is independent of version, license and historical activity.
-- Never infer consent from a presence record or backfill a legacy usage day.
alter table oya_browser.keel_usage add column if not exists report_source text;
alter table oya_browser.keel_installs add column if not exists report_source text;
alter table oya_browser.keel_installs add column if not exists source_seen_at timestamptz;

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

-- Old receivers try to insert before updating combined presence. Capture the attempt even if a
-- newer desktop check-in has already won and both combined writes would leave the row unchanged.
create or replace function oya_browser.keep_keel_legacy_receipt() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Migration 026 also inserts without a marker on every deploy. It copies the latest usage row.
  if new.first_seen <> new.last_seen or exists (
    select 1 from oya_browser.keel_usage u where u.install_id = new.install_id
      and u.report_source = 'desktop-opt-in' and u.received_at = new.last_seen
      and u.version = new.version and u.os = new.os and u.license_id is not distinct from new.license_id
  ) then
    return new;
  end if;

  insert into oya_browser.keel_install_sources as prior
    (install_id, source, first_seen, last_seen, version, os, license_id)
  values (new.install_id, 'legacy', new.last_seen, new.last_seen, new.version, new.os, new.license_id)
  on conflict (install_id, source) do update set
    last_seen = excluded.last_seen, version = excluded.version, os = excluded.os, license_id = excluded.license_id
  where prior.last_seen < excluded.last_seen;
  update oya_browser.keel_install_sources set first_seen = new.last_seen
    where install_id = new.install_id and source = 'legacy' and first_seen > new.last_seen;
  return new;
end;
$$;

drop trigger if exists keep_keel_legacy_receipt on oya_browser.keel_installs;
create trigger keep_keel_legacy_receipt before insert on oya_browser.keel_installs
for each row when (new.source_seen_at is null and new.report_source is null)
execute function oya_browser.keep_keel_legacy_receipt();
