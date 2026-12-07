import { stories } from '@/data/stories';
import { newUuid } from '@/data/uuid';
import { avatars } from '@/data/images';
import type { AvatarKey } from '@/data/images';
import type { AdditiveEventRij } from '@/db/stappen';
import { AccountError, OFFLINE } from './accounts';
import { BackendApiError, backendRequest } from './backend';
import type { Child, PointTransaction, Reward, State, StoryProgress } from './AppState';

type Audiobook = { id: string; code: string | null; title: string };
type SyncChild = {
  id: string;
  name: string;
  avatar: string;
  settings: Child['settings'];
  totalSteps: number;
  days: Record<string, number>;
  listened: Record<string, number>;
  seenUnlocks: string[];
  activeStoryId: string;
  progress: Record<string, StoryProgress>;
  stickers: string[];
};
type SyncState = { parentName: string | null; children: SyncChild[] };
type RewardState = {
  pointsBalance: number;
  pointTransactions: PointTransaction[];
  unlockedRewardIds: string[];
};
type RewardPurchase = {
  purchased: boolean;
  alreadyUnlocked: boolean;
  pointsBalance: number;
};
type BackendReward = Omit<Reward, 'pointsCost'> & { pointsCost: number };
type ApiEvent = {
  eventId: string;
  childId: string;
  date: string;
  delta: number;
  metric: 'steps' | 'listeningSeconds';
};

type BookCodes = { idByCode: Map<string, string>; codeById: Map<string, string> };
let bookCodesCache: BookCodes | null = null;

