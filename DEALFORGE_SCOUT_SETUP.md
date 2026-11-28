# DealForge Scout operations

## Connect Supabase

1. Create a Supabase project and apply `supabase/migrations/202611280001_dealforge_scout.sql` in its SQL Editor. The migration is additive and creates new Scout tables; it does not alter browser storage.
2. Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the server environment. The legacy `SUPABASE_SERVICE_ROLE_KEY` is accepted during migration. Never expose either secret through a `NEXT_PUBLIC_` variable.
3. Open DealForge. On first connection, existing browser imports, sources, scan history, alert criteria, notification state, and saved deal IDs are copied into the database. Existing browser data is retained.

The current application has no sign-in system. Scout therefore creates a signed, HttpOnly per-browser workspace cookie. Saved deals and alerts persist for that browser workspace; they are not tied to a verified person or account and do not follow the user to another device. Property inventory and scheduled-source results are shared source records. All database tables have RLS enabled and deny browser roles; only the server-side Supabase secret accesses them.

## Enable scheduled scans

1. Merge `.github/workflows/dealforge-scout.yml` to the repository's default branch.
2. Add repository Actions secrets `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (or the legacy service-role key).
3. Enable GitHub Actions and run **DealForge Scout** once with `workflow_dispatch` to check the database connection.
4. In Scout, choose hourly, daily, or weekly. The workflow checks hourly and reads each workspace cadence before running. The selected state scope and record cap are applied by the HUD adapter.
5. Confirm a `scheduled` success in Scout history before describing automatic scanning as active.

The workflow has an hourly UTC trigger and a manual dispatch path. GitHub can delay scheduled runs during load; scheduled workflows run from the default branch, and public-repository schedules may be disabled after 60 days without repository activity. A workflow file in a working tree is not deployed or active until the repository settings and secrets are configured.

## Sources and email

HUD eGIS step 6 is the only automatic property source currently enabled. It reports public listing status and location but not asking price or ARV. The GSA Real Property Utilization & Disposal portal is registered as inactive and manual-only because an approved machine-readable feed was not verified. The annual GSA Federal Real Property Profile describes government assets, not current sale availability, so Scout does not import it as an opportunity feed.

Email destinations can be saved with a workspace's automation settings. Matching email events are stored in `scout_notifications` with `pending_email_provider` delivery status. No email is sent yet; an SMTP or email-provider delivery worker, credentials, and verified sender domain still need configuration. In-app notifications work without those credentials.
