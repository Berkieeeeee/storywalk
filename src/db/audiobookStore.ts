import type { SQLiteDatabase } from 'expo-sqlite';
import type { AudiobookCatalogDTO } from '@/state/dto';
import { withSerializedTransaction } from './transactions';

export type LocalPlaybackPosition = {
  childId: string;
  bookCode: string;
  positionSeconds: number;
  updatedAt: string;
};

export type LocalAudiobookDTO = Omit<AudiobookCatalogDTO, 'description'> & {
  description: string;
  localOnly: true;
  localAudioUri: string;
  localCoverUri: string;
};

type LocalAudiobookRow = {
  id: string;
  title: string;
  description: string;
  audio_uri: string;
  cover_uri: string;
  file_size_bytes: number;
};

type AudiobookDownload = {
  local_file_uri: string | null;
  file_size_bytes: number | null;
  downloaded_at: string | null;
  download_status: 'downloading' | 'completed' | 'failed';
};

type PlaybackRow = {
  child_id: string;
  book_code: string;
  position_seconds: number;
  updated_at: string;
  sync_status: 'pending' | 'synced';
};

const placeholders = (count: number) => Array.from({ length: count }, () => '?').join(', ');

async function writeAudiobookCatalog(db: SQLiteDatabase, books: AudiobookCatalogDTO[], cachedAt: string) {
  for (const book of books) {
    await db.runAsync(
      `INSERT INTO audiobook_catalog (
         code, remote_id, title, description, cover_image_path, duration_seconds, file_size_bytes, cached_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET
         remote_id = excluded.remote_id,
         title = excluded.title,
         description = excluded.description,
         cover_image_path = excluded.cover_image_path,
         duration_seconds = excluded.duration_seconds,
         file_size_bytes = excluded.file_size_bytes,
         cached_at = excluded.cached_at`,
      book.id,
      book.id,
      book.title,
      book.description,
      book.coverImagePath,
      book.durationSeconds,
      book.fileSizeBytes,
      cachedAt,
    );
  }
}

export async function cacheAudiobookCatalog(db: SQLiteDatabase, books: AudiobookCatalogDTO[]) {
  const cachedAt = new Date().toISOString();
  await withSerializedTransaction(db, () => writeAudiobookCatalog(db, books, cachedAt));
}

export async function replaceAudiobookCatalog(db: SQLiteDatabase, books: AudiobookCatalogDTO[]) {
  const cachedAt = new Date().toISOString();
  return withSerializedTransaction(db, async () => {
    const ids = books.map((book) => book.id);
    const staleDownloads = ids.length
      ? await db.getAllAsync<{ local_file_uri: string | null }>(
          `SELECT local_file_uri FROM audiobook_downloads WHERE book_code NOT IN (${placeholders(ids.length)})`,
          ids,
        )
      : await db.getAllAsync<{ local_file_uri: string | null }>('SELECT local_file_uri FROM audiobook_downloads');
    if (ids.length) {
      await db.runAsync(`DELETE FROM audiobook_downloads WHERE book_code NOT IN (${placeholders(ids.length)})`, ids);
      await db.runAsync(
        `DELETE FROM audiobook_playback_positions
          WHERE book_code NOT LIKE 'local-%' AND book_code NOT IN (${placeholders(ids.length)})`,
        ids,
      );
    } else {
      await db.runAsync('DELETE FROM audiobook_downloads');
      await db.runAsync("DELETE FROM audiobook_playback_positions WHERE book_code NOT LIKE 'local-%'");
    }
    await db.runAsync('DELETE FROM audiobook_catalog');
    await writeAudiobookCatalog(db, books, cachedAt);
    return staleDownloads.flatMap((row) => (row.local_file_uri ? [row.local_file_uri] : []));
  });
}

