import type { SQLiteDatabase } from 'expo-sqlite';
import type { AudiobookCatalogDTO } from '@/state/dto';
import { withSerializedTransaction } from './transactions';

export type LocalPlaybackPosition = {
  childId: string;
  bookCode: string;
  positionSeconds: number;
  updatedAt: string;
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
      await db.runAsync(`DELETE FROM audiobook_playback_positions WHERE book_code NOT IN (${placeholders(ids.length)})`, ids);
    } else {
      await db.runAsync('DELETE FROM audiobook_downloads');
      await db.runAsync('DELETE FROM audiobook_playback_positions');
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
