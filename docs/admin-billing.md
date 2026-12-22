# Admin plan access and usage grants

Hosted checkout prices are configured by `STRIPE_PRICES_STARTER` and
`STRIPE_PRICES_GROWTH`: the current base price comes first, followed by the
four metered prices. Preserve every previously sold base price in
`STRIPE_LEGACY_BASE_PRICES_STARTER` or `STRIPE_LEGACY_BASE_PRICES_GROWTH`.

Developer and Startup are no longer sold. Keep their `STRIPE_PRICES_*` and
`STRIPE_LEGACY_BASE_PRICES_*` settings while anyone is subscribed to them:
without them, a subscriber drops to Free at the next webhook. To move one to
Starter or Growth, replace the base price on their existing subscription in
Stripe and invoice immediately. Never open a second subscription.

Each payment for Starter or Growth also issues a self-hosted license key, shown
on the customer's billing page. A full refund or a dispute revokes the key that
payment issued and leaves the plan running. Complimentary access issues no key.

These extra IDs keep existing subscriptions on their paid plan when Stripe
sends a webhook; they are never added to a new checkout.

Before changing a checkout bundle, deploy compatibility with both old and new
base IDs recognized on every replica. Replace only the base ID, keeping
metered prices unchanged. Keep both generations recognized during rollback.
Changing a checkout bundle does not migrate existing subscriptions or invoices.
The development deployment does not enable hosted Stripe billing; do not add
the production Stripe key there as part of a price change.

In **Admin → Customers**, look up the customer's email. Their customer panel
contains **Plan access** and **Extra allowance**. Both actions require a reason
and the existing administrator authentication (including MFA when configured).

- **Plan access** sets Free, Starter, Growth, Developer or Startup access until an administrator
  chooses **Follow subscription**. This is an access override; it does not create,
  change or cancel a Stripe subscription or its charges. Complimentary access
  stops at the selected plan's included allowances. Hosted AI credit can be
  granted separately. Stripe webhooks cannot overwrite the override.
- **Extra allowance** grants cloud hours and hosted AI cost in USD for the
  customer's current billing period. Multiple grants add together. Unused grants
  expire at the next period; they do not carry forward. Raw usage is preserved.
  Grants extend admission limits and reduce usage not yet reported to Stripe.
  Already reported usage and existing invoices are not refunded or reversed.
- The panel lists grants for the current period with amounts, dates and reasons.
  Grants persist with the issuing administrator. The audit log records both plan
  changes and grants. Retrying the same grant request id cannot issue it twice.

Deploy `server/migrations/022_admin_billing.sql` and `037_starter_growth_plans.sql` through the normal migration
runner before starting the updated server on Postgres/Supabase. Hosted dev and production workflows apply this additive migration before rollout.
SQLite creates the new tables on startup. No live billing changes are made by the migration.

API: `PUT /api/admin/users/:id/plan` accepts `{plan, reason}` (`plan: null`
restores the subscription). `POST /api/admin/users/:id/grants` accepts
`{requestId, hours, credits, reason}`; `requestId` must be a UUID v4, and at least
one amount must be positive. Reuse a request id only for an identical retry.
