-- Starter and Growth join the plans an administrator can grant. Reruns on every deploy, so the old rule is dropped
-- first; "if exists" because the server-only deploy does not create this table itself.
alter table if exists oya_browser.billing_overrides drop constraint if exists billing_overrides_plan_check;
alter table if exists oya_browser.billing_overrides
  add constraint billing_overrides_plan_check check (plan in ('free', 'starter', 'growth', 'developer', 'startup'));
