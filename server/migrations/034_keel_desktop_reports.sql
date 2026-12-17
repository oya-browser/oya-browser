-- An explicit desktop opt-in is independent of version, license and historical activity.
-- Never infer consent from a presence record or backfill a legacy usage day.
alter table oya_browser.keel_usage add column if not exists report_source text;
alter table oya_browser.keel_installs add column if not exists report_source text;
