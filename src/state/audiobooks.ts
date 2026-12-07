import * as FileSystem from 'expo-file-system/legacy';
import type { SQLiteDatabase } from 'expo-sqlite';
import { AccountError, OFFLINE } from './accounts';
import { nieuwLokaalId } from '@/db/additiveEvents';
import {
  cacheAudiobook,
  clearAudiobookDownloads,
  deleteAudiobookDownload as deleteAudiobookDownloadRecord,
  deleteLocalAudiobook as deleteLocalAudiobookRecord,
  getAudiobookDownload,
  getCachedAudiobook,
  getLocalAudiobook,
  replaceAudiobookCatalog,
  saveLocalAudiobook,
  saveAudiobookDownload,
  setAudiobookDownloadStatus,
  type LocalAudiobookDTO,
} from '@/db/audiobookStore';
import { getAudiobook, getAudiobookCatalog, getAudiobookDownloadUrl } from './database';

type PickedFile = {
  uri: string;
  name: string;
  mimeType?: string | null;
};

function extension(file: PickedFile, allowed: string[], mimeExtensions: Record<string, string>) {
  const found = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (found && allowed.includes(found)) return found;
  const fromMime = file.mimeType ? mimeExtensions[file.mimeType] : undefined;
  if (fromMime) return fromMime;
  throw new Error(`Bestandstype van "${file.name}" wordt niet ondersteund.`);
}

export async function createLocalAudiobook(
  db: SQLiteDatabase,
  title: string,
  description: string,
  audio: PickedFile,
  cover: PickedFile,
): Promise<LocalAudiobookDTO> {
  const directory = FileSystem.documentDirectory;
  if (!directory) throw new Error('Bestandsopslag is niet beschikbaar op dit toestel.');
  const id = `local-${await nieuwLokaalId(db)}`;
  const folder = `${directory}storywalk-local-audiobooks/${id}/`;
  const audioExtension = extension(audio, ['mp3', 'm4a', 'aac'], {
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
    'audio/x-m4a': 'm4a',
  });
  const coverExtension = extension(cover, ['jpg', 'jpeg', 'png', 'webp'], {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  });
  const audioUri = `${folder}audio.${audioExtension}`;
  const coverUri = `${folder}cover.${coverExtension}`;

  await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  try {
    await FileSystem.copyAsync({ from: audio.uri, to: audioUri });
    await FileSystem.copyAsync({ from: cover.uri, to: coverUri });
    const info = await FileSystem.getInfoAsync(audioUri);
    if (!info.exists || !info.size) throw new Error('Het gekopieerde audiobestand is leeg.');

    const book: LocalAudiobookDTO = {
      id,
      title,
      description,
      coverImagePath: null,
      durationSeconds: 0,
      fileSizeBytes: info.size,
      localOnly: true,
      localAudioUri: audioUri,
      localCoverUri: coverUri,
    };
    await saveLocalAudiobook(db, book);
    return book;
  } catch (error) {
    await FileSystem.deleteAsync(folder, { idempotent: true }).catch((cleanupError: unknown) =>
      console.warn('Onvolledige lokale audioboekbestanden opruimen mislukt:', cleanupError),
    );
    throw error;
  }
}

export async function deleteLocalAudiobook(db: SQLiteDatabase, id: string) {
  const book = await getLocalAudiobook(db, id);
  if (!book) return;
  const folder = book.localAudioUri.slice(0, book.localAudioUri.lastIndexOf('/') + 1);
  await FileSystem.deleteAsync(folder, { idempotent: true });
  await deleteLocalAudiobookRecord(db, id);
}

async function cachedMetadataForStory(db: SQLiteDatabase, code: string) {
  return getCachedAudiobook(db, code);
}

