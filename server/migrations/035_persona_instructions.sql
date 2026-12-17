/** Per-profile guidance is sealed separately and never written by profile autosaves. */
alter table oya_browser.personas add column if not exists agent_instructions text;