export function getCachedAudiobookCatalog(db: SQLiteDatabase) {
  return db.getAllAsync<AudiobookCatalogDTO>(
    `SELECT remote_id AS id, title, description, cover_image_path AS coverImagePath,
            duration_seconds AS durationSeconds, file_size_bytes AS fileSizeBytes
       FROM audiobook_catalog
      WHERE code = remote_id
      ORDER BY title COLLATE NOCASE`,
  );
}

export async function cacheAudiobook(db: SQLiteDatabase, book: AudiobookCatalogDTO) {
  await cacheAudiobookCatalog(db, [book]);
}

export async function saveLocalAudiobook(db: SQLiteDatabase, book: LocalAudiobookDTO) {
  await db.runAsync(
    `INSERT INTO device_audiobooks (id, title, description, audio_uri, cover_uri, file_size_bytes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       description = excluded.description,
       audio_uri = excluded.audio_uri,
       cover_uri = excluded.cover_uri,
       file_size_bytes = excluded.file_size_bytes`,
    book.id,
    book.title,
    book.description,
    book.localAudioUri,
    book.localCoverUri,
    book.fileSizeBytes,
    new Date().toISOString(),
  );
}

export async function deleteLocalAudiobook(db: SQLiteDatabase, id: string) {
  return withSerializedTransaction(db, async () => {
    const book = await getLocalAudiobook(db, id);
    if (!book) return null;
    await db.runAsync('DELETE FROM device_audiobook_selections WHERE audiobook_id = ?', id);
    await db.runAsync('DELETE FROM device_child_audiobook_blocks WHERE audiobook_id = ?', id);
    await db.runAsync('DELETE FROM audiobook_playback_positions WHERE book_code = ?', id);
    await db.runAsync('DELETE FROM device_audiobooks WHERE id = ?', id);
    return book;
  });
}

export async function getLocalAudiobookCatalog(db: SQLiteDatabase): Promise<LocalAudiobookDTO[]> {
  const rows = await db.getAllAsync<LocalAudiobookRow>(
    `SELECT id, title, description, audio_uri, cover_uri, file_size_bytes
       FROM device_audiobooks ORDER BY title COLLATE NOCASE`,
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    coverImagePath: null,
    durationSeconds: 0,
    fileSizeBytes: row.file_size_bytes,
    localOnly: true,
    localAudioUri: row.audio_uri,
    localCoverUri: row.cover_uri,
  }));
}

export async function getLocalAudiobook(db: SQLiteDatabase, id: string): Promise<LocalAudiobookDTO | null> {
  const row = await db.getFirstAsync<LocalAudiobookRow>(
    `SELECT id, title, description, audio_uri, cover_uri, file_size_bytes
       FROM device_audiobooks WHERE id = ?`,
    id,
  );
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    coverImagePath: null,
    durationSeconds: 0,
    fileSizeBytes: row.file_size_bytes,
    localOnly: true,
    localAudioUri: row.audio_uri,
    localCoverUri: row.cover_uri,
  };
}

export async function saveLocalAudiobookSelection(db: SQLiteDatabase, childId: string, audiobookId: string) {
  await db.runAsync(
    `INSERT INTO device_audiobook_selections (child_id, audiobook_id) VALUES (?, ?)
     ON CONFLICT(child_id) DO UPDATE SET audiobook_id = excluded.audiobook_id`,
    childId,
    audiobookId,
  );
}

export async function clearLocalAudiobookSelection(db: SQLiteDatabase, childId: string) {
  await db.runAsync('DELETE FROM device_audiobook_selections WHERE child_id = ?', childId);
}

export async function getLocalAudiobookSelections(db: SQLiteDatabase, childIds: string[]) {
  if (childIds.length === 0) return new Map<string, string>();
  const rows = await db.getAllAsync<{ child_id: string; audiobook_id: string }>(
    `SELECT child_id, audiobook_id FROM device_audiobook_selections
      WHERE child_id IN (${placeholders(childIds.length)})`,
    childIds,
  );
  return new Map(rows.map((row) => [row.child_id, row.audiobook_id]));
}

