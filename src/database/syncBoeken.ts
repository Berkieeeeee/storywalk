import type { SQLiteDatabase } from 'expo-sqlite';
import { slaBoekOp } from './db';

// Houdt de boeken en hoofdstukken in de cache-database (storywalk_cache.db, zie db.js) gelijk aan de
// audioboeken in storywalk.db (zie src/db/local.ts). Eén kant op: storywalk.db is de bron, de cache volgt.
//
// - Per hoofdstuk komt in audiobestand het pad van de mp3 in Azure: '<code>/<nummer>.mp3', zoals
//   de Edge Function audiobestand-sas-url het verwacht (zie README, Audiobestanden in Azure). De
//   tijdelijke link om te downloaden vraagt de app pas vlak voor de download (download.ts).
// - Nieuwe boeken en hoofdstukken komen erbij, titels worden bijgewerkt. slaBoekOp gebruikt
//   ON CONFLICT ... DO UPDATE, dus downloads, mp3's en luisterposities blijven staan.
// - Boeken die uit storywalk.db verdwijnen, worden hier niet verwijderd: dat zou via CASCADE ook de
//   gedownloade mp3's weggooien. Ze verdwijnen vanzelf als ze verlopen (ruimVerlopenBoekenOp).
//
// Er gaat niets naar Supabase: boek, audiobestand en audio_blob blijven alleen op de telefoon.
export async function syncBoeken(bron: SQLiteDatabase) {
  const boeken = await bron.getAllAsync<{ code: string; titel: string }>('SELECT code, titel FROM audioboek ORDER BY volgorde, code');
  const hoofdstukken = await bron.getAllAsync<{ boek: string; nummer: number; titel: string }>(
    'SELECT boek, nummer, titel FROM hoofdstuk ORDER BY boek, nummer',
  );
  for (const boek of boeken) {
    const bestanden = hoofdstukken
      .filter((h) => h.boek === boek.code)
      .map((h) => ({ volgnummer: h.nummer, titel: h.titel, azure_url: mp3Pad(boek.code, h.nummer) }));
    await slaBoekOp({ boek_id: boek.code, titel: boek.titel }, bestanden);
  }
  return boeken.length;
}

/** Het pad van een hoofdstuk in de Azure-container. */
export const mp3Pad = (boek: string, nummer: number) => `${boek}/${nummer}.mp3`;
