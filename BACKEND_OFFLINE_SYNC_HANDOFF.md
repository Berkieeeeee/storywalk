# Backend handoff: offline and multi-device sync

Implement the server-side part of reliable offline synchronization in the
NestJS backend and Supabase. The mobile app must continue to write offline
changes to SQLite and send them through the authenticated API; it must not
write directly to Supabase or contain a service-role key.

Coordinate any API contract changes with the frontend. The existing frontend
sync contract is described in [BACKEND_AI_HANDOFF.md](./BACKEND_AI_HANDOFF.md).

## Problem to solve

The app can be offline on one device while another device changes the same
account online. When the offline device reconnects, uploading a stale snapshot
can overwrite newer server data. A server revision check prevents concurrent
database writes from racing, but does not by itself resolve a semantic conflict
between two different values for the same field.

This is especially important for steps and listening time. They are additive
events, not values for which one device should replace the other's daily total.
For example, if one device records 10 steps and another records 20 steps while
offline, the synchronized result should include both contributions.

The current frontend keeps step totals by child and day in SQLite
([stappen.ts](./src/db/stappen.ts)) and syncs account snapshots through
`POST /api/sync`. The existing merge compares a base snapshot with a changed
snapshot; it is not an idempotent event ledger.

## Required behavior

### 1. Sync additive actions as idempotent events

Add a durable Supabase table for step events (and use the same pattern for
other additive metrics if needed). Each event should contain:

- A client-generated UUID `event_id`, created once while offline and reused
  for every retry.
- The owning parent, child, local calendar date, and positive step delta.
- A server-generated creation timestamp for diagnostics; do not rely on device
  timestamps to determine which event wins.

Enforce uniqueness on `event_id`. In one database transaction, validate that
the child belongs to the authenticated parent, insert any not-yet-seen events,
and update the daily aggregate only for newly inserted events. Retrying an
already accepted event must not add its delta a second time.

The API should derive the parent ID from the validated Supabase access token,
not trust a parent ID supplied by the app. Return the accepted event IDs and
the authoritative totals (or a merged account snapshot) so the app can update
its local cache.

The frontend will need a corresponding change: when it records steps, persist
the event and its stable UUID in SQLite before attempting a network request.
Do not generate a new UUID for each retry. A possible request shape is:

```json
{
  "events": [
    {
      "eventId": "client-generated-uuid",
      "childId": "child-uuid",
      "date": "2026-12-01",
      "delta": 10
    }
  ]
}
```

The endpoint name and response shape are implementation choices; update the
frontend and backend contract together. Keep the existing snapshot sync for
ordinary profile/settings fields unless replacing it is separately planned.

### 2. Make deletion durable against stale devices

Do not let a stale snapshot silently recreate a child that was deleted on
another device. Preserve a server-side deletion marker (a tombstone containing
the child ID and deletion revision/time, or an equivalent soft-delete state).
During sync, reject or suppress stale child data for tombstoned IDs. Define
when tombstones can be purged; do not purge them while an old device could
still reconnect and submit a stale snapshot.

Keep deletion authorization scoped to the parent who owns the child. Ensure
account deletion still removes the account's data according to the product's
privacy requirements.

### 3. Keep explicit conflict rules for replaceable fields

For fields such as a child's name or settings, continue using a base/current/
incoming merge or another explicit conflict policy. Document what happens when
both devices changed the same field. A client timestamp alone is not a robust
conflict rule because device clocks can be wrong.

The existing `sync_revision` / expected-revision check is useful for detecting
concurrent writes. Retain it or an equivalent atomic version check, but do not
treat it as a substitute for the event idempotency and deletion rules above.

## Database and security requirements

- Apply schema changes as a versioned Supabase migration, not as an
  undocumented one-off dashboard edit.
- Use database constraints for event idempotency and valid positive deltas.
- Apply event insertion and aggregate updates atomically.
- Keep Row Level Security enabled. The mobile client must not get direct write
  access to the event ledger or aggregate tables; use the authenticated API
  and restricted server-side database functions.
- Never expose the Supabase service-role key to the mobile app or log access
  tokens.
- Do not use a generic old/new audit-log table as the sync mechanism. An audit
  log can help diagnose changes, but it does not prevent duplicate increments,
  merge conflicts, or stale-device resurrection.

## Offline/reconnect flow

1. The app writes each pending event to SQLite with its stable `event_id`.
2. On reconnect, the app sends pending events to the authenticated API.
3. The backend validates ownership and atomically accepts each event once.
4. The backend returns accepted IDs and authoritative server data.
5. The app marks only acknowledged events as synced and applies the returned
   data locally. On a network failure, it keeps the pending rows and retries
   them unchanged.
6. The app refreshes the latest account state so it receives changes made by
   other devices.

Do not upload an old snapshot first and then replay a newer snapshot based only
on timestamps. Merge the offline changes against current server state; additive
actions must remain separate idempotent events.

## Verification

Add backend tests covering:

- Two devices submit different step events for the same child and date; both
  deltas are included.
- Repeating the same event ID does not double-count it.
- A batch containing valid and invalid events has documented atomic or
  per-event behavior and never accepts events for another parent's child.
- A stale device cannot recreate a child deleted on another device.
- Simultaneous snapshot writes are revision-checked and follow the documented
  same-field conflict policy.
- A failed request leaves the client able to retry safely.