export async function getBlockedAudiobookIds(db: SQLiteDatabase, childId: string) {
  const rows = await db.getAllAsync<{ audiobook_id: string }>(
    'SELECT audiobook_id FROM device_child_audiobook_blocks WHERE child_id = ?',
    childId,
  );
  return new Set(rows.map((row) => row.audiobook_id));
}

export async function isAudiobookAllowed(db: SQLiteDatabase, childId: string, audiobookId: string) {
  const row = await db.getFirstAsync<{ audiobook_id: string }>(
    'SELECT audiobook_id FROM device_child_audiobook_blocks WHERE child_id = ? AND audiobook_id = ?',
    childId,
    audiobookId,
  );
  return !row;
}

export async function setAudiobookAllowed(db: SQLiteDatabase, childId: string, audiobookId: string, allowed: boolean) {
  if (allowed) {
    await db.runAsync(
      'DELETE FROM device_child_audiobook_blocks WHERE child_id = ? AND audiobook_id = ?',
      childId,
      audiobookId,
    );
    return;
  }
  await db.runAsync(
    'INSERT OR IGNORE INTO device_child_audiobook_blocks (child_id, audiobook_id) VALUES (?, ?)',
    childId,
    audiobookId,
  );
}

export async function getCachedAudiobook(db: SQLiteDatabase, code: string) {
  return db.getFirstAsync<AudiobookCatalogDTO>(
    `SELECT remote_id AS id, title, description, cover_image_path AS coverImagePath,
            duration_seconds AS durationSeconds, file_size_bytes AS fileSizeBytes
       FROM audiobook_catalog WHERE code = ? OR remote_id = ? LIMIT 1`,
    code,
    code,
  );
}

export async function getAudiobookIdMap(db: SQLiteDatabase) {
  const rows = await db.getAllAsync<{ code: string; remote_id: string }>('SELECT code, remote_id FROM audiobook_catalog ORDER BY (code = remote_id) DESC');
  const byCode = new Map(rows.map((row) => [row.code, row.remote_id]));
  const byId = new Map<string, string>();
  for (const row of rows) {
    if (!byId.has(row.remote_id)) byId.set(row.remote_id, row.code);
  }
  return { byCode, byId };
}

export function getAudiobookDownload(db: SQLiteDatabase, parentId: string, code: string) {
  return db.getFirstAsync<AudiobookDownload>(
    `SELECT local_file_uri, file_size_bytes, downloaded_at, download_status
       FROM audiobook_downloads WHERE parent_id = ? AND book_code = ?`,
    parentId,
    code,
  );
}

export async function setAudiobookDownloadStatus(
  db: SQLiteDatabase,
  parentId: string,
  code: string,
  status: AudiobookDownload['download_status'],
) {
  await db.runAsync(
    `INSERT INTO audiobook_downloads (parent_id, book_code, download_status)
     VALUES (?, ?, ?)
     ON CONFLICT(parent_id, book_code) DO UPDATE SET download_status = excluded.download_status`,
    parentId,
    code,
    status,
  );
}

export async function saveAudiobookDownload(
  db: SQLiteDatabase,
  parentId: string,
  code: string,
  localFileUri: string,
  fileSizeBytes: number,
) {
  await db.runAsync(
    `INSERT INTO audiobook_downloads (
       parent_id, book_code, local_file_uri, file_size_bytes, downloaded_at, download_status
     ) VALUES (?, ?, ?, ?, ?, 'completed')
     ON CONFLICT(parent_id, book_code) DO UPDATE SET
       local_file_uri = excluded.local_file_uri,
       file_size_bytes = excluded.file_size_bytes,
       downloaded_at = excluded.downloaded_at,
       download_status = excluded.download_status`,
    parentId,
    code,
    localFileUri,
    fileSizeBytes,
    new Date().toISOString(),
  );
}

