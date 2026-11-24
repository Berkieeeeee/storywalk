import type { SQLiteDatabase } from 'expo-sqlite';
import { getGedownloadeAudioboeken, slaGedownloadAudioboekOp } from '@/db/gedownloadeAudioboeken';
import type { AudiobookDto } from '@/types/audiobook';
import { getAudiobookDownloadUrl } from './audiobookApi';
import { AccountError, OFFLINE } from './accounts';

/** Downloadt een volledige audioboekfile en bewaart de bytes met metadata in SQLite. */
export async function downloadAudioboek(db: SQLiteDatabase, boek: AudiobookDto): Promise<void> {
  const downloads = await getGedownloadeAudioboeken(db);
  if (downloads.some((download) => download.id === boek.id)) return;

  const { downloadUrl } = await getAudiobookDownloadUrl(boek.id);
  let response: Response;
  try {
    response = await fetch(downloadUrl);
  } catch {
    throw new AccountError(OFFLINE);
  }
  if (!response.ok) {
    console.warn(`[audiobook-download] Download van ${boek.id} gaf HTTP ${response.status}.`);
    throw new AccountError(`Download van ${boek.fileName} mislukt (HTTP ${response.status}).`);
  }

  const audio = new Uint8Array(await response.arrayBuffer());
  if (audio.byteLength === 0) throw new AccountError(`Download van ${boek.fileName} bevat geen audio.`);
  await slaGedownloadAudioboekOp(db, boek, audio);
}
