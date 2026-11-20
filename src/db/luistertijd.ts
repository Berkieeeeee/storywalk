import type { SQLiteDatabase } from 'expo-sqlite';

// De luistertijd (seconden voorgelezen) per kind per dag, in de database op de telefoon (zie
// migratie 4 in migrations.ts). Werkt net als de stapjes (stappen.ts): de app schrijft hierin;
// src/state/sync.ts stuurt van hieruit naar de tabel luistertijd in Supabase wat daar nog niet staat,
// en zet hier de luistertijd neer die van een ander toestel komt.
//
// `seconden` is wat deze telefoon weet, `verstuurd` wat er in Supabase staat. Verschillen ze, dan moet
// die dag nog verstuurd worden.

export type LuisterRij = { kind_id: string; datum: string; seconden: number };

/** Seconden per dag; de sleutel is YYYY-MM-DD. */
export type Dagen = Record<string, number>;

const vraagtekens = (n: number) => Array.from({ length: n }, () => '?').join(', ');

/** Telt nieuwe luistertijd op bij die van een dag. */
export async function telLuistertijd(db: SQLiteDatabase, kindId: string, datum: string, seconden: number) {
  await db.runAsync(
    `INSERT INTO luistertijd (kind_id, datum, seconden) VALUES (?, ?, ?)
     ON CONFLICT (kind_id, datum) DO UPDATE SET seconden = seconden + excluded.seconden`,
    kindId,
    datum,
    seconden,
  );
}

/** De luistertijd per dag van deze kinderen. Een kind zonder luistertijd krijgt een leeg object. */
export async function leesLuistertijd(db: SQLiteDatabase, kindIds: string[]): Promise<Map<string, Dagen>> {
  const perKind = new Map<string, Dagen>(kindIds.map((id) => [id, {}]));
  if (kindIds.length === 0) return perKind;
  const rows = await db.getAllAsync<LuisterRij>(
    `SELECT kind_id, datum, seconden FROM luistertijd WHERE kind_id IN (${vraagtekens(kindIds.length)})`,
    kindIds,
  );
  for (const r of rows) perKind.get(r.kind_id)![r.datum] = r.seconden;
  return perKind;
}

/** De dagen die nog niet (helemaal) in Supabase staan. */
export function onverstuurdeLuistertijd(db: SQLiteDatabase) {
  return db.getAllAsync<LuisterRij>('SELECT kind_id, datum, seconden FROM luistertijd WHERE seconden <> verstuurd ORDER BY kind_id, datum');
}

/**
 * Na het versturen: zoveel staat er nu in Supabase. Luistertijd die er tijdens het versturen bij is
 * gekomen, blijft als onverstuurd staan en gaat de volgende keer mee.
 */
export async function markeerLuistertijdVerstuurd(db: SQLiteDatabase, rows: LuisterRij[]) {
  for (const r of rows) {
    await db.runAsync('UPDATE luistertijd SET verstuurd = ? WHERE kind_id = ? AND datum = ?', r.seconden, r.kind_id, r.datum);
  }
}

/**
 * Zet de luistertijd uit Supabase neer, bijvoorbeeld die van een ander toestel. Een dag waarvan deze
 * telefoon nog luistertijd moet versturen, houdt het eigen aantal: wie als laatste verstuurt, bepaalt
 * het aantal van die dag (net als bij de stapjes).
 */
export async function neemServerLuistertijdOver(db: SQLiteDatabase, kindId: string, dagen: Dagen) {
  if (Object.keys(dagen).length === 0) return;
  await db.runAsync(
    `INSERT INTO luistertijd (kind_id, datum, seconden, verstuurd)
       SELECT ?, key, value, value FROM json_each(?) WHERE true
     ON CONFLICT (kind_id, datum) DO UPDATE SET seconden = excluded.seconden, verstuurd = excluded.verstuurd
       WHERE luistertijd.seconden = luistertijd.verstuurd`,
    kindId,
    JSON.stringify(dagen),
  );
}

/**
 * Eenmalig, voor een kopie van vóór deze database: zet de luistertijd uit AsyncStorage over (zie
 * src/state/sync.ts). `verstuurd` is wat er toen al in Supabase stond. Een dag die hier al staat,
 * blijft zoals hij is.
 */
export async function zetOudeLuistertijdOver(db: SQLiteDatabase, kindId: string, dagen: Dagen, verstuurd: Dagen) {
  const rows = Object.entries(dagen).map(([datum, seconden]) => ({ datum, seconden, verstuurd: verstuurd[datum] ?? 0 }));
  if (rows.length === 0) return;
  await db.runAsync(
    `INSERT OR IGNORE INTO luistertijd (kind_id, datum, seconden, verstuurd)
       SELECT ?, json_extract(value, '$.datum'), json_extract(value, '$.seconden'), json_extract(value, '$.verstuurd') FROM json_each(?)`,
    kindId,
    JSON.stringify(rows),
  );
}

/** Wist de luistertijd van deze kinderen, bijvoorbeeld na het uitloggen of als een kind is verwijderd. */
export async function wisLuistertijd(db: SQLiteDatabase, kindIds: string[]) {
  if (kindIds.length === 0) return;
  await db.runAsync(`DELETE FROM luistertijd WHERE kind_id IN (${vraagtekens(kindIds.length)})`, kindIds);
}
