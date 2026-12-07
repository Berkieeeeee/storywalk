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
}
