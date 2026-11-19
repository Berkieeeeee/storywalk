// StoryWalk - snelle test om te zien of de SQLite-koppeling werkt.
// Roep testDatabase() één keer aan (bijv. vanuit een knop) en kijk in de terminal.
// Haal deze aanroep weer weg voordat de app echt gebruikt wordt.

import {
  getDb,
  slaBoekOp,
  getBoekOverzicht,
  markeerDownloadKlaar,
  getAudiobestanden,
  slaPositieOp,
  getPositie,
  slaMp3Op,
  getMp3,
} from './db';

export async function testDatabase() {
  const log = (stap, ok, extra = '') =>
    console.log(`${ok ? 'GESLAAGD' : 'MISLUKT '} | ${stap}${extra ? ' | ' + extra : ''}`);

  try {
    // 1. Database openen + foreign keys aan
    const db = await getDb();
    const fk = await db.getFirstAsync('PRAGMA foreign_keys;');
    log('1. Database geopend, foreign keys aan', fk?.foreign_keys === 1);

    // 2. Testboek opslaan met 2 hoofdstukken
    await slaBoekOp(
      { boek_id: 'TEST-001', titel: 'Testboek app' },
      [
        { volgnummer: 1, azure_url: 'https://test.nl/1.mp3' },
        { volgnummer: 2, azure_url: 'https://test.nl/2.mp3' },
      ]
    );
    const bestanden = await getAudiobestanden('TEST-001');
    log('2. Boek + 2 hoofdstukken opgeslagen', bestanden.length === 2);

    // 3. Eerste hoofdstuk als gedownload markeren
    await markeerDownloadKlaar(bestanden[0].audio_id, 'audio/test/1.mp3', 1000);
    const overzicht = await getBoekOverzicht();
    const testboek = overzicht.find((b) => b.boek_id === 'TEST-001');
    log('3. Download klaar gemarkeerd', testboek?.aantal_gedownload === 1,
        `${testboek?.aantal_gedownload} van ${testboek?.aantal_bestanden}`);

    // 4. Luisterpositie opslaan en teruglezen
    await slaPositieOp('TEST-001', bestanden[0].audio_id, 42);
    const positie = await getPositie('TEST-001');
    log('4. Luisterpositie opgeslagen en teruggelezen', positie?.positie_seconden === 42,
        `${positie?.positie_seconden} sec`);

    // 4b. MP3 als BLOB opslaan en teruglezen (nep-mp3 van 5 bytes)
    await slaMp3Op(bestanden[1].audio_id, new Uint8Array([73, 68, 51, 4, 0]));
    const mp3 = await getMp3(bestanden[1].audio_id);
    log('4b. MP3 als BLOB opgeslagen en teruggelezen', mp3?.length === 5, `${mp3?.length} bytes`);

    // 5. Foreign key: hoofdstuk bij onbekend boek moet geweigerd worden
    let geweigerd = false;
    try {
      await db.runAsync(
        "INSERT INTO audiobestand (boek_id, volgnummer, azure_url) VALUES ('BESTAAT-NIET', 1, 'x');"
      );
    } catch (e) {
      geweigerd = true;
    }
    log('5. Hoofdstuk bij onbekend boek geweigerd', geweigerd);

    // Opruimen: testboek weer weghalen (CASCADE haalt de rest mee)
    await db.runAsync("DELETE FROM boek WHERE boek_id = 'TEST-001';");
    const rest = await getAudiobestanden('TEST-001');
    const blobs = await db.getFirstAsync(
      'SELECT COUNT(*) AS n FROM audio_blob WHERE audio_id IN (?, ?);',
      [bestanden[0].audio_id, bestanden[1].audio_id]
    );
    log('6. Testboek verwijderd, hoofdstukken en mp3 mee (CASCADE)', rest.length === 0 && blobs?.n === 0);
  } catch (e) {
    console.log('MISLUKT  | Onverwachte fout:', e.message);
  }
}
