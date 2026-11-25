# StoryWalk backend implementation handoff

Implement and deploy the StoryWalk backend using the existing Supabase project and the files under `supabase/functions/`. Do not move secrets or database writes into the mobile app.

## What exists already

- `storywalk-sync` is the authenticated API for loading, syncing, and deleting a parent's app state. It validates the Supabase user and calls the restricted PostgreSQL functions.
- `audiobestand-sas-url` authenticates a user, looks up the audiobook's `storage_path`, and creates a short-lived, read-only Azure Blob SAS URL.
- `audiobestand-sas-url/sas.ts` signs the SAS URL using the Azure storage account key.
- `supabase/migrations/20261125120000_backend_sync.sql` creates the new PostgreSQL schema, security policies, and backend-only functions.

The mobile app invokes `storywalk-sync` for application data and `audiobestand-sas-url` when it needs an audio download URL. Supabase Auth remains the identity provider.

## Required backend behavior

1. Deploy both existing Edge Functions. Confirm each endpoint rejects missing/invalid user sessions and never returns server credentials.
2. Keep `SUPABASE_SERVICE_ROLE_KEY` and all Azure credentials in Edge Function secrets only. Never expose them in app configuration, responses, logs, or database rows.
3. Use `storywalk-sync` as the only client route for account-state synchronization and account deletion. Preserve its DTO validation, conflict merge, and parent ownership checks.
4. For audio downloads, look up the audiobook by its `code`, resolve its Azure blob location, and return a read-only SAS URL with a short expiry. Do not store or return an Azure account key.
5. Add a trusted/admin-only upload workflow if backend-managed audio uploads are required. It should upload the file to the private Azure container first, then save the resulting durable blob location and metadata in `public.audiobooks`. Do not let an ordinary authenticated parent upload arbitrary files.
6. Make sure a failed Azure upload does not create a database row that looks ready to download; report failures explicitly and avoid logging secrets or SAS query strings.
7. Test deployment and the full flow with a private test blob: authenticated request -> valid temporary SAS URL -> successful Azure download; unauthenticated request -> 401; unknown audiobook -> 404.

## Azure location stored in Supabase

The current schema calls the location column `audiobooks.storage_path`; the current download function expects a path **inside** the configured container, such as `grote-bos` (the function adds `/<chapter>.mp3`). The container defaults to `luisterboeken`.

Store a stable blob path, not a time-limited SAS URL. If the project requirement is to store a full canonical Azure URL instead, update the SQL schema and both upload/download code paths together: validate that the URL points to the configured Azure account and private container, extract/use its blob path, and still generate a fresh SAS URL server-side. Never persist a SAS URL or accept an arbitrary client-provided URL as a trusted blob location.

The current Edge Function only generates download links; it does **not** upload audio files to Azure. Upload support and the app's local download/playback integration are separate implementation work.

## Deployment

From the repository root, link the Supabase CLI to the intended project and deploy:

```powershell
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase functions deploy storywalk-sync
npx supabase functions deploy audiobestand-sas-url --no-verify-jwt
```

Set these Supabase Edge Function secrets:

- `AZURE_STORAGE_ACCOUNT`
- `AZURE_STORAGE_KEY`
- `AZURE_STORAGE_CONTAINER` (optional; defaults to `luisterboeken`)

The audiobook function uses `--no-verify-jwt` because it verifies the user's Supabase token itself. Keep that in place unless the function's authentication implementation is changed and tested.

## Database setup

Run `supabase-sql-editor.sql` in Supabase SQL Editor before deploying the functions. Review the migration's note about legacy data and back up any production database first. Do not paste Edge Function TypeScript into SQL Editor.
