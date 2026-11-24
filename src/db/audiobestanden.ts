import type { SQLiteDatabase } from 'expo-sqlite';

// De gedownloade audio van de hoofdstukken en de luisterpositie, in de database op de telefoon
// (zie migratie 2 in migrations.ts). Pak de database in een scherm met useSQLiteContext() uit
// expo-sqlite en geef hem mee aan deze functies.

export type DownloadStatus = 'wachtend' | 'bezig' | 'klaar' | 'mislukt';

export type Audiobestand = {
  boek: string;
  nummer: number;
  url: string;
  audio_blob: Uint8Array | null;
  lokaal_pad: string | null;
  grootte_bytes: number | null;
  duur_seconden: number | null;
  download_status: DownloadStatus;
  gedownload_op: string | null;
  verloopt_op: string;
};

export type BoekDownloads = {
  boek: string;
  aantal_bestanden: number;
  aantal_gedownload: number;
  opslag_bytes: number;
  volledig_offline: boolean;
};

export type Luisterpositie = { boek: string; nummer: number; positie_seconden: number; lokaal_pad: string | null };

/**
 * Registreert de stabiele blobnaam van elk audiobestand. Tijdelijke SAS-URL's worden niet bewaard.
 * Een bestaande download blijft staan zolang de blobnaam niet is veranderd.
 */
export async function slaAudiobestandenOp(
  db: SQLiteDatabase,
  boek: string,
  bestanden: { nummer: number; bestandsnaam: string; duur_seconden?: number }[],
) {
  await db.withTransactionAsync(async () => {
    for (const b of bestanden) {
      await db.runAsync(
        `INSERT INTO audiobestand (boek, nummer, url, duur_seconden) VALUES (?, ?, ?, ?)
         ON CONFLICT (boek, nummer) DO UPDATE SET
           audio_blob = CASE WHEN url <> excluded.url THEN NULL ELSE audio_blob END,
           grootte_bytes = CASE WHEN url <> excluded.url THEN NULL ELSE grootte_bytes END,
           download_status = CASE WHEN url <> excluded.url THEN 'wachtend' ELSE download_status END,
           gedownload_op = CASE WHEN url <> excluded.url THEN NULL ELSE gedownload_op END,
           url = excluded.url,
           duur_seconden = excluded.duur_seconden`,
        boek,
        b.nummer,
        b.bestandsnaam,
        b.duur_seconden ?? null,
      );
    }
  });
}

/** De audiobestanden van één boek, op volgorde van de hoofdstukken. */
export function getAudiobestanden(db: SQLiteDatabase, boek: string) {
  return db.getAllAsync<Audiobestand>('SELECT * FROM audiobestand WHERE boek = ? ORDER BY nummer', boek);
}

/** Per boek hoeveel bestanden er zijn, hoeveel er gedownload zijn en hoeveel ruimte dat kost. */
export async function getDownloadOverzicht(db: SQLiteDatabase): Promise<BoekDownloads[]> {
  const rows = await db.getAllAsync<Omit<BoekDownloads, 'volledig_offline'>>(
    `SELECT boek,
            COUNT(*) AS aantal_bestanden,
            SUM(download_status = 'klaar' AND audio_blob IS NOT NULL) AS aantal_gedownload,
            COALESCE(SUM(CASE WHEN download_status = 'klaar' THEN grootte_bytes END), 0) AS opslag_bytes
       FROM audiobestand
      GROUP BY boek
      ORDER BY boek`,
  );
  return rows.map((r) => ({ ...r, volledig_offline: r.aantal_gedownload === r.aantal_bestanden }));
}

/** Downloadstatus van één boek, zonder de mogelijk grote BLOBs uit SQLite te lezen. */
export async function getBoekDownloadStatus(db: SQLiteDatabase, boek: string) {
  const row = await db.getFirstAsync<{ aantal_bestanden: number; aantal_gedownload: number }>(
    `SELECT COUNT(*) AS aantal_bestanden,
            COALESCE(SUM(download_status = 'klaar' AND audio_blob IS NOT NULL), 0) AS aantal_gedownload
       FROM audiobestand WHERE boek = ?`,
    boek,
  );
  return {
    aantal_bestanden: row?.aantal_bestanden ?? 0,
    aantal_gedownload: row?.aantal_gedownload ?? 0,
  };
}