function apiError(error: unknown, fallback: string): never {
  if (error instanceof BackendApiError) {
    if (error.status === 401) throw new AccountError('Je sessie is verlopen. Log opnieuw in.');
    if (/fetch|network|timeout|netwerk/i.test(error.message)) throw new AccountError(OFFLINE);
    throw new AccountError(error.message || fallback);
  }
  if (error instanceof Error && /fetch|network|timeout/i.test(error.message)) throw new AccountError(OFFLINE);
  throw new AccountError(fallback);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const isAvatar = (value: string): value is AvatarKey => value in avatars;

async function bookCodes(): Promise<BookCodes> {
  if (bookCodesCache) return bookCodesCache;
  let rows: Audiobook[];
  try {
    rows = await backendRequest<Audiobook[]>('/api/audiobooks');
  } catch (error) {
    return apiError(error, 'De verhalen konden niet worden geladen.');
import type { AvatarKey } from '@/data/images';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getAudiobookIdMap, type LocalPlaybackPosition } from '@/db/audiobookStore';
import { applyServerAdditiveTotals } from '@/db/additiveEvents';
import type {
  AppStateDTO,
  AdditiveEventDTO,
  AudiobookCatalogDTO,
  AudiobookMediaUrlDTO,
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
  if (!Array.isArray(rows)) throw new AccountError('De backend gaf geen geldige verhalenlijst terug.');
  const idByCode = new Map<string, string>();
  const codeById = new Map<string, string>();
  for (const row of rows) {
    if (typeof row.id !== 'string' || typeof row.code !== 'string' || !row.code) continue;
    idByCode.set(row.code, row.id);
    codeById.set(row.id, row.code);
  }
  const missing = stories.filter((story) => !idByCode.has(story.id)).map((story) => story.id);
  if (missing.length) {
    throw new AccountError(`De verhalen zijn niet gekoppeld aan de database: ${missing.join(', ')}.`);
  }
  bookCodesCache = { idByCode, codeById };
  return bookCodesCache;
}

async function rewards(): Promise<Reward[]> {
  let rows: BackendReward[];
  try {
    rows = await backendRequest<BackendReward[]>('/api/rewards');
  } catch (error) {
    return apiError(error, 'De beloningen konden niet worden geladen.');
  }
  if (
    !Array.isArray(rows) ||
    rows.some(
      (row) =>
        !isRecord(row) ||
        typeof row.id !== 'string' ||
        typeof row.name !== 'string' ||
        typeof row.pointsCost !== 'number',
    )
  ) {
    throw new AccountError('De backend gaf geen geldige beloningenlijst terug.');
  }
  return rows;
}

function fromBackendState(state: SyncState, books: BookCodes, parentName?: string | null): State {
  if (!isRecord(state) || !Array.isArray(state.children)) {
    throw new AccountError('De backend gaf geen geldige accountgegevens terug.');
  }
  const children: Child[] = state.children.map((row) => {
    const progress: Record<string, StoryProgress> = {};
    for (const [id, value] of Object.entries(row.progress ?? {})) {
      const code = books.codeById.get(id);
      if (!code) throw new AccountError(`Audioboek ${id} is niet gekoppeld aan een verhaalcode.`);
      progress[code] = value;
const isAvatarKey = (avatar: string): avatar is AvatarKey => avatar === 'pip' || avatar === 'konijn';

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const audiobookCoverUrlCache = new Map<string, AudiobookMediaUrlDTO>();

async function audiobookIds(db: SQLiteDatabase) {
  return getAudiobookIdMap(db);
}

/**
 * Het actieve audioboek zoals de backend het wil: de UUID, of '' als er geen is. `null` keurt de
 * backend af ('Invalid application state.'), en dan wordt er niets gesynchroniseerd.
 */
function activeAudiobookForApi(value: string, audiobookIds: Map<string, string>): string {
  if (!value) return '';
  return audiobookIds.get(value) ?? (isUuid(value) ? value : '');
}

function stateToApi(state: State, audiobookIds: Map<string, string>): AppStateDTO {
  return {
    parentName: state.parentName,
    children: state.children.map((child) => ({
      id: child.id,
      name: child.name,
      avatar: child.avatar,
      settings: child.settings,
      activeStoryId: activeAudiobookForApi(child.activeStoryId, audiobookIds),
      progress: Object.fromEntries(
        Object.entries(child.progress)
          .filter(([bookCode]) => !bookCode.startsWith('local-'))
          .map(([bookCode, progress]) => [audiobookIds.get(bookCode) ?? bookCode, progress]),
      ),
      stickers: child.stickers
        .filter((bookCode) => !bookCode.startsWith('local-'))
        .map((bookCode) => audiobookIds.get(bookCode) ?? bookCode),
    })),
  };
}

function stateFromApi(state: NonNullable<SyncResponseDTO['state']>, audiobookCodes: Map<string, string>): State {
  const fromId = (id: string) => audiobookCodes.get(id) ?? id;
  const children = state.children.map((child) => {
    if (!isAvatarKey(child.avatar)) {
      throw new AccountError(`De server gaf een onbekend figuurtje terug voor ${child.name}.`);
    }
    const activeStory = row.activeStoryId
      ? books.codeById.get(row.activeStoryId)
      : stories[0]?.id;
    if (!activeStory) throw new AccountError(`Audioboek ${row.activeStoryId} is niet gekoppeld aan een verhaalcode.`);
    const seenUnlocks = row.seenUnlocks.map((id) => {
      const code = books.codeById.get(id);
      if (!code) throw new AccountError(`Audioboek ${id} is niet gekoppeld aan een verhaalcode.`);
      return code;
    });
    return {
      ...row,
      avatar: isAvatar(row.avatar) ? row.avatar : 'pip',
      rewardChildId: row.id,
      points: 0,
      pointTransactions: [],
      unlockedRewards: [],
      activeStoryId: activeStory,
      seenUnlocks,
      progress,
    };
  });
  return { parentName: state.parentName ?? parentName ?? null, children, rewards: [] };
}

function toSyncState(state: State, books: BookCodes, reduced: boolean) {
  return {
    parentName: state.parentName,
    children: state.children.map((child) => {
      const activeStoryId = books.idByCode.get(child.activeStoryId);
      if (!activeStoryId) throw new AccountError(`Het verhaal '${child.activeStoryId}' ontbreekt in de database.`);
      const seenUnlocks = child.seenUnlocks.map((code) => {
        const id = books.idByCode.get(code);
        if (!id) throw new AccountError(`Het verhaal '${code}' ontbreekt in de database.`);
        return id;
      });
      const progress = Object.fromEntries(
        Object.entries(child.progress).map(([code, value]) => {
          const id = books.idByCode.get(code);
          if (!id) throw new AccountError(`Het verhaal '${code}' ontbreekt in de database.`);
          return [id, value];
        }),
      );
      return {
        id: child.id,
        name: child.name,
        avatar: child.avatar,
        settings: child.settings,
        activeStoryId,
        ...(reduced ? {} : { seenUnlocks, progress, stickers: child.stickers }),
      };
    }),
  };
}

export async function loadRemote(_authId: string, fallbackParentName?: string | null): Promise<State> {
  try {
    const [syncResponse, catalog, books] = await Promise.all([
      backendRequest<{ state: SyncState }>('/api/sync', {
        method: 'POST',
        body: { action: 'load' },
      }),
      rewards(),
      bookCodes(),
    ]);
    if (!syncResponse || !isRecord(syncResponse) || !isRecord(syncResponse.state)) {
      throw new AccountError('De backend gaf geen geldige accountgegevens terug.');
    }
    const state = fromBackendState(syncResponse.state as unknown as SyncState, books, fallbackParentName);
    const children = await Promise.all(
      state.children.map(async (child): Promise<Child> => {
        const rewardState = await backendRequest<RewardState>(`/api/children/${encodeURIComponent(child.id)}/rewards`);
        if (
          !isRecord(rewardState) ||
          typeof rewardState.pointsBalance !== 'number' ||
          !Array.isArray(rewardState.pointTransactions) ||
          !Array.isArray(rewardState.unlockedRewardIds)
        ) {
          throw new AccountError('De backend gaf geen geldige puntengegevens terug.');
        }
        return {
          ...child,
          points: rewardState.pointsBalance,
          pointTransactions: rewardState.pointTransactions,
          unlockedRewards: rewardState.unlockedRewardIds,
        };
      }),
    );
    return { ...state, children, rewards: catalog };
  } catch (error) {
    if (error instanceof AccountError) throw error;
    return apiError(error, 'Je gegevens konden niet worden geladen.');
  }
}

export async function pushChanges(prev: State, next: State): Promise<void> {
  if (prev === next) return;
  const books = await bookCodes();
  try {
    const response = await backendRequest<{ state: SyncState }>('/api/sync', {
      method: 'POST',
      body: {
        action: 'sync',
        base: toSyncState(prev, books, true),
        state: toSyncState(next, books, false),
      },
    });
    if (!response || !isRecord(response) || !isRecord(response.state)) {
      throw new AccountError('De backend gaf geen geldig synchronisatieantwoord terug.');
    }
  } catch (error) {
    if (error instanceof AccountError) throw error;
    return apiError(error, 'De wijzigingen konden niet worden opgeslagen.');
  }
}

export async function pushAdditiveEvents(events: AdditiveEventRij[]): Promise<string[]> {
  if (events.length === 0) return [];
  try {
    const response = await backendRequest<{ acceptedEventIds: string[] }>('/api/sync', {
      method: 'POST',
      body: {
        action: 'sync-additive-events',
        events: events.map((event): ApiEvent => ({
          eventId: event.event_id,
          childId: event.kind_id,
          date: event.datum,
          delta: event.delta,
          metric: event.metric,
        })),
      },
    });
    const submitted = new Set(events.map((event) => event.event_id));
    if (
      !response ||
      !Array.isArray(response.acceptedEventIds) ||
      response.acceptedEventIds.some((id) => typeof id !== 'string' || !submitted.has(id)) ||
      response.acceptedEventIds.length !== submitted.size
    ) {
      throw new AccountError('De backend heeft niet alle stap- en luistertijdevents bevestigd.');
    }
    return response.acceptedEventIds;
  } catch (error) {
    if (error instanceof AccountError) throw error;
    return apiError(error, 'De stapjes konden niet worden opgeslagen.');
  }
}

export async function audiobestandUrl(boek: string, _nummer: number): Promise<{ url: string; verloopt_op: string }> {
  const books = await bookCodes();
  const id = books.idByCode.get(boek);
  if (!id) throw new AccountError(`Het verhaal '${boek}' ontbreekt in de database.`);
  try {
    const result = await backendRequest<{ url: string; expiresAt: string }>(
      `/api/audiobooks/${encodeURIComponent(id)}/download-url`,
      { method: 'POST', body: {} },
    );
    if (typeof result.url !== 'string' || typeof result.expiresAt !== 'string') {
      throw new AccountError('De backend gaf geen geldige downloadlink terug.');
    }
    return { url: result.url, verloopt_op: result.expiresAt };
  } catch (error) {
    if (error instanceof AccountError) throw error;
    return apiError(error, 'Het audiobestand kon niet worden opgehaald.');
  }
}

export async function createChild(_name: string, _avatar: AvatarKey): Promise<{ id: string; rewardChildId: string }> {
  const id = newUuid();
  return { id, rewardChildId: id };
}

export async function purchaseReward(
  childId: string,
  rewardId: string,
): Promise<{ purchased: boolean; alreadyUnlocked: boolean; pointsBalance: number }> {
  try {
    const result = await backendRequest<RewardPurchase>(
      `/api/children/${encodeURIComponent(childId)}/rewards/${encodeURIComponent(rewardId)}/purchase`,
      { method: 'POST', body: {} },
    );
    if (
      !result ||
      typeof result.purchased !== 'boolean' ||
      typeof result.alreadyUnlocked !== 'boolean' ||
      typeof result.pointsBalance !== 'number'
    ) {
      throw new AccountError('De backend gaf geen geldige reactie op de aankoop.');
    }
    return result;
  } catch (error) {
    if (error instanceof AccountError) throw error;
    return apiError(error, 'De beloning kon niet worden ontgrendeld.');
  }
      id: child.id,
      name: child.name,
      avatar: child.avatar,
      settings: child.settings,
      totalSteps: child.totalSteps ?? 0,
      days: child.days ?? {},
      listened: child.listened ?? {},
      activeStoryId: child.activeStoryId ? fromId(child.activeStoryId) : '',
      seenUnlocks: [],
      stickers: (child.stickers ?? []).map(fromId),
      progress: Object.fromEntries(
        Object.entries(child.progress ?? {}).map(([bookCode, progress]) => [fromId(bookCode), progress]),
      ),
    };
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
export async function loadRemote(db: SQLiteDatabase): Promise<State> {
  const response = await requestSync({ action: 'load' });
  if (!response.state || !Array.isArray(response.state.children)) {
    throw new AccountError('De server gaf ongeldige accountgegevens terug.');
  }
  return decodeRemoteState(db, response.state);
}

export async function decodeRemoteState(db: SQLiteDatabase, state: AppStateDTO): Promise<State> {
  await applyRemoteTotals(db, state);
  const ids = await audiobookIds(db);
  return stateFromApi(state, ids.byId);
}

async function applyRemoteTotals(db: SQLiteDatabase, state: AppStateDTO) {
  for (const child of state.children) {
    await applyServerAdditiveTotals(db, child.id, child.days, child.listened);
  }
}

/** Sends the complete local state to the authenticated backend for an atomic per-parent update. */
export async function pushChanges(db: SQLiteDatabase, prev: State, next: State): Promise<State> {
  const ids = await audiobookIds(db);
  const response = await requestSync({
    action: 'sync',
    base: stateToApi(prev, ids.byCode),
    state: stateToApi(next, ids.byCode),
  });
  if (!response.state || !Array.isArray(response.state.children)) {
    throw new AccountError('De server gaf geen geldige accountgegevens terug na synchronisatie.');
  }
  await applyRemoteTotals(db, response.state);
  return stateFromApi(response.state, ids.byId);
}

export async function syncAdditiveEvents(
  events: AdditiveEventDTO[],
): Promise<{ acceptedEventIds: string[]; state: NonNullable<SyncResponseDTO['state']> }> {
  const response = await requestSync({ action: 'sync-additive-events', events });
  const acceptedEventIds = response.acceptedEventIds;
  if (
    !Array.isArray(acceptedEventIds) ||
    !acceptedEventIds.every((id) => typeof id === 'string') ||
    !response.state ||
    !Array.isArray(response.state.children)
  ) {
    throw new AccountError('De server gaf geen geldige bevestiging van de stapjes en luistertijd terug.');
  }
  const sentIds = new Set(events.map((event) => event.eventId));
  if (new Set(acceptedEventIds).size !== acceptedEventIds.length || acceptedEventIds.some((id) => !sentIds.has(id))) {
    throw new AccountError('De server bevestigde een onbekend synchronisatie-event.');
  }
  return { acceptedEventIds, state: response.state };
}

export async function syncPlayback(
  db: SQLiteDatabase,
  childIds: string[],
  positions: LocalPlaybackPosition[],
): Promise<LocalPlaybackPosition[]> {
  const ids = await audiobookIds(db);
  const apiPositions: PlaybackPositionDTO[] = positions.flatMap((position) => {
    const audiobookId = ids.byCode.get(position.bookCode) ?? (isUuid(position.bookCode) ? position.bookCode : null);
    return audiobookId
      ? [{ childId: position.childId, audiobookId, positionSeconds: position.positionSeconds, updatedAt: position.updatedAt }]
      : [];
  });
  if (apiPositions.length === 0) return [];
  const response = await requestSync({ action: 'sync-playback', childIds, positions: apiPositions });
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
      typeof position.audiobookId !== 'string' ||
      !isUuid(position.audiobookId) ||
      typeof position.updatedAt !== 'string' ||
      !Number.isFinite(position.positionSeconds) ||
      position.positionSeconds < 0 ||
      !Number.isFinite(Date.parse(position.updatedAt))
    ) {
      throw new AccountError('De server gaf een ongeldige luisterpositie terug.');
    }
  }
  return (response.positions ?? []).map((position) => ({
    childId: position.childId,
    bookCode: ids.byId.get(position.audiobookId) ?? position.audiobookId,
    positionSeconds: position.positionSeconds,
    updatedAt: position.updatedAt,
  }));
}

function validAudiobook(value: unknown): value is AudiobookCatalogDTO {
  if (typeof value !== 'object' || value === null) return false;
  const book = value as Record<string, unknown>;
  return (
    typeof book.id === 'string' &&
    isUuid(book.id) &&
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

export async function getAudiobook(id: string): Promise<AudiobookCatalogDTO> {
  const book = await requestApi<AudiobookCatalogDTO>(`/audiobooks/${encodeURIComponent(id)}`);
  if (!validAudiobook(book) || book.id !== id) throw new AccountError('De backend gaf ongeldige metadata voor dit audioboek terug.');
  return book;
}

export async function uploadAudiobook(form: FormData): Promise<AudiobookCatalogDTO> {
  const book = await requestApi<AudiobookCatalogDTO>('/audiobooks/upload', { method: 'POST', body: form });
  if (!validAudiobook(book)) throw new AccountError('De backend gaf ongeldige metadata terug na de upload.');
  return book;
}

export async function getAudiobookDownloadUrl(id: string): Promise<AudiobookMediaUrlDTO> {
  const signed = await requestApi<AudiobookMediaUrlDTO>(`/audiobooks/${encodeURIComponent(id)}/download-url`, { method: 'POST' });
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

export async function getAudiobookCoverUrl(id: string, coverImagePath: string): Promise<AudiobookMediaUrlDTO> {
  const cacheKey = `${id}:${coverImagePath}`;
  const cached = audiobookCoverUrlCache.get(cacheKey);
  if (cached && Date.parse(cached.expiresAt) > Date.now() + 60_000) return cached;

  const signed = await requestApi<AudiobookMediaUrlDTO>(`/audiobooks/${encodeURIComponent(id)}/cover-url`, { method: 'POST' });
  if (
    typeof signed !== 'object' ||
    signed === null ||
    typeof signed.url !== 'string' ||
    !/^https:\/\//i.test(signed.url) ||
    typeof signed.expiresAt !== 'string' ||
    !Number.isFinite(Date.parse(signed.expiresAt))
  ) {
    throw new AccountError('De backend gaf een ongeldige omslaglink terug.');
  }
  audiobookCoverUrlCache.set(cacheKey, signed);
  return signed;
}
