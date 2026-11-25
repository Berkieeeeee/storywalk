import type { SQLiteDatabase } from 'expo-sqlite';

// De stapjes per kind per dag, in de database op de telefoon (zie migratie 3 in migrations.ts).
// De stappenteller schrijft hierin; src/state/sync.ts zet de dagtotalen mee in de DTO die via de
// Edge Function naar Supabase gaat, en slaat daar opgehaalde stapjes hier weer lokaal op.
//
// `aantal` is wat deze telefoon weet, `verstuurd` wat er in Supabase staat. Verschillen ze, dan moet
// die dag nog verstuurd worden.

export type StapRij = { kind_id: string; datum: string; aantal: number };

/** Stapjes per dag; de sleutel is YYYY-MM-DD. */
export type Dagen = Record<string, number>;

const vraagtekens = (n: number) => Array.from({ length: n }, () => '?').join(', ');

/** Generates a UUID-shaped local identifier without requiring a network request. */
export async function nieuwLokaalId(db: SQLiteDatabase): Promise<string> {
  const row = await db.getFirstAsync<{ id: string }>(
    `SELECT lower(hex(randomblob(4))) || '-' ||
            lower(hex(randomblob(2))) || '-' ||
            lower(hex(randomblob(2))) || '-' ||
            lower(hex(randomblob(2))) || '-' ||
            lower(hex(randomblob(6))) AS id`,
  );
  if (!row?.id) throw new Error('SQLite kon geen lokaal id genereren.');
  return row.id;
}

/** Telt nieuwe stapjes op bij die van een dag. */
export async function telStappen(db: SQLiteDatabase, kindId: string, datum: string, aantal: number) {
  await db.runAsync(
    `INSERT INTO stappen (kind_id, datum, aantal) VALUES (?, ?, ?)
     ON CONFLICT (kind_id, datum) DO UPDATE SET aantal = aantal + excluded.aantal`,
    kindId,
    datum,
    aantal,
  );
}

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

/** De dagen die nog niet (helemaal) in Supabase staan. */
export function onverstuurdeStappen(db: SQLiteDatabase) {
  return db.getAllAsync<StapRij>('SELECT kind_id, datum, aantal FROM stappen WHERE aantal <> verstuurd ORDER BY kind_id, datum');
}

/**
 * Na het versturen: zoveel staat er nu in Supabase. Stapjes die er tijdens het versturen bij zijn
 * gekomen, blijven als onverstuurd staan en gaan de volgende keer mee.
 */
export async function markeerVerstuurd(db: SQLiteDatabase, rows: StapRij[]) {
  for (const r of rows) {
    await db.runAsync('UPDATE stappen SET verstuurd = ? WHERE kind_id = ? AND datum = ?', r.aantal, r.kind_id, r.datum);
  }
}

/**
 * Zet de stapjes uit Supabase neer, bijvoorbeeld die van een ander toestel. Een dag waarvan deze
 * telefoon nog stapjes moet versturen, houdt het eigen aantal: wie als laatste verstuurt, bepaalt het
 * aantal van die dag (zie README, Hoe de app synchroniseert).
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
 * src/state/sync.ts). `verstuurd` is wat er toen al in Supabase stond. Een dag die hier al staat,
 * blijft zoals hij is.
 */
export async function zetOudeStappenOver(db: SQLiteDatabase, kindId: string, dagen: Dagen, verstuurd: Dagen) {
  const rows = Object.entries(dagen).map(([datum, aantal]) => ({ datum, aantal, verstuurd: verstuurd[datum] ?? 0 }));
  if (rows.length === 0) return;
  await db.runAsync(
    `INSERT OR IGNORE INTO stappen (kind_id, datum, aantal, verstuurd)
       SELECT ?, json_extract(value, '$.datum'), json_extract(value, '$.aantal'), json_extract(value, '$.verstuurd') FROM json_each(?)`,
    kindId,
    JSON.stringify(rows),
  );
}

/** Wist de stapjes van deze kinderen, bijvoorbeeld na het uitloggen of als een kind is verwijderd. */
export async function wisStappen(db: SQLiteDatabase, kindIds: string[]) {
  if (kindIds.length === 0) return;
  await db.runAsync(`DELETE FROM stappen WHERE kind_id IN (${vraagtekens(kindIds.length)})`, kindIds);
}
