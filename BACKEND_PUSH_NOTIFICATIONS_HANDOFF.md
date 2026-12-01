# Backend handoff: Expo push notifications

Implement the authenticated push-token and test-notification endpoints in the
NestJS backend. The mobile app uses Expo Notifications and Expo Push Service;
it does not send notifications directly to Firebase and must not contain a
service-account key.

## API contract

All endpoints are under `/api` and require the Supabase access token in
`Authorization: Bearer <token>`. Derive the parent ID from the validated token;
never accept a client-supplied parent ID.

### Register or refresh this installation's token

```http
PUT /api/notifications/push-token
Content-Type: application/json

{
  "expoPushToken": "ExponentPushToken[...]",
  "platform": "android"
}
```

Validate the Expo token shape and platform (`android` or `ios`). Upsert the
token for the authenticated parent and return:

```json
{ "registered": true }
```

The same installation may sign in to a different account later. Ensure a token
is associated with only one parent at a time, and move it to the currently
authenticated parent when it is registered again.

### Unregister this installation

```http
DELETE /api/notifications/push-token
Content-Type: application/json

{
  "expoPushToken": "ExponentPushToken[...]"
}
```

Only remove the token if it belongs to the authenticated parent. Make this
idempotent and return:

```json
{ "removed": true }
```

### Send a test notification

```http
POST /api/notifications/test
Content-Type: application/json

{}
```

Send a fixed, non-sensitive test title/body only to the authenticated parent's
registered devices. Rate-limit this endpoint. Send through Expo Push Service
(`https://exp.host/--/api/v2/push/send`) and return `{ "accepted": true }` only
when Expo accepts the message. Do not expose a general endpoint that lets a
client choose arbitrary recipients or message content.

## Storage, delivery, and security

- Add a versioned Supabase migration for a device-token table with a parent
  foreign key, unique Expo token, platform, and created/updated timestamps.
- Enable RLS and do not grant the mobile app direct access. Access the table
  only from authenticated backend code with the server-side Supabase client.
- Check Expo push receipts. Remove or disable tokens reported as
  `DeviceNotRegistered`; handle transient errors with bounded retries.
- Do not put child names, account details, or other sensitive information in
  notification titles, bodies, or lock-screen payloads.
- Keep the FCM V1 service-account key in EAS credentials. It is not the
  `google-services.json` file and must not be committed or sent to the app.
- A failed unregister during offline logout is possible. Keep notification
  content generic and re-associate a token with the current parent on the next
  successful registration.

## Verification

Test registration, duplicate registration, unregister, authorization between
two accounts, sending the test message to a physical Android device, and
cleanup of invalid Expo tokens. Confirm that a revoked/invalid token does not
cause an endless retry loop.