/** Of één audiobestand volledig als BLOB op het toestel staat. */
export async function isAudiobestandGedownload(db: SQLiteDatabase, boek: string, nummer: number) {
  const row = await db.getFirstAsync<{ aanwezig: number }>(
    "SELECT (download_status = 'klaar' AND audio_blob IS NOT NULL) AS aanwezig FROM audiobestand WHERE boek = ? AND nummer = ?",
    boek,
    nummer,
  );
  return row?.aanwezig === 1;
}

/** Bestanden die (opnieuw) gedownload moeten worden. */
export function getOpenstaandeDownloads(db: SQLiteDatabase) {
  return db.getAllAsync<Audiobestand>(
    "SELECT * FROM audiobestand WHERE download_status IN ('wachtend', 'mislukt') ORDER BY boek, nummer",
  );
}

export async function zetDownloadStatus(db: SQLiteDatabase, boek: string, nummer: number, status: DownloadStatus) {
  await db.runAsync('UPDATE audiobestand SET download_status = ? WHERE boek = ? AND nummer = ?', status, boek, nummer);
}

/** Slaat de MP3-bytes als BLOB op nadat de download is geslaagd. */
export async function markeerDownloadKlaar(db: SQLiteDatabase, boek: string, nummer: number, audio: Uint8Array) {
  await db.runAsync(
    `UPDATE audiobestand
        SET download_status = 'klaar', audio_blob = ?, lokaal_pad = NULL, grootte_bytes = ?, gedownload_op = datetime('now')
      WHERE boek = ? AND nummer = ?`,
    audio,
    audio.byteLength,
    boek,
    nummer,
  );
}

/** Aanroepen als het kind een boek opent: de bestanden blijven dan weer 30 dagen bewaard. */
export async function markeerBoekGeopend(db: SQLiteDatabase, boek: string) {
  await db.runAsync("UPDATE audiobestand SET verloopt_op = datetime('now', '+30 days') WHERE boek = ?", boek);
}

/** Onthoudt waar het kind gebleven is (overschrijft de vorige positie van dat boek). */
export async function slaPositieOp(db: SQLiteDatabase, boek: string, nummer: number, positieSeconden: number) {
  await db.runAsync(
    `INSERT INTO luisterpositie (boek, nummer, positie_seconden, bijgewerkt_op) VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT (boek) DO UPDATE SET
       nummer = excluded.nummer, positie_seconden = excluded.positie_seconden, bijgewerkt_op = excluded.bijgewerkt_op`,
    boek,
    nummer,
    Math.max(0, Math.floor(positieSeconden)),
  );
}

/** Waar het kind gebleven is, met het bestand op de telefoon als dat er is; null als het nog niet begonnen is. */
export function getPositie(db: SQLiteDatabase, boek: string) {
  return db.getFirstAsync<Luisterpositie>(
    `SELECT l.boek, l.nummer, l.positie_seconden, a.lokaal_pad
       FROM luisterpositie l
       LEFT JOIN audiobestand a ON a.boek = l.boek AND a.nummer = l.nummer
      WHERE l.boek = ?`,
    boek,
  );
}

/**
 * Verwijdert de verlopen audiobestanden uit de database. Geeft hun paden op de telefoon terug, zodat
 * de app die bestanden ook kan weggooien.
 */
export async function ruimVerlopenBestandenOp(db: SQLiteDatabase) {
  const paden = await db.getAllAsync<{ lokaal_pad: string }>(
    "SELECT lokaal_pad FROM audiobestand WHERE verloopt_op < datetime('now') AND lokaal_pad IS NOT NULL",
  );
  const { changes } = await db.runAsync("DELETE FROM audiobestand WHERE verloopt_op < datetime('now')");
  return { verwijderdeBestanden: changes, teVerwijderenPaden: paden.map((p) => p.lokaal_pad) };
}
