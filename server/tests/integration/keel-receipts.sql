-- Run with psql -X -f against an empty, disposable PostgreSQL database.
-- Older receivers always attempt the insert, even when their later timestamp guard skips the update.
\set ON_ERROR_STOP on
begin;
-- Refuse to touch an existing application's schema, even within the transaction.
create schema oya_browser;
\ir ../../migrations/postgres/000_bootstrap.sql
\ir ../../migrations/024_keel_usage.sql
\ir ../../migrations/026_keel_activity.sql
\ir ../../migrations/034_keel_desktop_reports.sql
set local search_path = oya_browser;
insert into keel_installs(install_id, first_seen, last_seen, version, os, license_id)
values ('roll-prior','2026-10-01','2026-10-01','1.0.0','linux','original');

insert into keel_install_sources (install_id,source,first_seen,last_seen,version,os)
select id,'desktop-opt-in','2026-10-04','2026-10-04','2.0.0','linux'
from (values ('roll-only'), ('roll-prior'), ('roll-late')) ids(id);
insert into keel_installs(install_id,first_seen,last_seen,version,os,report_source,source_seen_at)
select install_id,first_seen,last_seen,version,os,source,last_seen
from keel_install_sources where install_id like 'roll-%' and source='desktop-opt-in'
on conflict(install_id) do update set
 last_seen=excluded.last_seen, version=excluded.version, license_id=null,
 report_source=excluded.report_source, source_seen_at=excluded.source_seen_at;
insert into keel_usage(install_id,day,steps,os,version,received_at,report_source)
select install_id,'2026-10-03',5,os,version,last_seen,source
from keel_install_sources where install_id like 'roll-%' and source='desktop-opt-in';

-- Older nodes have no source columns. Their conditional combined update cannot supersede October 4.
insert into keel_installs(install_id,first_seen,last_seen,version,os,license_id)
values ('roll-late','2026-10-03','2026-10-03','1.0.1','linux',null),
       ('roll-prior','2026-10-03','2026-10-03','1.0.1','linux',null)
on conflict(install_id) do nothing;
insert into keel_installs(install_id,first_seen,last_seen,version,os,license_id)
values ('roll-late','2026-10-02','2026-10-02','1.0.0','linux','stale'),
       ('roll-prior','2026-10-02','2026-10-02','1.0.0','linux','stale')
on conflict(install_id) do nothing;

-- Cluster deployments run both migrations again, including the original usage-to-presence backfill.
\ir ../../migrations/026_keel_activity.sql
\ir ../../migrations/034_keel_desktop_reports.sql
do $$
begin
  if exists(select from keel_install_sources where install_id='roll-only' and source='legacy') then
    raise exception 'migration copied desktop activity to legacy';
  end if;
  if (select count(*) from keel_install_sources where install_id in ('roll-prior','roll-late')
      and source='legacy' and last_seen='2026-10-03' and license_id is null and version='1.0.1'
      and first_seen=case install_id when 'roll-prior' then '2026-10-01'::timestamptz else '2026-10-02'::timestamptz end) <> 2 then
    raise exception 'lost a delayed legacy receipt or restored an old license';
  end if;
end;
$$;
rollback;
