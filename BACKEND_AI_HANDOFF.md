# StoryWalk frontend integration handoff

The mobile app must use the NestJS API in the `storywalk backend` repository.
Supabase Auth remains the identity provider, but app data and audiobook
authorization/download-link requests go through NestJS. Do not have the app
write Supabase tables directly or call the old Supabase Edge Functions for
these operations.

The backend API contract and examples live in
`storywalk backend/FRONTEND_AI_HANDOFF.md`. Implement the frontend against that
contract; do not change the backend's endpoint or JSON names without updating
both projects together.

## Audio is one complete file

Treat each audiobook like a film: one metadata record and one complete audio
file. Do not create chapter audio requests, chapter-numbered blob paths, or
per-chapter downloads. For each audiobook:

1. Load title, description, cover metadata, duration, and file size from
   `GET /api/audiobooks` or `GET /api/audiobooks/{id}`. Use the UUID `id` for
   API, SQLite cache, and account-state references. The frontend has no
   bundled audiobook catalog or title-based content mapping.
2. Ask `POST /api/audiobooks/{id}/download-url` for a fresh temporary URL.
3. Use the returned URL to stream the complete file online or download the
   complete file from Azure for offline playback.
4. Save the downloaded file in device file storage; keep its local URI and
   download status in SQLite. Never save the SAS URL.

Older snapshots may contain step, chapter, unlock, and sticker gameplay fields.
The current frontend ignores those fields and does not send new gameplay
progress; keep any backend compatibility handling separate from audiobook
playback positions.

## Account and playback sync

- Send the Supabase Auth access token as `Authorization: Bearer <token>` on
  every NestJS API request.
- Use `POST /api/sync` for ping, loading the cloud snapshot, merging offline
  changes, syncing whole-audiobook playback positions, and account deletion.
- Keep using SQLite while offline. Do not discard queued changes until the API
  returns a successful sync response.
- A playback position is `childId`, `audiobookId` (UUID), `positionSeconds`,
  and `updatedAt`; it has no audio chapter index.
- Playback position state always uses audiobook UUIDs. Legacy progress-map keys
  and `seenUnlocks` are no longer used by the frontend.
- On a new device or after reinstall, fetch remote account state after
  authentication. On logout, clear the local account cache and downloaded
  account-specific content as the product flow requires.

## Database/data migration follow-up

The existing Supabase `audiobooks.storage_path` values may still be directory
paths such as `grote-bos/`. Update them to the complete blob name, such as
`grote-bos.mp3`, before requesting SAS URLs. Never store an Azure key or a
time-limited SAS URL in Supabase.

The legacy Supabase playback table/function may retain chapter-index and story
progress columns for compatibility. They are not used to segment audio; a
playback position is always relative to the complete file.

The NestJS backend requires server-side Supabase and Azure environment
variables. Keep service-role and Azure credentials out of Expo environment
variables, app bundles, and frontend source code.
