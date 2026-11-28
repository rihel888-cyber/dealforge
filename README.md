# DealForge AI

Standalone Next.js application for DealForge property discovery and Scout operations.

## Run locally

1. Install Node.js 20.9 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local` and fill in the values locally. Never commit `.env.local` or `SUPABASE_CREDENTIALS.txt`.
4. Apply `supabase/migrations/202611280001_dealforge_scout.sql` to the Supabase project.
5. Run `npm run dev` and open `http://localhost:3000`.

Scout scheduled scans use `.github/workflows/dealforge-scout.yml`. Add `SUPABASE_URL` and `SUPABASE_SECRET_KEY` as GitHub Actions repository secrets after the project is published.
