// StoryWalk - koppeling tussen de app en de lokale SQLite-database
// Gebruik: import { getDb, slaBoekOp, ... } from './database/db';

import * as SQLite from 'expo-sqlite';
import { SCHEMA_SQL, SCHEMA_VERSIE, UPGRADES } from './schema';

const DB_NAAM = 'storywalk_cache.db';

let dbPromise = null;

// ---------------------------------------------------------
// Database openen (maar één keer per app-start)
// ---------------------------------------------------------
export function getDb() {
  if (!dbPromise) {
    dbPromise = openEnInitialiseer();
  }
  return dbPromise;
}

async function openEnInitialiseer() {
  const db = await SQLite.openDatabaseAsync(DB_NAAM);

  // Foreign keys staan in SQLite standaard UIT, dus elke keer aanzetten
  await db.execAsync('PRAGMA foreign_keys = ON;');

  // Alleen het schema aanmaken als deze versie nog niet bestaat
  const rij = await db.getFirstAsync('PRAGMA user_version;');
  const huidigeVersie = rij?.user_version ?? 0;

  if (huidigeVersie < SCHEMA_VERSIE) {
    await db.withTransactionAsync(async () => {
      // Een toestel met een oudere versie eerst bijwerken (zie UPGRADES in schema.js).
      if (huidigeVersie > 0) {
        for (let v = huidigeVersie + 1; v <= SCHEMA_VERSIE; v++) {
          if (UPGRADES[v]) await db.execAsync(UPGRADES[v]);
        }
      }
      await db.execAsync(SCHEMA_SQL);
      await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSIE};`);
    });
  }

  return db;
}

// ---------------------------------------------------------
// Boeken
// ---------------------------------------------------------

/**
 * Slaat een boek op met zijn audiobestanden (status 'wachtend').
 * boek:      { boek_id, titel, auteur?, leeftijd_min?, leeftijd_max?, omslag_pad?, versie? }
 * bestanden: [{ volgnummer, titel?, azure_url, duur_seconden? }]
 */
export async function slaBoekOp(boek, bestanden) {
  const db = await getDb();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      // Let op: geen INSERT OR REPLACE gebruiken. Dat verwijdert eerst de oude rij,
      // en door ON DELETE CASCADE zouden alle gedownloade hoofdstukken meegaan.
      `INSERT INTO boek
         (boek_id, titel, auteur, leeftijd_min, leeftijd_max, omslag_pad, versie)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(boek_id) DO UPDATE SET
         titel        = excluded.titel,
         auteur       = excluded.auteur,
         leeftijd_min = excluded.leeftijd_min,
         leeftijd_max = excluded.leeftijd_max,
         omslag_pad   = excluded.omslag_pad,
         versie       = excluded.versie`,
      [
        boek.boek_id,
        boek.titel,
        boek.auteur ?? null,
        boek.leeftijd_min ?? null,
        boek.leeftijd_max ?? null,
        boek.omslag_pad ?? null,
        boek.versie ?? 1,
      ]
    );

    for (const b of bestanden) {
      // Bestaat het hoofdstuk al, dan blijft de download staan. Alleen als de url verandert,
      // moet het bestand opnieuw gedownload worden (status terug naar 'wachtend').
      await db.runAsync(
        `INSERT INTO audiobestand
           (boek_id, volgnummer, titel, azure_url, duur_seconden)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(boek_id, volgnummer) DO UPDATE SET
           titel           = excluded.titel,
           duur_seconden   = excluded.duur_seconden,
           download_status = CASE WHEN audiobestand.azure_url = excluded.azure_url
                                  THEN audiobestand.download_status ELSE 'wachtend' END,
           azure_url       = excluded.azure_url`,
        [boek.boek_id, b.volgnummer, b.titel ?? null, b.azure_url, b.duur_seconden ?? null]
      );
    }
  });
}

/** Alle boeken met hun downloadstatus (uit de view boek_overzicht). */
export async function getBoekOverzicht() {
  const db = await getDb();
  return db.getAllAsync('SELECT * FROM boek_overzicht ORDER BY titel;');
}

/** Alle audiobestanden van één boek, op volgorde. */
export async function getAudiobestanden(boekId) {
  const db = await getDb();
  return db.getAllAsync(
    'SELECT * FROM audiobestand WHERE boek_id = ? ORDER BY volgnummer;',
    [boekId]
  );
}

/** Zet 'laatst_geopend' op nu (aanroepen als het kind een boek opent). */
export async function markeerBoekGeopend(boekId) {
  const db = await getDb();
  await db.runAsync(
    "UPDATE boek SET laatst_geopend = datetime('now') WHERE boek_id = ?;",
    [boekId]
  );
}

// ---------------------------------------------------------
// Downloads
// ---------------------------------------------------------

/** Downloads die (opnieuw) gestart moeten worden. */
export async function getOpenstaandeDownloads() {
  const db = await getDb();
  return db.getAllAsync(
    "SELECT * FROM audiobestand WHERE download_status IN ('wachtend', 'mislukt') ORDER BY boek_id, volgnummer;"
  );
}

/** Zet de downloadstatus van een audiobestand. */
export async function zetDownloadStatus(audioId, status) {
  const db = await getDb();
  await db.runAsync(
    'UPDATE audiobestand SET download_status = ? WHERE audio_id = ?;',
    [status, audioId]
  );
}

/** Aanroepen als een download gelukt is. */
export async function markeerDownloadKlaar(audioId, lokaalPad, grootteBytes) {
  const db = await getDb();
  await db.runAsync(
    `UPDATE audiobestand
        SET download_status = 'klaar',
            lokaal_pad      = ?,
            grootte_bytes   = ?,
            gedownload_op   = datetime('now')
      WHERE audio_id = ?;`,
    [lokaalPad, grootteBytes, audioId]
  );
}

// ---------------------------------------------------------
// MP3 als BLOB (alleen lokaal, wordt niet gesynct)
// ---------------------------------------------------------

/**
 * Downloadt de mp3 van Azure en slaat hem als BLOB op in SQLite.
 * Zet daarna de downloadstatus op 'klaar' (of 'mislukt' bij een fout).
 *
 * azure_url is het pad van het bestand in de Azure-container, zoals 'grote-bos/0.mp3' (zie
 * syncBoeken.ts). De container is privé: vraagUrl(boek, volgnummer) geeft vlak voor de download een
 * tijdelijke link (SAS-URL). Gebruik daarvoor downloadHoofdstuk in download.ts. Staat er al een
 * volledige https-url in azure_url, dan wordt die direct gebruikt.
 * @param {number} audioId
 * @param {((boek: string, volgnummer: number) => Promise<string>) | null} [vraagUrl]
 */
export async function downloadMp3NaarBlob(audioId, vraagUrl = null) {
  const db = await getDb();
  const rij = await db.getFirstAsync(
    'SELECT boek_id, volgnummer, azure_url FROM audiobestand WHERE audio_id = ?;',
    [audioId]
  );
  if (!rij) throw new Error(`Audiobestand ${audioId} bestaat niet`);

  await zetDownloadStatus(audioId, 'bezig');
  try {
    let url = rij.azure_url;
    if (!/^https?:\/\//.test(url)) {
      if (!vraagUrl) throw new Error(`Geen link voor ${url}: geef vraagUrl mee (zie download.ts)`);
      url = await vraagUrl(rij.boek_id, rij.volgnummer);
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Download mislukt: HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    await slaMp3Op(audioId, bytes);
    return bytes.length;
  } catch (e) {
    await zetDownloadStatus(audioId, 'mislukt');
    throw e;
  }
}

/** Slaat mp3-bytes (Uint8Array) op als BLOB en zet de status op 'klaar'. */
export async function slaMp3Op(audioId, bytes) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO audio_blob (audio_id, mp3, opgeslagen_op)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(audio_id) DO UPDATE SET
         mp3           = excluded.mp3,
         opgeslagen_op = excluded.opgeslagen_op;`,
      [audioId, bytes]
    );
    await db.runAsync(
      `UPDATE audiobestand
          SET download_status = 'klaar',
              grootte_bytes   = ?,
              lokaal_pad      = 'sqlite:audio_blob',
              gedownload_op   = datetime('now')
        WHERE audio_id = ?;`,
      [bytes.length, audioId]
    );
  });
}

