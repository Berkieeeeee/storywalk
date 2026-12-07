# Main Branch Porting Guide

## Purpose and baseline

Use this guide when bringing the points/rewards work from the older `Point_system` branch onto the working mainline. The safest approach is to treat mainline as the source of truth for shared files, then reapply the points feature as a focused addition.

Baseline inspected: branch `master`, commit `d3ff877`. This guide describes the checked-out source, not a promise that every README instruction matches the deployed backend.

## Mainline at a glance

- **Stack:** Expo SDK 58, React Native, TypeScript, Expo Router, NativeWind, and Supabase Auth. The app talks to a NestJS backend for account sync, audiobook catalog and audio operations.
- **Backend URL:** `EXPO_PUBLIC_BACKEND_URL`. The shared client in [`src/state/api.ts`](../src/state/api.ts) adds `/api` to the configured base URL. Configure the base URL without a trailing `/api`; avoid adding a second `/api` in endpoint paths.
- **Child routes:** the tabs are `index` and `schatten`, declared in [`src/app/kind/[id]/(tabs)/_layout.tsx`](../src/app/kind/%5Bid%5D/(tabs)/_layout.tsx). There is no `stickers` route in mainline. A tab declaration must correspond to a real route file, and screen names must remain unique.
- **Points:** the mainline app state and screens do not currently implement a points balance, reward catalog, or reward purchases. The `schatten` screen is the existing 3D-model gallery, not a points shop.

## What mainline already does

1. **Parent and child accounts**
   - Supabase Auth and parent/account state are coordinated through [`src/state/supabase.ts`](../src/state/supabase.ts), [`src/state/accounts.ts`](../src/state/accounts.ts), and [`src/state/AppState.tsx`](../src/state/AppState.tsx).
   - Child state includes identity, name/avatar, settings, steps, daily step/listening history, audiobook progress, seen unlocks, active story selection, and stickers.
   - Child records can be created locally and synchronized later; offline state must not be interpreted as a deliberate server-side deletion.

2. **Offline-first local database**
   - [`src/db/local.ts`](../src/db/local.ts) opens and repairs the local SQLite schema. [`src/db/migrations.ts`](../src/db/migrations.ts) defines its ordered migrations, and [`src/db/offline.ts`](../src/db/offline.ts) persists offline app state.
   - The local cache stores the latest remote baseline and a `remote_initialized` marker. On a fresh device, sync pulls server state before uploading local state. Preserve this guard: an empty, uninitialized database is not a request to delete every remote child.
   - The SQLite version is tracked with `PRAGMA user_version`. Do not edit or reorder migrations that may already have run on users' devices. Add any required schema change as a new migration at the end.
   - Some older reward-related local tables are legacy cleanup targets; do not assume they are durable storage for a new points feature. Prefer the backend as the authority and add a new local migration only if the feature genuinely needs persistent local tables.

3. **Account synchronization**
   - [`src/state/sync.ts`](../src/state/sync.ts) orchestrates initial load and ongoing synchronization. [`src/state/database.ts`](../src/state/database.ts) contains the backend operations, and [`src/state/dto.ts`](../src/state/dto.ts) defines request/response shapes.
   - The initial load establishes the remote baseline; later syncs compare that baseline with current local state. Update the baseline only after a successful server response.
   - Steps and listening time use the durable `pending_additive_events` outbox in [`src/db/additiveEvents.ts`](../src/db/additiveEvents.ts). Events have stable IDs, remain queued through failures, and are acknowledged only after backend confirmation. Server totals are reconciled with pending local events.
   - Playback positions synchronize separately by child and audiobook, with timestamps. Do not collapse this into account-state merging or discard newer local playback state during a failed request.
   - Some settings and audiobook selections/blocks are device-local. Keep them separate from account data unless the product explicitly changes that behavior.

4. **Audiobooks and offline playback**
   - [`src/state/audiobooks.ts`](../src/state/audiobooks.ts), [`src/db/audiobookStore.ts`](../src/db/audiobookStore.ts), and [`src/state/audiobookCompletion.ts`](../src/state/audiobookCompletion.ts) handle catalog data, local audio, progress, and completion behavior.
   - The app supports catalog refresh, audio downloads, offline playback, playback-position restoration, and completion-based unlocking. Signed download URLs/credentials must not be persisted as durable local data.
   - Keep audiobook UUIDs and the current progress/playback DTOs intact when adding reward calls.

5. **Steps and native walking detection**
   - Step totals and daily step records are handled by [`src/db/stappen.ts`](../src/db/stappen.ts) and the sync/outbox code. Native walking detection lives in `modules/storywalk-step-counter/`, with Expo config plugins in `plugins/withStepCounter.js` and `plugins/withR8ReflectionFix.js`.
   - Preserve the event outbox and native module integration. If points are awarded for a daily goal, award them from confirmed server-side goal progress and make the award idempotent; local step increments can be retried or arrive in batches.

6. **Child tabs and 3D gallery**
   - [`src/app/kind/[id]/(tabs)/schatten.tsx`](../src/app/kind/%5Bid%5D/(tabs)/schatten.tsx) contains the current 3D gallery and its model-viewer safeguards.
   - [`src/components/TabBar.tsx`](../src/components/TabBar.tsx) maps the child tabs. Keep its entries aligned with actual routes. Do not reintroduce a duplicate `schatten` screen or a nonexistent `stickers` route while merging points UI.

