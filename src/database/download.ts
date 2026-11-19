import { audiobestandUrl } from '@/state/database';
import { downloadMp3NaarBlob } from './db';

/**
 * Downloadt één hoofdstuk uit Azure en bewaart de mp3 als BLOB in de cache-database (audio_blob).
 * Vlak voor de download vraagt de app via Supabase een tijdelijke link (audiobestandUrl, de Edge
 * Function audiobestand-sas-url). Daarvoor moet een ouder zijn ingelogd. Geeft het aantal bytes.
 */
export function downloadHoofdstuk(audioId: number): Promise<number> {
  return downloadMp3NaarBlob(audioId, async (boek: string, volgnummer: number) => (await audiobestandUrl(boek, volgnummer)).url);
}
