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
import type { PointTransaction, Reward, State } from './AppState';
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

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const audiobookCoverUrlCache = new Map<string, AudiobookMediaUrlDTO>();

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isReward(value: unknown): value is Reward {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    (value.description === null || typeof value.description === 'string') &&
    (value.rewardType === 'character' || value.rewardType === 'cosmetic' || value.rewardType === 'sticker') &&
    (value.modelAssetKey === null || typeof value.modelAssetKey === 'string') &&
    (value.stickerAssetKey === null || typeof value.stickerAssetKey === 'string') &&
    typeof value.pointsCost === 'number' &&
    Number.isFinite(value.pointsCost) &&
    value.pointsCost >= 0
  );
}

async function loadRewards(): Promise<Reward[]> {
  const rows = await requestApi<unknown>('/rewards');
  if (!Array.isArray(rows)) throw new AccountError('De backend gaf geen geldige beloningenlijst terug.');
  const parsed: Reward[] = [];
  for (const row of rows) {
    if (!isReward(row)) throw new AccountError('De backend gaf ongeldige beloningsgegevens terug.');
    parsed.push(row);
  }
  return parsed;
}

async function loadChildRewardState(childId: string): Promise<RewardState> {
  const result = await requestApi<unknown>(`/children/${encodeURIComponent(childId)}/rewards`);
  if (
    !isRecord(result) ||
    typeof result.pointsBalance !== 'number' ||
    !Number.isFinite(result.pointsBalance) ||
    result.pointsBalance < 0 ||
    !Array.isArray(result.pointTransactions) ||
    !Array.isArray(result.unlockedRewardIds)
  ) {
    throw new AccountError('De backend gaf ongeldige puntengegevens terug.');
  }
  const pointTransactions: PointTransaction[] = [];
  for (const transaction of result.pointTransactions) {
    if (
      !isRecord(transaction) ||
      typeof transaction.id !== 'string' ||
      typeof transaction.amount !== 'number' ||
      !Number.isFinite(transaction.amount) ||
      (transaction.reason !== 'daily_goal' && transaction.reason !== 'reward_purchase')
    ) {
      throw new AccountError('De backend gaf ongeldige puntentransacties terug.');
    }
    pointTransactions.push({
      id: transaction.id,
      amount: transaction.amount,
      reason: transaction.reason,
    });
  }
  const unlockedRewardIds: string[] = [];
  for (const id of result.unlockedRewardIds) {
    if (typeof id !== 'string') throw new AccountError('De backend gaf ongeldige ontgrendelde beloningen terug.');
    unlockedRewardIds.push(id);
  }
  return { pointsBalance: result.pointsBalance, pointTransactions, unlockedRewardIds };
}

async function withRewardData(state: State): Promise<State> {
  const [rewards, children] = await Promise.all([
    loadRewards(),
    Promise.all(
      state.children.map(async (child) => {
        const rewardState = await loadChildRewardState(child.id);
        return {
          ...child,
          rewardChildId: child.id,
          points: rewardState.pointsBalance,
          pointTransactions: rewardState.pointTransactions,
          unlockedRewards: rewardState.unlockedRewardIds,
        };
      }),
    ),
  ]);
  return { ...state, children, rewards };
}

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
    return {
      id: child.id,
      rewardChildId: child.id,
      name: child.name,
      avatar: child.avatar,
      settings: child.settings,
      totalSteps: child.totalSteps ?? 0,
      points: 0,
      pointTransactions: [],
      unlockedRewards: [],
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
  return { parentName: state.parentName, children, rewards: [] };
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
  return withRewardData(stateFromApi(state, ids.byId));
}

export async function purchaseReward(childId: string, rewardId: string): Promise<RewardPurchase> {
  const result = await requestApi<unknown>(
    `/children/${encodeURIComponent(childId)}/rewards/${encodeURIComponent(rewardId)}/purchase`,
    { method: 'POST', body: JSON.stringify({}) },
  );
  if (
    !isRecord(result) ||
    typeof result.purchased !== 'boolean' ||
    typeof result.alreadyUnlocked !== 'boolean' ||
    typeof result.pointsBalance !== 'number' ||
    !Number.isFinite(result.pointsBalance) ||
    result.pointsBalance < 0
  ) {
    throw new AccountError('De backend gaf geen geldige reactie op de aankoop.');
  }
  return {
    purchased: result.purchased,
    alreadyUnlocked: result.alreadyUnlocked,
    pointsBalance: result.pointsBalance,
  };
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
  return decodeRemoteState(db, response.state);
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
