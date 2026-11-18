import type { SQLiteDatabase } from 'expo-sqlite';

// De gedownloade audio van de hoofdstukken en de luisterpositie, in de database op de telefoon
// (zie migratie 2 in migrations.ts). Pak de database in een scherm met useSQLiteContext() uit
// expo-sqlite en geef hem mee aan deze functies.

export type DownloadStatus = 'wachtend' | 'bezig' | 'klaar' | 'mislukt';

export type Audiobestand = {
  boek: string;
  nummer: number;
  url: string;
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
 * Zet de audiobestanden van een boek klaar om te downloaden (status 'wachtend'). Staat een bestand
 * er al, dan blijft wat al gedownload is bewaard; alleen de url en de duur worden bijgewerkt.
 */
export async function slaAudiobestandenOp(
  db: SQLiteDatabase,
  boek: string,
  bestanden: { nummer: number; url: string; duur_seconden?: number }[],
) {
  await db.withTransactionAsync(async () => {
    for (const b of bestanden) {
      await db.runAsync(
        `INSERT INTO audiobestand (boek, nummer, url, duur_seconden) VALUES (?, ?, ?, ?)
         ON CONFLICT (boek, nummer) DO UPDATE SET url = excluded.url, duur_seconden = excluded.duur_seconden`,
        boek,
        b.nummer,
        b.url,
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
            SUM(download_status = 'klaar') AS aantal_gedownload,
            COALESCE(SUM(CASE WHEN download_status = 'klaar' THEN grootte_bytes END), 0) AS opslag_bytes
       FROM audiobestand
      GROUP BY boek
      ORDER BY boek`,
  );
  return rows.map((r) => ({ ...r, volledig_offline: r.aantal_gedownload === r.aantal_bestanden }));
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

/** Aanroepen als een download gelukt is. */
export async function markeerDownloadKlaar(db: SQLiteDatabase, boek: string, nummer: number, lokaalPad: string, grootteBytes: number) {
  await db.runAsync(
    `UPDATE audiobestand
        SET download_status = 'klaar', lokaal_pad = ?, grootte_bytes = ?, gedownload_op = datetime('now')
      WHERE boek = ? AND nummer = ?`,
    lokaalPad,
    grootteBytes,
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