## Mainline code map

| Area | Mainline source of truth |
|---|---|
| App/account/child state and actions | [`src/state/AppState.tsx`](../src/state/AppState.tsx) |
| Authenticated API client and base URL | [`src/state/api.ts`](../src/state/api.ts) |
| API operations and sync DTOs | [`src/state/database.ts`](../src/state/database.ts), [`src/state/dto.ts`](../src/state/dto.ts) |
| Sync ordering, baselines, retries | [`src/state/sync.ts`](../src/state/sync.ts), [`src/state/storage.ts`](../src/state/storage.ts) |
| SQLite schema and migration runner | [`src/db/migrations.ts`](../src/db/migrations.ts), [`src/db/local.ts`](../src/db/local.ts) |
| Offline state and additive event outbox | [`src/db/offline.ts`](../src/db/offline.ts), [`src/db/additiveEvents.ts`](../src/db/additiveEvents.ts) |
| Audiobook catalog, downloads, playback | [`src/state/audiobooks.ts`](../src/state/audiobooks.ts), [`src/db/audiobookStore.ts`](../src/db/audiobookStore.ts) |
| Child tabs and gallery | [`src/app/kind/[id]/(tabs)/_layout.tsx`](../src/app/kind/%5Bid%5D/(tabs)/_layout.tsx), [`src/app/kind/[id]/(tabs)/schatten.tsx`](../src/app/kind/%5Bid%5D/(tabs)/schatten.tsx) |
| Backend schema changes tracked in this checkout | `supabase/migrations/` |

## Recommended points integration

### Keep mainline implementations for shared files

Start from the mainline versions of `AppState.tsx`, `api.ts`, `database.ts`, `dto.ts`, `sync.ts`, `migrations.ts`, the child tab layout, and `schatten.tsx`. Port only the points-specific additions into them. Do not replace these files wholesale with older feature-branch copies: those versions predate mainline sync safeguards, current child state, routes, and SQLite migrations.

### Add points as a separate backend capability

- Reuse `EXPO_PUBLIC_BACKEND_URL` and the existing API client. If a method uses the shared client, pass an endpoint path such as `/rewards`; the client supplies `/api`.
- Add typed request/response DTOs and focused database methods for listing rewards, reading a child's unlocked rewards/balance, and purchasing a reward. Confirm the deployed backend actually implements each endpoint before wiring the screen to it.
- Keep balance, reward cost validation, purchase authorization, and transaction creation server-authoritative. The client must not be able to grant itself points or buy an item by submitting a trusted balance.
- Treat a daily-goal award as an idempotent ledger operation, keyed consistently by child and goal period (or another stable transaction ID). A retried sync must not award points twice.
- Trigger or reconcile a daily-goal award from confirmed server step data, not from an unconfirmed local counter. Keep `pending_additive_events` as the reliable path for step/listening deltas.
- Do not add points to the existing sync snapshot unless the backend sync contract explicitly supports them. Reward catalog and purchase/ledger operations should use their own API contract.
- Extend the existing app state without dropping account, child settings, audiobook, step, listening, sync, or local-only fields/actions. Add only the state needed to render points and rewards.
- If adding a rewards screen, create a real route and register it once. Keep the existing gallery/model viewer and ensure tab bar mappings and route declarations match.

### Database and migration cautions

- The current tracked Supabase migration set ends at `20261127000000_use_audiobook_uuids.sql`. The points migration mentioned in the README, `20261204150000_punten_en_beloningen_uuid.sql`, is **not tracked in this mainline checkout**. Obtain and review the intended migration from the feature branch/backend owner before applying it.
- The README also references a points implementation document that is not present in the tracked mainline tree. It contains conflicting/legacy migration guidance; do not use it as the sole deployment plan. Verify migration order and compatibility against the actual deployed Supabase schema before running SQL.
- Keep backend/Supabase migrations separate from local SQLite migrations. If points do not require offline writes, do not introduce a local balance cache that can become authoritative by accident.
- Never copy `.env` contents or credentials between branches. Share only variable names and environment setup instructions.

## Merge checklist

- [ ] Rebase or merge the current mainline into the points branch, then resolve shared files by preserving mainline behavior and reapplying points code.
- [ ] Confirm there is exactly one registration for each screen name and every declared route has a corresponding route file.
- [ ] Confirm all backend requests use `EXPO_PUBLIC_BACKEND_URL` and do not double-prefix `/api`.
- [ ] Preserve fresh-install pull-before-push, `remote_initialized`, baseline updates after successful sync, and local data on request failure.
- [ ] Preserve additive event IDs/retries/acknowledgements and separate timestamped playback synchronization.
- [ ] Append (never reorder) any necessary SQLite migration; do not reuse legacy reward tables without verifying their lifetime.
- [ ] Verify the point-award and purchase paths are idempotent and server-authoritative.
- [ ] Verify the points Supabase migration against the deployed schema and confirm it is included in the branch before documenting it as available.
- [ ] Run `npm run typecheck` and the relevant existing tests. If native modules or Expo plugins change, also run the project's prebuild/device build and test on a device.

