# Delivery and identity upgrade

## Existing installation at 527e4a7

1. Back up PostgreSQL. Rehearse on a copy and check that the API and worker database roles own the application tables or have the required access with RLS enabled. Keep Supabase email confirmation enabled. Check that customer sign-in and the web app's `CUSTOMER_PORTAL_ORIGIN` rewrite work before switching signup links. Links now require a verified, public business and a verified customer account.
2. Check for duplicate identities using the following read-only queries. Review returned customer IDs within each business and reconcile their ownership, loyalty history and consent before deployment. The migration stops on duplicates and never merges profiles. Review any old signup or email changes with unclear consent, including linked accounts whose address differs from the verified Supabase address. Historic consent cannot be reconstructed from the current flag.

```sql
SELECT "businessId", array_agg(id) AS customers
FROM public."Customer" WHERE nullif(trim(email), '') IS NOT NULL
GROUP BY "businessId", lower(trim(email)) HAVING count(*) > 1;

SELECT "businessId", array_agg(id) AS customers
FROM public."Customer" WHERE "userId" IS NOT NULL
GROUP BY "businessId", "userId" HAVING count(*) > 1;
```

3. Stop accepting new campaigns, let active deliveries finish, then pause the old API and workers. Inspect scheduled and retry jobs. Resolve outstanding old retries before cutover. Do not run old and new workers together.
4. As the database owner, run [20261215-delivery.sql](../packages/db/prisma/sql/20261215-delivery.sql) **once**. It normalizes customer emails, creates unique indexes and copies surviving sent and pending email usage for the last day. Then run [enable-row-level-security.sql](../packages/db/prisma/sql/enable-row-level-security.sql) to restrict all app tables and install normalization and consent triggers. Run both before restoring traffic. Check for errors after each script. Production upgrades should use these reviewed scripts instead of Prisma db push.
5. Deploy the matching API, worker, business app and customer portal. Keep live sending disabled via an empty production sender allowlist until ready. Confirm Supabase sign-in and verified enrollment with a controlled mailbox, check a subscription toggle, and verify row security and grants for both REST roles. Check the signed Resend webhook configuration. Only deliveries recorded with a provider ID can be correlated. Check historic spam complaints in Resend before enabling delivery. If prior quota usage is missing, keep sending disabled for a full 24-hour window.
6. Verify the new services, then restore approved senders. If verification fails, keep delivery paused. Restore the backup and previous application version together before reopening writes. Reconcile external sends before retrying anything.

## New installations

For an empty database, use the current Prisma schema directly and run [enable-row-level-security.sql](../packages/db/prisma/sql/enable-row-level-security.sql). Skip the one-time upgrade. Repeat the hardening step after schema changes, and add any new application tables to the script.

## Operator checks

Use the existing trusted backend terminal with its database credentials. These commands add no public admin endpoints.

- `npm run admin -- operations` shows unpublished jobs, sending campaigns, and activity during the last hour. Investigate growing backlogs, delivery failures or unusual enrollment volume.
- `npm run admin -- consent <businessId> <customerId>` shows the latest 100 email consent changes from trigger installation onward. Consent events carry internal IDs and source, without addresses. Review retention needs before rollout.
- `npm run admin -- audit` shows verification decisions. The business delivery log shows queue attempts, starts, cancellations, retries and results.

Complaint suppression is separate from each business's subscriptions. The quota ledger counts reservations even when a business is deleted. Expired reservations are removed on the next reservation. Automatic retries reuse a pending reservation. A manual retry after a failed provider attempt may need to wait for the rolling limit.

## Integration tests

Use disposable PostgreSQL 16 and Redis 7 services only. The test configuration targets loopback ports 55432 and 56379, PostgreSQL database `direconnect_test` and Redis database 14. The [CI workflow](../.github/workflows/ci.yml) contains the test-only service settings and schema setup. On an empty instance, run the workspace builds, apply the Prisma schema to that database, create the two test roles, run the repeatable hardening script and execute `npm run test:integration`. No real provider credentials are needed.
