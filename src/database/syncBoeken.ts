import type { SQLiteDatabase } from 'expo-sqlite';
import { slaBoekOp } from './db';

// Houdt de boeken in de cache-database (storywalk_cache.db, zie db.js) gelijk aan de audioboeken in
// storywalk.db (zie src/db/local.ts). Eén kant op: storywalk.db is de bron, de cache volgt.
//
// - Nieuwe boeken komen erbij, titels worden bijgewerkt. slaBoekOp gebruikt ON CONFLICT ... DO UPDATE,
//   dus downloads, mp3's en luisterposities van een bestaand boek blijven staan.
// - Boeken die uit storywalk.db verdwijnen, worden hier niet verwijderd: dat zou via CASCADE ook de
//   gedownloade mp3's weggooien. Ze verdwijnen vanzelf als ze verlopen (ruimVerlopenBoekenOp).
// - Hoofdstukken (audiobestand) komen er pas in als er een mp3-url per hoofdstuk is. Die staan in
//   Supabase (audioboek.audiobestand_url) nog niet ingevuld, en dat is één url per boek.
//
// Er gaat niets naar Supabase: boek, audiobestand en audio_blob blijven alleen op de telefoon.
export async function syncBoeken(bron: SQLiteDatabase) {
  const boeken = await bron.getAllAsync<{ code: string; titel: string }>('SELECT code, titel FROM audioboek ORDER BY volgorde, code');
  for (const boek of boeken) {
    await slaBoekOp({ boek_id: boek.code, titel: boek.titel }, []);
  }
  return boeken.length;
}