export async function deleteAudiobookDownload(db: SQLiteDatabase, parentId: string, code: string) {
  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      'DELETE FROM audiobook_downloads WHERE parent_id = ? AND book_code = ?',
      parentId,
      code,
    );
  });
}

export async function savePlaybackPosition(
  db: SQLiteDatabase,
  childId: string,
  bookCode: string,
  positionSeconds: number,
) {
  const updatedAt = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO audiobook_playback_positions (child_id, book_code, position_seconds, updated_at, sync_status)
     VALUES (?, ?, ?, ?, 'pending')
     ON CONFLICT(child_id, book_code) DO UPDATE SET
       position_seconds = excluded.position_seconds,
       updated_at = excluded.updated_at,
       sync_status = 'pending'`,
    childId,
    bookCode,
    Math.max(0, Math.floor(positionSeconds)),
    updatedAt,
  );
}

export function getPlaybackPosition(db: SQLiteDatabase, childId: string, bookCode: string) {
  return db.getFirstAsync<PlaybackRow>(
    `SELECT child_id, book_code, position_seconds, updated_at, sync_status
       FROM audiobook_playback_positions WHERE child_id = ? AND book_code = ?`,
    childId,
    bookCode,
  );
}

export async function getPlaybackPositions(db: SQLiteDatabase, childIds: string[], pendingOnly = false) {
  if (childIds.length === 0) return [];
  return db.getAllAsync<PlaybackRow>(
    `SELECT child_id, book_code, position_seconds, updated_at, sync_status
       FROM audiobook_playback_positions
      WHERE child_id IN (${placeholders(childIds.length)}) ${pendingOnly ? "AND sync_status = 'pending'" : ''}
      ORDER BY child_id, book_code`,
    childIds,
  );
}

export async function markPlaybackPositionsSynced(db: SQLiteDatabase, positions: LocalPlaybackPosition[]) {
  for (const position of positions) {
    await db.runAsync(
      `UPDATE audiobook_playback_positions SET sync_status = 'synced'
        WHERE child_id = ? AND book_code = ? AND updated_at = ? AND position_seconds = ?`,
      position.childId,
      position.bookCode,
      position.updatedAt,
      position.positionSeconds,
    );
  }
}

export async function mergePlaybackPositions(db: SQLiteDatabase, positions: LocalPlaybackPosition[]) {
  for (const remote of positions) {
    const local = await getPlaybackPosition(db, remote.childId, remote.bookCode);
    if (local && Date.parse(local.updated_at) >= Date.parse(remote.updatedAt)) continue;
    await db.runAsync(
      `INSERT INTO audiobook_playback_positions (child_id, book_code, position_seconds, updated_at, sync_status)
       VALUES (?, ?, ?, ?, 'synced')
       ON CONFLICT(child_id, book_code) DO UPDATE SET
         position_seconds = excluded.position_seconds,
         updated_at = excluded.updated_at,
         sync_status = 'synced'`,
      remote.childId,
      remote.bookCode,
      remote.positionSeconds,
      remote.updatedAt,
    );
  }
}

export async function clearPlaybackPositions(db: SQLiteDatabase, childIds: string[]) {
  if (childIds.length === 0) return;
  await db.runAsync(
    `DELETE FROM audiobook_playback_positions WHERE child_id IN (${placeholders(childIds.length)})`,
    childIds,
  );
}

export async function clearAudiobookDownloads(db: SQLiteDatabase, parentId: string) {
  const rows = await db.getAllAsync<{ local_file_uri: string | null }>(
    'SELECT local_file_uri FROM audiobook_downloads WHERE parent_id = ?',
    parentId,
  );
  await db.runAsync('DELETE FROM audiobook_downloads WHERE parent_id = ?', parentId);
  return rows.flatMap((row) => (row.local_file_uri ? [row.local_file_uri] : []));
}
