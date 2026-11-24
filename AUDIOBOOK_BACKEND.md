# Audiobook backend integration

The Verhalen page now uses reusable GET requests to show the backend catalog and download audiobooks to the device.

## App contract

- Configure the backend base URL in `.env` as `BACKEND_URL`, including its host and port.
- Expo exposes that value to the app as `extra.backendUrl` via `app.config.js`. It is a public server address, not a secret.
- Call `getAudiobooks` and `getAudiobookDownloadUrl` from `src/state/audiobookApi.ts`.
- `getAudiobooks` sends `GET {BACKEND_URL}/audiobooks` and expects a JSON array of `AudiobookDto` objects.
- `getAudiobookDownloadUrl(id)` sends `GET {BACKEND_URL}/audiobooks/{id}/download` and expects a JSON `AudiobookDownloadDto`.

The metadata DTO in `src/types/audiobook.ts` contains:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | Stable audiobook identifier |
| `title` | string | Audiobook title |
| `description` | string | Audiobook description |
| `fileName` | string | Original audio filename |
| `fileType` | string | MIME type, for example `audio/mpeg` |
| `fileSize` | number | File size in bytes |

The download endpoint response is:

```json
{
  "downloadUrl": "https://storage.example/...short-lived-signature...",
  "expiresAt": "2026-11-24T13:45:00Z"
}
```

The app can then GET `downloadUrl` to retrieve the audio bytes. The app does not cache or store the temporary URL. Both endpoints should return non-2xx status codes for errors; the app reports the HTTP status, and reports network failures as offline.

After a successful file download, the app stores the metadata and audio bytes in the local SQLite table `gedownload_audioboek`. The Verhalen page lists the catalog under “Alle verhalen”; “Van jou” keeps its unlocked stories and also lists the locally downloaded backend audiobooks. When that list is empty, the page shows an empty state.

The local database helpers are in `src/db/gedownloadeAudioboeken.ts`: `getGedownloadeAudioboeken` lists metadata without loading BLOBs, and `getGedownloadAudioboek` reads one audiobook including its audio bytes for future offline playback.

## Recommended storage and backend behavior

Keep the audiobook metadata in Supabase, including the stable blob object key/path and original filename. Do not store an expiring signed URL as the audiobook's permanent URL. When the client asks for a download link, the backend should look up the object key in Supabase and generate a short-lived signed URL for that object. This keeps Supabase as the source for metadata and access control without enumerating blob storage on every request.

For `GET /audiobooks`, return the metadata fields above, not a signed URL for every item. For `GET /audiobooks/{id}/download`, verify the caller may access that audiobook and return its short-lived URL and expiry. Never return storage credentials or a long-lived write-capable URL to the app.

## Backend work / decisions

1. Implement the two GET endpoints and the exact response shapes above.
2. Decide and document allowed audio MIME types, maximum upload size, authentication/authorization, and the Supabase table and blob-storage layout.
3. Ensure the download link lasts long enough to download the file, but is short-lived and scoped to that object.

For a physical device, `BACKEND_URL` must use a host reachable from that device; `localhost` refers to the device itself, not the development computer.

The existing local story player still uses on-device text-to-speech. Downloading backend audiobooks now stores the audio for offline use, but connecting those stored bytes to a player is a separate step.
