import type { SQLiteDatabase } from 'expo-sqlite';

// De voortgang per kind en verhaal, in de database op de telefoon (zie migratie 4 in migrations.ts).
// Eén rij per verhaal, net als de tabel voortgang in Supabase. src/state/sync.ts schrijft hierin als
// de voortgang in de app verandert, stuurt van hieruit naar Supabase wat daar nog niet staat, en zet
// hier de voortgang neer die van een ander toestel komt.
//
// Anders dan de stapjes telt voortgang niet op, maar wordt hij vervangen. Daarom telt `wijziging` op
// bij elke wijziging op dit toestel en onthoudt `verstuurd` welke wijziging in Supabase staat.

/** Zoals StoryProgress in src/state/AppState.tsx. */
export type Voortgang = { chapter: number; bank: number; done: boolean };

export type VoortgangRij = {
  kind_id: string;
  boek: string;
  hoofdstuk: number;
  gespaarde_stappen: number;
  uitgeluisterd: number;
  sticker_op: string | null;
  wijziging: number;
  sticker_verstuurd: number;
};

/** Per kind: de voortgang per verhaal en de stickers, in de volgorde waarin ze zijn verdiend. */
export type KindVoortgang = { progress: Record<string, Voortgang>; stickers: string[] };

const vraagtekens = (n: number) => Array.from({ length: n }, () => '?').join(', ');

/**
 * De voortgang van een kind in een verhaal is veranderd. `sticker` is of het kind de sticker van dit
 * verhaal heeft; een nieuwe sticker krijgt de tijd van nu. Een sticker gaat nooit meer weg, ook niet
 * als het verhaal opnieuw begint.
 */
export async function schrijfVoortgang(db: SQLiteDatabase, kindId: string, boek: string, p: Voortgang, sticker: boolean) {
  await db.runAsync(
    `INSERT INTO voortgang (kind_id, boek, hoofdstuk, gespaarde_stappen, uitgeluisterd, sticker_op, wijziging)
     VALUES (?, ?, ?, ?, ?, ?, 1)
     ON CONFLICT (kind_id, boek) DO UPDATE SET
       hoofdstuk = excluded.hoofdstuk,
       gespaarde_stappen = excluded.gespaarde_stappen,
       uitgeluisterd = excluded.uitgeluisterd,
       sticker_op = COALESCE(voortgang.sticker_op, excluded.sticker_op),
       wijziging = voortgang.wijziging + 1`,
    kindId,
    boek,
    p.chapter,
    p.bank,
    p.done ? 1 : 0,
    sticker ? new Date().toISOString() : null,
  );
}

/** De voortgang en stickers van deze kinderen. Een kind zonder voortgang krijgt lege waarden. */
export async function leesVoortgang(db: SQLiteDatabase, kindIds: string[]): Promise<Map<string, KindVoortgang>> {
  const perKind = new Map<string, KindVoortgang>(kindIds.map((id) => [id, { progress: {}, stickers: [] }]));
  if (kindIds.length === 0) return perKind;
  const rows = await db.getAllAsync<VoortgangRij>(
    `SELECT * FROM voortgang WHERE kind_id IN (${vraagtekens(kindIds.length)}) ORDER BY sticker_op, rowid`,
    kindIds,
  );
  for (const r of rows) {
    const k = perKind.get(r.kind_id)!;
    k.progress[r.boek] = { chapter: r.hoofdstuk, bank: r.gespaarde_stappen, done: r.uitgeluisterd === 1 };
    if (r.sticker_op) k.stickers.push(r.boek);
  }
  return perKind;
}

/** De rijen die nog niet (helemaal) in Supabase staan. */
export function onverstuurdeVoortgang(db: SQLiteDatabase) {
  return db.getAllAsync<VoortgangRij>(
    `SELECT * FROM voortgang
      WHERE wijziging <> verstuurd OR (sticker_op IS NOT NULL AND sticker_verstuurd = 0)
      ORDER BY kind_id, boek`,
  );
}

/**
 * Na het versturen: deze rijen staan nu in Supabase. Een wijziging tijdens het versturen verhoogt
 * `wijziging`, dus die rij blijft onverstuurd en gaat de volgende keer mee.
 */
