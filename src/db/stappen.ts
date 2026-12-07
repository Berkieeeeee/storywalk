import type { SQLiteDatabase } from 'expo-sqlite';
import { newUuid } from '@/data/uuid';

// De stapjes per kind per dag, in de database op de telefoon (zie migratie 3 in migrations.ts).
// De stappenteller schrijft hierin; src/state/sync.ts verstuurt de deltas via de backend-outbox
// en zet hier de dagtotalen neer die van een ander toestel komen.
//
// `aantal` is wat deze telefoon weet, `verstuurd` wat door de backend is bevestigd.
import { enqueueAdditiveEvent, nieuwLokaalId } from './additiveEvents';

// Daily step totals are the local view; pending additive events are stored separately.
//
// `verstuurd` tracks the old server baseline so existing unsent totals can be migrated to events.

export type StapRij = { kind_id: string; datum: string; aantal: number };
export type AdditiveEventRij = {
  event_id: string;
  kind_id: string;
  datum: string;
  delta: number;
  metric: 'steps' | 'listeningSeconds';
};

/** Stapjes per dag; de sleutel is YYYY-MM-DD. */
export type Dagen = Record<string, number>;

const vraagtekens = (n: number) => Array.from({ length: n }, () => '?').join(', ');

/** Telt nieuwe stapjes op bij die van een dag. */
export async function telStappen(db: SQLiteDatabase, kindId: string, datum: string, aantal: number) {
  const eventId = newUuid();
  await db.withTransactionAsync(async () => {
  await enqueueAdditiveEvent(db, kindId, datum, aantal, 'steps', async () => {
    await db.runAsync(
      `INSERT INTO stappen (kind_id, datum, aantal) VALUES (?, ?, ?)
       ON CONFLICT (kind_id, datum) DO UPDATE SET aantal = aantal + excluded.aantal`,
      kindId,
      datum,
      aantal,
    );
    await db.runAsync(
      'INSERT INTO additive_outbox (event_id, kind_id, datum, delta, metric) VALUES (?, ?, ?, ?, ?)',
      eventId,
      kindId,
      datum,
      aantal,
      'steps',
    );
  });
}

export async function queueListeningSeconds(db: SQLiteDatabase, kindId: string, datum: string, seconds: number) {
  await db.runAsync(
    'INSERT INTO additive_outbox (event_id, kind_id, datum, delta, metric) VALUES (?, ?, ?, ?, ?)',
    newUuid(),
    kindId,
    datum,
    seconds,
    'listeningSeconds',
  );
}

export function additiveOutbox(db: SQLiteDatabase) {
  return db.getAllAsync<AdditiveEventRij>(
    'SELECT event_id, kind_id, datum, delta, metric FROM additive_outbox ORDER BY datum, kind_id, event_id',
  );
}

export async function markAdditiveEventsSynced(db: SQLiteDatabase, eventIds: string[]) {
  if (eventIds.length === 0) return;
  const placeholders = vraagtekens(eventIds.length);
  await db.withTransactionAsync(async () => {
    const events = await db.getAllAsync<AdditiveEventRij>(
      `SELECT event_id, kind_id, datum, delta, metric FROM additive_outbox WHERE event_id IN (${placeholders})`,
      eventIds,
    );
    for (const event of events) {
      if (event.metric === 'steps') {
        await db.runAsync(
          `UPDATE stappen
           SET verstuurd = MIN(aantal, verstuurd + ?)
           WHERE kind_id = ? AND datum = ?`,
          event.delta,
          event.kind_id,
          event.datum,
        );
      }
    }
    await db.runAsync(`DELETE FROM additive_outbox WHERE event_id IN (${placeholders})`, eventIds);
  });
}
  });
}

export { nieuwLokaalId };