/** Haalt de mp3 op als Uint8Array, of null als hij er niet is. */
export async function getMp3(audioId) {
  const db = await getDb();
  const rij = await db.getFirstAsync(
    'SELECT mp3 FROM audio_blob WHERE audio_id = ?;',
    [audioId]
  );
  return rij ? rij.mp3 : null;
}

// ---------------------------------------------------------
// Luisterpositie
// ---------------------------------------------------------

/**
 * Slaat op waar het kind gebleven is (overschrijft de vorige positie van dit kind in dit boek).
 * bijgewerktOp: alleen meegeven bij een positie uit Supabase ('YYYY-MM-DD HH:MM:SS', UTC);
 * anders is het nu.
 * @param {string | number} kindId
 * @param {string} boekId
 * @param {number} audioId
 * @param {number} positieSeconden
 * @param {string | null} [bijgewerktOp]
 */
export async function slaPositieOp(kindId, boekId, audioId, positieSeconden, bijgewerktOp = null) {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO luisterpositie (kind_id, boek_id, audio_id, positie_seconden, bijgewerkt_op)
     VALUES (?, ?, ?, ?, COALESCE(?, datetime('now')))
     ON CONFLICT(kind_id, boek_id) DO UPDATE SET
       audio_id         = excluded.audio_id,
       positie_seconden = excluded.positie_seconden,
       bijgewerkt_op    = excluded.bijgewerkt_op;`,
    [String(kindId), boekId, audioId, Math.max(0, Math.floor(positieSeconden)), bijgewerktOp]
  );
}

/** Haalt de luisterpositie van een kind in een boek op, of null als het nog niet begonnen is. */
export async function getPositie(kindId, boekId) {
  const db = await getDb();
  return db.getFirstAsync(
    `SELECT l.kind_id, l.boek_id, l.audio_id, l.positie_seconden, l.bijgewerkt_op, a.lokaal_pad, a.volgnummer
       FROM luisterpositie l
       JOIN audiobestand a ON a.audio_id = l.audio_id
      WHERE l.kind_id = ? AND l.boek_id = ?;`,
    [String(kindId), boekId]
  );
}

/** Alle luisterposities op dit toestel, met het hoofdstuknummer (voor de sync met Supabase). */
export async function getAlleLuisterposities() {
  const db = await getDb();
  return db.getAllAsync(
    `SELECT l.kind_id, l.boek_id, a.volgnummer, l.positie_seconden, l.bijgewerkt_op
       FROM luisterpositie l
       JOIN audiobestand a ON a.audio_id = l.audio_id;`
  );
}

/** Het audio_id van een hoofdstuk, of null als dat hoofdstuk hier (nog) niet staat. */
export async function getAudioId(boekId, volgnummer) {
  const db = await getDb();
  const rij = await db.getFirstAsync(
    'SELECT audio_id FROM audiobestand WHERE boek_id = ? AND volgnummer = ?;',
    [boekId, volgnummer]
  );
  return rij ? rij.audio_id : null;
}

// ---------------------------------------------------------
// Opruimen
// ---------------------------------------------------------

/**
 * Verwijdert verlopen boeken. Door ON DELETE CASCADE gaan de
 * audiobestanden, de mp3-BLOBs en de luisterpositie automatisch mee.
 * VACUUM geeft daarna de vrijgekomen ruimte terug aan de telefoon.
 */
export async function ruimVerlopenBoekenOp() {
  const db = await getDb();

  const resultaat = await db.runAsync(
    "DELETE FROM boek WHERE verloopt_op < datetime('now');"
  );

  if (resultaat.changes > 0) {
    await db.execAsync('VACUUM;');
  }

  return { verwijderdeBoeken: resultaat.changes };
}
