/** Seconds a key's agent runs spent on the deployment's own model: the free plan's daily minutes are counted from it. */
alter table oya_browser.usage add column if not exists hosted_llm_seconds bigint not null default 0;
