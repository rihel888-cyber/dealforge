# DealForge Scout: Supabase setup

This guide connects DealForge Scout to a free Supabase database and enables its GitHub Actions scan workflow. You will copy two values from your own Supabase project. **No credentials are included in this guide.**

## 1. Create a free Supabase project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard) and create an account or sign in.
2. Choose **New project**. If asked to create or select an organization, choose the Free plan.
3. Enter a project name, such as `DealForge Scout`.
4. Create a strong database password and save it somewhere private. **This database password is not one of the two values DealForge needs.**
5. Choose a region near you, then create the project. Wait until Supabase reports that the project is ready.

Supabase currently includes free projects on its Free plan. Review its [plan details](https://supabase.com/docs/guides/platform/billing-on-supabase) before creating a project.

## 2. Copy the Project URL

1. Open your project in the Supabase dashboard.
2. Select **Connect** near the top of the project page. You can also look under **Project Settings → API Keys** or **Integrations → Data API**, depending on the dashboard layout.
3. Copy the value named **Project URL**. It looks like `https://abcdefgh.supabase.co`.
4. Copy the whole URL, including `https://`. Do not add `/rest/v1`.

This is the value for `SUPABASE_URL`. Supabase documents the Project URL and key locations in its [API key guide](https://supabase.com/docs/guides/getting-started/api-keys).

## 3. Copy the server-side Secret API key

1. In the project dashboard, open **Project Settings → API Keys**.
2. Select the **Secret API keys** section or tab.
3. Copy the `default` secret key. It normally begins with `sb_secret_`.
4. If no secret key exists yet, use **Create new API keys** and create one, then copy its secret value.

Use the **Secret API key**, not the publishable key (`sb_publishable_...`), not the database password, and not the anon key. The secret grants elevated database access and must stay on the server. Supabase recommends keeping it out of browsers and source control. See [Supabase key safety guidance](https://supabase.com/docs/guides/getting-started/api-keys).

The exact values you need are:

| Environment name | Supabase value to copy |
| --- | --- |
| `SUPABASE_URL` | **Project URL**, including `https://` |
| `SUPABASE_SECRET_KEY` | The **default Secret API key**, usually beginning `sb_secret_` |

Do not send these values in chat, email, screenshots, or support tickets. Do not paste them into application source files or commit them to GitHub.

## 4. Apply DealForge's database migration

Apply this exact file:

`supabase/migrations/202611280001_dealforge_scout.sql`

1. In Supabase, open **SQL Editor** and choose **New query**.
2. Open the migration file above from the DealForge project folder in a text editor.
3. Copy the entire file and paste it into the new Supabase SQL query.
4. Select **Run**. Wait for the success message.
5. Open **Table Editor** and confirm that tables beginning with `scout_` were created. The migration is additive; it creates Scout tables and seeds the HUD and manual-review GSA sources.

If Supabase reports an error, do not repeatedly run selected fragments. Read the error and check the troubleshooting section below. The migration uses `IF NOT EXISTS` and `ON CONFLICT DO NOTHING` so it can be safely re-applied after correcting a setup issue.

## 5. Configure your local DealForge environment

The application uses Next.js, which reads local environment variables from **`.env.local` in the project root**—the same folder as `package.json`.

1. In the project folder, copy `.env.example` and name the copy `.env.local`.
2. Open `.env.local` in Notepad or another text editor.
3. Find these existing lines and paste your own values after the equals signs:

```dotenv
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=sb_secret_your_actual_key
```

The text after `=` above is an example shape only. Replace it with the two values from your project. Do not add quotes or spaces around the values.

4. Save `.env.local`.
5. Restart the DealForge development server if it is already running. From the project folder, run `npm.cmd run dev`, then open `http://localhost:3000/dealforge` and select **Scout**.
6. Look for **Supabase connected** in Scout. If it reports browser-only storage or a database error, see troubleshooting.

This project now has a `.gitignore` entry for `.env.local` and `.env.*.local`. Keep your real values in `.env.local`; `.env.example` should contain blank placeholders only.

## 6. Add the same two values to GitHub Actions

The workflow needs the values as repository secrets so the scheduled runner can connect to Supabase.

1. Push the DealForge project—including the migration and workflow file—to your GitHub repository's **default branch**.
2. On GitHub, open the repository and choose **Settings → Secrets and variables → Actions**.
3. Choose **New repository secret**.
4. For the first secret, enter the name `SUPABASE_URL`, paste the Project URL as its value, then save it.
5. Choose **New repository secret** again.
6. Enter the name `SUPABASE_SECRET_KEY`, paste the Secret API key as its value, then save it.
7. Confirm the two names are spelled exactly as shown. GitHub hides saved secret values afterward; that is expected.

The project workflow reads those exact names. GitHub's [repository secret instructions](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets) show the current menu path. Never put either value in a workflow YAML file or in a commit.

## 7. Run Scout once manually

The exact workflow name is **DealForge Scout**. Its file is:

`.github/workflows/dealforge-scout.yml`

1. In GitHub, open the repository's **Actions** tab.
2. Select **DealForge Scout** from the workflow list.
3. Choose **Run workflow**.
4. Select the default branch and leave **Scan mode** set to `manual`.
5. Choose **Run workflow** and wait for the run to finish.

The workflow runs `scripts/scout/runner.mjs`. A successful run prints a JSON scan summary with fields such as `recordsReceived`, `newRecords`, `updatedRecords`, `duplicateMatches`, and `rejectedRecords`.

## 8. Verify saved records and turn on the schedule

1. In DealForge, open **Scout**. The imported-record count and scan history should show the completed scan. The workflow also saves properties, source provenance, and the scan summary in Supabase.
2. In Supabase **Table Editor**, check `scout_scan_runs`, `scout_properties`, and `scout_property_provenance`. `scout_scan_runs` should contain a successful row; `scout_properties` should contain HUD records.
3. Back in Scout, choose **hourly**, **daily**, or **weekly** under **Automation settings**. The default is **Manual only**.
4. Wait for the workflow to run, then confirm a successful **scheduled** entry appears in Scout history before treating recurring scans as active.

The workflow checks once an hour at minute 17 UTC and applies each workspace's selected cadence. GitHub scheduled jobs must be on the default branch and may be delayed. The workflow file alone does not mean that scheduled scans have been enabled.

## Troubleshooting

| What you see | What to check |
| --- | --- |
| Scout says Supabase is not configured | Confirm `.env.local` is in the project root, the two variable names are exact, and the development server was restarted. |
| URL or network error | Copy the Project URL again. It should start with `https://` and end with `.supabase.co`; do not append `/rest/v1`. |
| Unauthorized or permission error | Use the **Secret API key** (`sb_secret_...`), not the publishable/anon key or database password. Check for missing characters or extra spaces. |
| Missing `scout_*` table or relation | Apply the complete migration file in Section 4 to this same Supabase project. |
| GitHub says scan skipped because configuration is missing | Check that both repository secret names are exact and available to this repository's Actions workflow. Do not create them as ordinary variables. |
| Workflow is not listed in Actions | Confirm `.github/workflows/dealforge-scout.yml` has been pushed to the repository's default branch and that GitHub Actions is enabled. |
| Manual workflow run says no enabled source | In Scout's source registry, make sure the HUD source is active. The GSA candidate is manual-review only. |
| Run succeeds but adds zero new records | The scan may have matched existing records. Check the summary's duplicate, updated, and unchanged counts. |
| A scheduled run is skipped | Check that Scout's frequency is not **Manual only**. Choose the manual workflow option for an immediate scan. |

If a Secret API key is accidentally committed or shared, rotate it in **Project Settings → API Keys** and update both `.env.local` and the GitHub repository secret.