/** De stapjes per dag van deze kinderen. Een kind zonder stapjes krijgt een leeg object. */
export async function leesStappen(db: SQLiteDatabase, kindIds: string[]): Promise<Map<string, Dagen>> {
  const perKind = new Map<string, Dagen>(kindIds.map((id) => [id, {}]));
  if (kindIds.length === 0) return perKind;
  const rows = await db.getAllAsync<StapRij>(
    `SELECT kind_id, datum, aantal FROM stappen WHERE kind_id IN (${vraagtekens(kindIds.length)})`,
    kindIds,
  );
  for (const r of rows) perKind.get(r.kind_id)![r.datum] = r.aantal;
  return perKind;
}

/**
 * Zet de dagtotalen uit de backend neer, bijvoorbeeld die van een ander toestel. Een dag met lokale
 * events die nog niet zijn bevestigd, houdt het eigen aantal totdat de server de deltas accepteert.
 * Na het versturen: zoveel staat er nu in Supabase. Stapjes die er tijdens het versturen bij zijn
 * gekomen, blijven als onverstuurd staan en gaan de volgende keer mee.
 */
export async function markeerVerstuurd(db: SQLiteDatabase, rows: StapRij[]) {
  for (const r of rows) {
    await db.runAsync('UPDATE stappen SET verstuurd = ? WHERE kind_id = ? AND datum = ?', r.aantal, r.kind_id, r.datum);
  }
}

/**
 * Legacy snapshot helper. Normal sync reconciles authoritative totals plus pending events through
 * `additiveEvents.ts`.
 */
export async function neemServerStappenOver(db: SQLiteDatabase, kindId: string, dagen: Dagen) {
  if (Object.keys(dagen).length === 0) return;
  // In één keer, met de dagen als JSON-object ({ "2026-11-18": 1234, ... }).
  await db.runAsync(
    `INSERT INTO stappen (kind_id, datum, aantal, verstuurd)
       SELECT ?, key, value, value FROM json_each(?) WHERE true
     ON CONFLICT (kind_id, datum) DO UPDATE SET aantal = excluded.aantal, verstuurd = excluded.verstuurd
       WHERE stappen.aantal = stappen.verstuurd`,
    kindId,
    JSON.stringify(dagen),
  );
}

/**
 * Eenmalig, voor een kopie van vóór deze database: zet de stapjes uit AsyncStorage over (zie
 * src/state/sync.ts). `verstuurd` is wat de backend toen al had. Een dag die hier al staat,
 * blijft zoals hij is.
 */
export async function zetOudeStappenOver(db: SQLiteDatabase, kindId: string, dagen: Dagen, verstuurd: Dagen) {
  const rows = Object.entries(dagen).map(([datum, aantal]) => ({ datum, aantal, verstuurd: verstuurd[datum] ?? 0 }));
  if (rows.length === 0) return;
  await db.withTransactionAsync(async () => {
    for (const row of rows) {
      const inserted = await db.runAsync(
        'INSERT OR IGNORE INTO stappen (kind_id, datum, aantal, verstuurd) VALUES (?, ?, ?, ?)',
        kindId,
        row.datum,
        row.aantal,
        row.verstuurd,
      );
      const delta = Math.max(0, row.aantal - row.verstuurd);
      if (inserted.changes > 0 && delta > 0) {
        await db.runAsync(
          'INSERT INTO additive_outbox (event_id, kind_id, datum, delta, metric) VALUES (?, ?, ?, ?, ?)',
          newUuid(),
          kindId,
          row.datum,
          delta,
          'steps',
        );
      }
    }
  });
}

/** Wist de stapjes van deze kinderen, bijvoorbeeld na het uitloggen of als een kind is verwijderd. */
export async function wisStappen(db: SQLiteDatabase, kindIds: string[]) {
  if (kindIds.length === 0) return;
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM additive_outbox WHERE kind_id IN (${vraagtekens(kindIds.length)})`, kindIds);
    await db.runAsync(`DELETE FROM stappen WHERE kind_id IN (${vraagtekens(kindIds.length)})`, kindIds);
  });
}
