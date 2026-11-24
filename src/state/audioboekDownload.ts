import type { SQLiteDatabase } from 'expo-sqlite';
import {
  getBoekDownloadStatus,
  isAudiobestandGedownload,
  markeerDownloadKlaar,
  slaAudiobestandenOp,
  zetDownloadStatus,
} from '@/db/audiobestanden';
import { AccountError } from './accounts';
import { audiobestandUrl, getAudiobestandenVoorBoek } from './database';

export type DownloadVoortgang = { klaar: number; totaal: number };

/** Downloadt alle geregistreerde audio van een boek en bewaart de bytes als SQLite-BLOBs. */
export async function downloadAudioboek(
  db: SQLiteDatabase,
  boek: string,
  voortgang: (status: DownloadVoortgang) => void,
): Promise<DownloadVoortgang> {
  const bestanden = await getAudiobestandenVoorBoek(boek);
  await slaAudiobestandenOp(
    db,
    boek,
    bestanden.map(({ nummer, bestandsnaam, duur_seconden }) => ({ nummer, bestandsnaam, duur_seconden: duur_seconden ?? undefined })),
  );

  const bestaand = await getBoekDownloadStatus(db, boek);
  let klaar = bestaand.aantal_gedownload;
  voortgang({ klaar, totaal: bestanden.length });

  for (const bestand of bestanden) {
    if (await isAudiobestandGedownload(db, boek, bestand.nummer)) continue;

    await zetDownloadStatus(db, boek, bestand.nummer, 'bezig');
    try {
      const { url } = await audiobestandUrl(boek, bestand.nummer);
      const response = await fetch(url);
      if (!response.ok) throw new Error(`De server gaf HTTP ${response.status} bij het downloaden.`);

      const audio = new Uint8Array(await response.arrayBuffer());
      if (audio.byteLength === 0) throw new Error('Het audiobestand is leeg.');
      await markeerDownloadKlaar(db, boek, bestand.nummer, audio);
      klaar++;
      voortgang({ klaar, totaal: bestanden.length });
    } catch (error) {
      await zetDownloadStatus(db, boek, bestand.nummer, 'mislukt');
      const reden = error instanceof Error ? error.message : 'Onbekende downloadfout.';
      throw new AccountError(`Download van ${bestand.bestandsnaam} mislukt: ${reden}`);
    }
  }

  return { klaar: bestanden.length, totaal: bestanden.length };
}
