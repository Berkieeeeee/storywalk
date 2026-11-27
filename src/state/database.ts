import type { AvatarKey } from '@/data/images';
import type {
  AudiobookCatalogDTO,
  AudiobookDownloadUrlDTO,
  PlaybackPositionDTO,
  SyncRequestDTO,
  SyncResponseDTO,
} from './dto';
import { AccountError, OFFLINE } from './accounts';
import type { State } from './AppState';
import { ApiError, requestApi as apiRequest } from './api';

async function requestApi<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await apiRequest<T>(path, init);
  } catch (error) {
    if (error instanceof ApiError) throw new AccountError(error.offline ? OFFLINE : error.message);
    throw error;
  }
}

const isAvatarKey = (avatar: string): avatar is AvatarKey => avatar === 'pip' || avatar === 'konijn';

function stateFromApi(state: NonNullable<SyncResponseDTO['state']>): State {
  const children = state.children.map((child) => {
    if (!isAvatarKey(child.avatar)) {
      throw new AccountError(`De server gaf een onbekend figuurtje terug voor ${child.name}.`);
    }
    return { ...child, avatar: child.avatar };
  });
  return { parentName: state.parentName, children };
}

async function requestSync(body: SyncRequestDTO): Promise<SyncResponseDTO> {
  const response = await requestApi<SyncResponseDTO>('/sync', { method: 'POST', body: JSON.stringify(body) });
  if (!response || response.online !== true) throw new AccountError('De synchronisatie gaf geen geldig antwoord.');
  return response;
}

/** Reachability check against the authenticated backend, not just the device's network interface. */
export async function checkBackendOnline(): Promise<boolean> {
  try {
    return (await requestSync({ action: 'ping' })).online;
  } catch (error) {
    if (error instanceof AccountError && error.message === OFFLINE) return false;
    throw error;
  }
}

/** Loads the latest complete state from the backend using the signed-in Supabase session. */
export async function loadRemote(): Promise<State> {
  const response = await requestSync({ action: 'load' });
  if (!response.state || !Array.isArray(response.state.children)) {
    throw new AccountError('De server gaf ongeldige accountgegevens terug.');
  }
  return stateFromApi(response.state);
}

/** Sends the complete local state to the authenticated backend for an atomic per-parent update. */
export async function pushChanges(prev: State, next: State): Promise<State> {
  const response = await requestSync({ action: 'sync', base: prev, state: next });
  if (!response.state || !Array.isArray(response.state.children)) {
    throw new AccountError('De server gaf geen geldige accountgegevens terug na synchronisatie.');
  }
  return stateFromApi(response.state);
}

export async function syncPlayback(childIds: string[], positions: PlaybackPositionDTO[]): Promise<PlaybackPositionDTO[]> {
  const response = await requestSync({ action: 'sync-playback', childIds, positions });
  if (response.positions !== undefined && !Array.isArray(response.positions)) {
    throw new AccountError('De server gaf ongeldige luisterposities terug.');
  }
  const allowedChildIds = new Set(childIds);
  for (const position of response.positions ?? []) {
    if (
      typeof position !== 'object' ||
      position === null ||
      typeof position.childId !== 'string' ||
      !allowedChildIds.has(position.childId) ||
      typeof position.bookCode !== 'string' ||
      !Number.isFinite(position.positionSeconds) ||
      position.positionSeconds < 0 ||
      !Number.isFinite(Date.parse(position.updatedAt))
    ) {
      throw new AccountError('De server gaf een ongeldige luisterpositie terug.');
    }
  }
  return response.positions ?? [];
}

function validAudiobook(value: unknown): value is AudiobookCatalogDTO {
  if (typeof value !== 'object' || value === null) return false;
  const book = value as Record<string, unknown>;
  return (
    typeof book.id === 'string' &&
    typeof book.code === 'string' &&
    typeof book.title === 'string' &&
    (book.description === null || typeof book.description === 'string') &&
    (book.coverImagePath === null || typeof book.coverImagePath === 'string') &&
    typeof book.durationSeconds === 'number' &&
    Number.isFinite(book.durationSeconds) &&
    book.durationSeconds >= 0 &&
    typeof book.fileSizeBytes === 'number' &&
    Number.isFinite(book.fileSizeBytes) &&
    book.fileSizeBytes >= 0
  );
}

export async function getAudiobookCatalog(): Promise<AudiobookCatalogDTO[]> {
  const books = await requestApi<AudiobookCatalogDTO[]>('/audiobooks');
  if (!Array.isArray(books) || !books.every(validAudiobook)) {
    throw new AccountError('De backend gaf een ongeldige audioboekcatalogus terug.');
  }
  return books;
}

export async function getAudiobook(code: string): Promise<AudiobookCatalogDTO> {
  const book = await requestApi<AudiobookCatalogDTO>(`/audiobooks/${encodeURIComponent(code)}`);
  if (!validAudiobook(book)) throw new AccountError('De backend gaf ongeldige metadata voor dit audioboek terug.');
  return book;
}

export async function uploadAudiobook(form: FormData): Promise<AudiobookCatalogDTO> {
  const book = await requestApi<AudiobookCatalogDTO>('/audiobooks/upload', { method: 'POST', body: form });
  if (!validAudiobook(book)) throw new AccountError('De backend gaf ongeldige metadata terug na de upload.');
  return book;
}

export async function getAudiobookDownloadUrl(code: string): Promise<AudiobookDownloadUrlDTO> {
  const signed = await requestApi<AudiobookDownloadUrlDTO>(`/audiobooks/${encodeURIComponent(code)}/download-url`, { method: 'POST' });
  if (
    typeof signed !== 'object' ||
    signed === null ||
    typeof signed.url !== 'string' ||
    !/^https:\/\//i.test(signed.url) ||
    typeof signed.expiresAt !== 'string' ||
    !Number.isFinite(Date.parse(signed.expiresAt))
  ) {
    throw new AccountError('De backend gaf een ongeldige downloadlink terug.');
  }
  return signed;
}
