import * as FileSystem from 'expo-file-system/legacy';
import type { SQLiteDatabase } from 'expo-sqlite';
import { AccountError, OFFLINE } from './accounts';
import {
  cacheAudiobook,
  cacheAudiobookCatalog,
  clearAudiobookDownloads,
  getAudiobookDownload,
  getCachedAudiobook,
  saveAudiobookDownload,
  setAudiobookDownloadStatus,
} from '@/db/audiobookStore';
import { getAudiobook, getAudiobookCatalog, getAudiobookDownloadUrl } from './database';

export async function refreshAudiobookCatalog(db: SQLiteDatabase) {
  const books = await getAudiobookCatalog();
  await cacheAudiobookCatalog(db, books);
  return books;
}

export async function resolveAudiobookSource(db: SQLiteDatabase, parentId: string, code: string) {
  const cachedMetadata = await getCachedAudiobook(db, code);
  const download = await getAudiobookDownload(db, parentId, code);
  if (download?.local_file_uri) {
    const info = await FileSystem.getInfoAsync(download.local_file_uri);
    if (info.exists && (info.size === undefined || info.size > 0)) {
      return { uri: download.local_file_uri, metadata: cachedMetadata, expiresAt: null };
    }
  }

  let metadata = cachedMetadata;
  try {
    metadata = await getAudiobook(code);
    await cacheAudiobook(db, metadata);
  } catch (error) {
    if (!(error instanceof AccountError) || error.message !== OFFLINE || !cachedMetadata) throw error;
  }

  const signed = await getAudiobookDownloadUrl(code);
  return { uri: signed.url, metadata, expiresAt: signed.expiresAt };
}

export async function downloadAudiobook(db: SQLiteDatabase, parentId: string, code: string) {
  const directory = FileSystem.documentDirectory;
  if (!directory) throw new Error('Bestandsopslag is niet beschikbaar op dit toestel.');
  if (!/^[a-zA-Z0-9_-]+$/.test(code)) throw new Error(`Ongeldige audioboekcode: ${code}`);

  const previous = await getAudiobookDownload(db, parentId, code);
  const folder = `${directory}storywalk-audiobooks/`;
  const tempUri = `${folder}${code}-${Date.now()}.download`;
  const finalUri = `${folder}${code}-${Date.now()}.mp3`;
  await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  await setAudiobookDownloadStatus(db, parentId, code, 'downloading');
  let saved = false;

  try {
    const metadata = await getAudiobook(code);
    await cacheAudiobook(db, metadata);
    const { url } = await getAudiobookDownloadUrl(code);
    const result = await FileSystem.downloadAsync(url, tempUri).catch(() => {
      throw new Error('Audioboek downloaden mislukt. Controleer je verbinding en probeer het opnieuw.');
    });
    if (result.status < 200 || result.status >= 300) {
      throw new Error(`Audioboek downloaden mislukt (HTTP ${result.status}).`);
    }
    const info = await FileSystem.getInfoAsync(tempUri);
    if (!info.exists || !info.size) throw new Error('Het gedownloade audioboekbestand is leeg.');
    await FileSystem.moveAsync({ from: tempUri, to: finalUri });
    await saveAudiobookDownload(db, parentId, code, finalUri, info.size);
    saved = true;
    if (previous?.local_file_uri && previous.local_file_uri !== finalUri) {
      await FileSystem.deleteAsync(previous.local_file_uri, { idempotent: true }).catch((cleanupError: unknown) =>
        console.warn('Oude audioboekdownload opruimen mislukt:', cleanupError),
      );
    }
    return { uri: finalUri, size: info.size };
  } catch (error) {
    await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch((cleanupError: unknown) =>
      console.warn('Tijdelijk audiobestand opruimen mislukt:', cleanupError),
    );
    if (!saved) {
      await FileSystem.deleteAsync(finalUri, { idempotent: true }).catch((cleanupError: unknown) =>
        console.warn('Onvolledige audioboekdownload opruimen mislukt:', cleanupError),
      );
    }
    await setAudiobookDownloadStatus(db, parentId, code, previous?.local_file_uri ? 'completed' : 'failed').catch(
      (saveError: unknown) => console.warn('Downloadstatus opslaan mislukt:', saveError),
    );
    throw error;
  }
}

export async function clearDownloadedAudiobooks(db: SQLiteDatabase, parentId: string) {
  const uris = await clearAudiobookDownloads(db, parentId);
  for (const uri of uris) await FileSystem.deleteAsync(uri, { idempotent: true });
}