export async function refreshAudiobookCatalog(db: SQLiteDatabase) {
  const books = await getAudiobookCatalog();
  const staleFiles = await replaceAudiobookCatalog(db, books);
  for (const uri of staleFiles) {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch((error: unknown) =>
      console.warn('Verwijderde audioboekdownload opruimen mislukt:', error),
    );
  }
  return books;
}

export async function resolveAudiobookSource(db: SQLiteDatabase, parentId: string, code: string) {
  const localBook = await getLocalAudiobook(db, code);
  if (localBook) {
    const info = await FileSystem.getInfoAsync(localBook.localAudioUri);
    if (!info.exists || (info.size !== undefined && info.size === 0)) {
      throw new AccountError(`Het lokale audiobestand van "${localBook.title}" ontbreekt op dit toestel.`);
    }
    return { uri: localBook.localAudioUri, metadata: localBook, expiresAt: null };
  }

  let cachedMetadata = await cachedMetadataForStory(db, code);
  const download = await getAudiobookDownload(db, parentId, code);
  if (download?.local_file_uri) {
    const info = await FileSystem.getInfoAsync(download.local_file_uri);
    if (info.exists && (info.size === undefined || info.size > 0)) {
      return { uri: download.local_file_uri, metadata: cachedMetadata, expiresAt: null };
    }
  }

  let metadata = cachedMetadata;
  if (!metadata) {
    await refreshAudiobookCatalog(db);
    cachedMetadata = await cachedMetadataForStory(db, code);
    metadata = cachedMetadata;
  }
  try {
    if (!metadata) throw new AccountError(`Geen catalogusvermelding gevonden voor "${code}".`);
    metadata = await getAudiobook(metadata.id);
    await cacheAudiobook(db, metadata);
  } catch (error) {
    if (!(error instanceof AccountError) || error.message !== OFFLINE || !cachedMetadata) throw error;
  }

  if (!metadata) throw new AccountError(`Geen catalogusvermelding gevonden voor "${code}".`);
  const signed = await getAudiobookDownloadUrl(metadata.id);
  return { uri: signed.url, metadata, expiresAt: signed.expiresAt };
}

export async function downloadAudiobook(db: SQLiteDatabase, parentId: string, code: string) {
  const directory = FileSystem.documentDirectory;
  if (!directory) throw new Error('Bestandsopslag is niet beschikbaar op dit toestel.');
  if (!/^[a-zA-Z0-9_-]+$/.test(code)) throw new Error(`Ongeldige audioboekcode: ${code}`);

  const previous = await getAudiobookDownload(db, parentId, code);
  const folder = `${directory}storywalk-audiobooks/`;
  const tempUri = `${folder}${code}-${Date.now()}.download`;
  await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  await setAudiobookDownloadStatus(db, parentId, code, 'downloading');
  let finalUri: string | null = null;
  let saved = false;

  try {
    let metadata = await cachedMetadataForStory(db, code);
    if (!metadata) {
      await refreshAudiobookCatalog(db);
      metadata = await cachedMetadataForStory(db, code);
    }
    if (!metadata) throw new AccountError(`Geen catalogusvermelding gevonden voor "${code}".`);
    metadata = await getAudiobook(metadata.id);
    await cacheAudiobook(db, metadata);
    const { url } = await getAudiobookDownloadUrl(metadata.id);
    const extension = new URL(url).pathname.match(/\.(mp3|m4a|aac)$/i)?.[1]?.toLowerCase();
    if (!extension) throw new Error('De downloadlink verwijst niet naar een ondersteund audiobestand.');
    finalUri = `${folder}${code}-${Date.now()}.${extension}`;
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
    if (!saved && finalUri) {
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

export async function deleteDownloadedAudiobook(db: SQLiteDatabase, parentId: string, code: string) {
  const download = await getAudiobookDownload(db, parentId, code);
  if (!download) return;
  if (download.local_file_uri) {
    await FileSystem.deleteAsync(download.local_file_uri, { idempotent: true });
  }
  await deleteAudiobookDownloadRecord(db, parentId, code);
}