export async function markeerVoortgangVerstuurd(db: SQLiteDatabase, rows: VoortgangRij[]) {
  for (const r of rows) {
    await db.runAsync(
      `UPDATE voortgang SET verstuurd = ?, sticker_verstuurd = CASE WHEN ? IS NOT NULL THEN 1 ELSE sticker_verstuurd END
        WHERE kind_id = ? AND boek = ?`,
      r.wijziging,
      r.sticker_op,
      r.kind_id,
      r.boek,
    );
  }
}

/**
 * Zet de voortgang uit Supabase neer, bijvoorbeeld van een ander toestel. `stickerOp` is per verhaal
 * wanneer de sticker is verdiend. Een verhaal waarvan deze telefoon nog een wijziging moet versturen,
 * houdt de eigen voortgang: wie als laatste verstuurt, bepaalt de voortgang.
 */
export async function neemServerVoortgangOver(
  db: SQLiteDatabase,
  kindId: string,
  progress: Record<string, Voortgang>,
  stickerOp: Record<string, string>,
) {
  for (const [boek, p] of Object.entries(progress)) {
    const op = stickerOp[boek] ?? null;
    await db.runAsync(
      `INSERT INTO voortgang (kind_id, boek, hoofdstuk, gespaarde_stappen, uitgeluisterd, sticker_op, sticker_verstuurd)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (kind_id, boek) DO UPDATE SET
         hoofdstuk = excluded.hoofdstuk,
         gespaarde_stappen = excluded.gespaarde_stappen,
         uitgeluisterd = excluded.uitgeluisterd,
         sticker_op = COALESCE(excluded.sticker_op, voortgang.sticker_op),
         sticker_verstuurd = CASE WHEN excluded.sticker_op IS NOT NULL THEN 1 ELSE voortgang.sticker_verstuurd END
       WHERE voortgang.wijziging = voortgang.verstuurd`,
      kindId,
      boek,
      p.chapter,
      p.bank,
      p.done ? 1 : 0,
      op,
      op ? 1 : 0,
    );
  }
}

/**
 * Eenmalig, voor een kopie van vóór deze database: zet de voortgang uit AsyncStorage over (zie
 * src/state/sync.ts). `verstuurd` is hoe het toen in Supabase stond. Een verhaal dat hier al staat,
 * blijft zoals het is.
 */
export async function zetOudeVoortgangOver(
  db: SQLiteDatabase,
  kindId: string,
  huidig: KindVoortgang,
  verstuurd: KindVoortgang,
) {
  const nu = new Date().toISOString();
  const boeken = [...huidig.stickers, ...Object.keys(huidig.progress).filter((b) => !huidig.stickers.includes(b))];
  for (const boek of boeken) {
    const p = huidig.progress[boek] ?? { chapter: 0, bank: 0, done: false };
    const v = verstuurd.progress[boek];
    const zelfde = !!v && v.chapter === p.chapter && v.bank === p.bank && v.done === p.done;
    const sticker = huidig.stickers.includes(boek);
    // De echte datum van een sticker staat alleen in Supabase; die wordt bij het ophalen overgenomen.
    await db.runAsync(
      `INSERT OR IGNORE INTO voortgang (kind_id, boek, hoofdstuk, gespaarde_stappen, uitgeluisterd, sticker_op, wijziging, verstuurd, sticker_verstuurd)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      kindId,
      boek,
      p.chapter,
      p.bank,
      p.done ? 1 : 0,
      sticker ? nu : null,
      zelfde ? 0 : 1,
      sticker && verstuurd.stickers.includes(boek) ? 1 : 0,
    );
  }
}

/** Wist de voortgang van deze kinderen, bijvoorbeeld na het uitloggen of als een kind is verwijderd. */
export async function wisVoortgang(db: SQLiteDatabase, kindIds: string[]) {
  if (kindIds.length === 0) return;
  await db.runAsync(`DELETE FROM voortgang WHERE kind_id IN (${vraagtekens(kindIds.length)})`, kindIds);
}
