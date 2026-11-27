# Backend handoff: audiobook and cover upload

Implement this feature in the NestJS backend. Do not put Supabase service-role
credentials or Azure credentials in the Expo app.

## Endpoint

Add:

```http
POST /api/audiobooks/upload
Authorization: Bearer <Supabase access token>
Content-Type: multipart/form-data
```

The authenticated upload form sends these fields:

| Field | Type | Required |
| --- | --- | --- |
| `title` | text | yes |
| `description` | text | yes |
| `audio` | one complete audio file | yes |
| `cover` | one cover image | yes |

Generate one UUID on the server for each upload and use that UUID as both the
database `id` and API `code`. The frontend does not choose or submit an
identifier. This keeps the existing `/api/audiobooks/{code}` routes intact,
while the uploaded audiobook is identified by its UUID. Do not derive the
identifier from the title. Do not overwrite an existing audiobook or blob.

## Authentication and CORS

- Validate the Supabase access token with the existing authentication guard.
- Allow any authenticated user to upload; do not require an admin role,
  allowlist, or extra authorization header.
- Continue to reject unauthenticated requests using the existing Supabase token
  validation.
- Configure CORS for the actual Expo web development and deployed web origins,
  allowing `POST`, `OPTIONS`, and the `Authorization`, `Content-Type`, and
  `Accept` headers. The browser must be able to complete the multipart preflight.

## File handling and metadata

- Accept exactly one audio file and one image. Set explicit maximum sizes and
  reject requests over the limit with `413`; do not buffer unbounded uploads in
  memory. Use bounded multipart parsing and temporary disk/streaming storage.
- Validate the actual file contents, not only the filename or browser MIME type.
  Accept MP3, M4A, or AAC audio and JPEG, PNG, or WebP covers, as specified by
  the backend contract. Return `415` for unsupported or invalid files.
- Inspect the uploaded audio on the backend (for example with `ffprobe`) and
  derive `duration_seconds` from its media metadata. Read `file_size_bytes`
  from the received file's byte count. Do not accept client-supplied duration or
  file-size fields as authoritative. Reject unreadable audio, non-finite or
  zero duration, and empty files.
- Keep the audio as one complete file. Do not split it into chapter files and
  do not add chapter indices to blob names or requests.
- Use a collision-safe Azure blob layout in the existing private `luisterboeken`
  container: `<uuid>.<validated-audio-extension>` for the audio and
  `covers/<uuid>.<validated-image-extension>` for the cover. Store the complete
  audio blob name in `audiobooks.storage_path` and the cover blob name in
  `audiobooks.cover_image_path`.
- Use only server-side Azure credentials. Do not return or persist SAS URLs,
  Azure keys, or credentials in the response or database.

## Supabase row and response

After both blobs are successfully uploaded, insert one row into
`public.audiobooks` using the same server-generated UUID for both `id` and
`code`, and populate the existing columns:

```text
id, code, title, description, cover_image_path, storage_path,
duration_seconds, file_size_bytes
```

Use the existing server-side Supabase service client. Return HTTP `201` with
the same metadata shape as `GET /api/audiobooks/{code}`:

```json
{
  "id": "6cb4a7b3-72bd-4c0c-89e2-d39ce39845dd",
  "code": "6cb4a7b3-72bd-4c0c-89e2-d39ce39845dd",
  "title": "Pip en het grote bos",
  "description": "Een avontuur in het bos.",
  "coverImagePath": "covers/grote-bos.jpg",
  "durationSeconds": 600,
  "fileSizeBytes": 12345678
}
```

Make the operation safe against partial failure: if audio upload, cover upload,
or the Supabase insert fails, remove any blob uploaded by this request and clean
up temporary files. Always remove temporary files in a `finally` path. Log
useful error context, but never log credentials, authorization headers, or SAS
URLs. Return a clear non-success HTTP status; do not return a success-shaped
fallback.

## Verification

Add backend tests for: a successful upload with server-calculated duration and
byte size; missing fields; unsupported/malformed files; oversized files;
duplicate code; unauthenticated callers; an ordinary authenticated parent being
allowed to upload; Azure failure cleanup; and Supabase insert failure cleanup.
Confirm an OPTIONS preflight from the Expo web origin succeeds and that the
returned metadata matches the catalog GET response.
