import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';
import type { Child, State } from './AppState';
import { persistOfflineState } from '@/db/offline';
import { withSerializedTransaction } from '@/db/transactions';
import type { State } from './AppState';

const pinKey = (accountId: string) => `storywalk.pin.${accountId}`;
const pinLockKey = (accountId: string) => `storywalk:pinlock:${accountId}`;
const cacheKey = (accountId: string) => `storywalk:cache:${accountId}`;
type CacheRow = { state_json: string; remote_json: string; remote_initialized: number };

/**
 * Kopie van de gegevens op het toestel, zodat de app ook zonder internet werkt.
 * `state` is wat de app laat zien, `remote` wat de database al heeft. Het verschil
 * wordt verstuurd zodra er weer verbinding is.
 */
export type Cache = { state: State; remote: State; remoteInitialized: boolean };

function upgradeState(state: State): State {
  const legacy = state as State & { rewards?: State['rewards'] };
  return {
    ...legacy,
    rewards: legacy.rewards ?? [],
    children: (legacy.children ?? []).map((child) => {
      const old = child as Child & { coins?: number; ownedTreasures?: string[] };
      return {
        ...old,
        rewardChildId: old.rewardChildId ?? old.id,
        points: old.points ?? 0,
        pointTransactions: old.pointTransactions ?? [],
        unlockedRewards: old.unlockedRewards ?? old.ownedTreasures ?? [],
      };
    }),
  };
}

export async function loadCache(accountId: string): Promise<Cache | null> {
  const raw = await AsyncStorage.getItem(cacheKey(accountId));
  if (!raw) return null;
  const cache = JSON.parse(raw) as Cache;
  return { state: upgradeState(cache.state), remote: upgradeState(cache.remote) };
export async function loadCache(db: SQLiteDatabase, accountId: string): Promise<Cache | null> {
  const row = await db.getFirstAsync<CacheRow>(
    'SELECT state_json, remote_json, remote_initialized FROM sync_cache WHERE parent_id = ?',
    accountId,
  );
  if (row) {
    return {
      state: JSON.parse(row.state_json) as State,
      remote: JSON.parse(row.remote_json) as State,
      remoteInitialized: row.remote_initialized === 1,
    };
  }

  // Upgrade the previous AsyncStorage cache once; future sync snapshots live in SQLite.
  const raw = await AsyncStorage.getItem(cacheKey(accountId));
  if (!raw) return null;
  const previousCache = JSON.parse(raw) as Pick<Cache, 'state' | 'remote'> & Partial<Pick<Cache, 'remoteInitialized'>>;
  const cache: Cache = { ...previousCache, remoteInitialized: previousCache.remoteInitialized ?? true };
  await saveCache(db, accountId, cache);
  await AsyncStorage.removeItem(cacheKey(accountId));
  return cache;
}

export async function saveCache(db: SQLiteDatabase, accountId: string, cache: Cache, offlineState: State = cache.state) {
  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO sync_cache (parent_id, state_json, remote_json, remote_initialized, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(parent_id) DO UPDATE SET
         state_json = excluded.state_json,
         remote_json = excluded.remote_json,
         remote_initialized = excluded.remote_initialized,
         updated_at = excluded.updated_at`,
      accountId,
      JSON.stringify(cache.state),
      JSON.stringify(cache.remote),
      cache.remoteInitialized ? 1 : 0,
    );
    await persistOfflineState(db, accountId, offlineState);
  });
}

export async function clearCache(db: SQLiteDatabase, accountId: string) {
  await db.runAsync('DELETE FROM sync_cache WHERE parent_id = ?', accountId);
  await db.runAsync('DELETE FROM local_parents WHERE id = ?', accountId);
  await AsyncStorage.removeItem(cacheKey(accountId));
}

// De pincode hoort bij deze ouder op dit toestel en staat in de beveiligde opslag van de telefoon
// (Keychain / Keystore). Logt er een andere ouder in, dan kiest die een eigen pincode.
// SecureStore werkt niet in de browser; daar valt de app terug op gewone opslag,
// alleen bedoeld om te kunnen testen.
export async function getPin(accountId: string) {
  if (Platform.OS === 'web') return AsyncStorage.getItem(pinKey(accountId));
  return SecureStore.getItemAsync(pinKey(accountId));
}

export async function setPin(accountId: string, pin: string) {
  if (Platform.OS === 'web') return AsyncStorage.setItem(pinKey(accountId), pin);
  return SecureStore.setItemAsync(pinKey(accountId), pin);
}

export async function deletePin(accountId: string) {
  if (Platform.OS === 'web') return AsyncStorage.removeItem(pinKey(accountId));
  return SecureStore.deleteItemAsync(pinKey(accountId));
}

/** Hoe vaak de pincode achter elkaar fout is ingevuld, en tot wanneer er niet opnieuw geprobeerd mag worden. */
export type PinLock = { fails: number; until: number };

export const NO_PIN_LOCK: PinLock = { fails: 0, until: 0 };

// Staat op het toestel, zodat de app afsluiten of het scherm verlaten de wachttijd niet opheft.
export async function loadPinLock(accountId: string): Promise<PinLock> {
  const raw = await AsyncStorage.getItem(pinLockKey(accountId));
  if (!raw) return NO_PIN_LOCK;
  const lock = JSON.parse(raw) as Partial<PinLock>;
  return { fails: Number(lock.fails) || 0, until: Number(lock.until) || 0 };
}

export async function savePinLock(accountId: string, lock: PinLock) {
  if (lock.fails === 0) await AsyncStorage.removeItem(pinLockKey(accountId));
  else await AsyncStorage.setItem(pinLockKey(accountId), JSON.stringify(lock));
}

// De login (de tokens van Supabase) staat op de telefoon in de beveiligde opslag, net als de
// pincode. SecureStore raadt waarden tot 2048 bytes aan; een login is groter en wordt daarom in
// stukken bewaard: `<sleutel>.n` is het aantal stukken, `<sleutel>.0`, `<sleutel>.1`, ... de stukken.
const CHUNK = 1800;

async function readChunks(key: string): Promise<string | null> {
  const count = Number(await SecureStore.getItemAsync(`${key}.n`));
  if (!count) return null;
  const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
  return parts.some((p) => p === null) ? null : parts.join('');
}

async function deleteChunks(key: string, from = 0) {
  const count = Number(await SecureStore.getItemAsync(`${key}.n`)) || 0;
  await Promise.all(Array.from({ length: Math.max(0, count - from) }, (_, i) => SecureStore.deleteItemAsync(`${key}.${from + i}`)));
}

async function writeChunks(key: string, value: string) {
  const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, 'g')) ?? [''];
  await deleteChunks(key, parts.length);
  await Promise.all(parts.map((p, i) => SecureStore.setItemAsync(`${key}.${i}`, p)));
  await SecureStore.setItemAsync(`${key}.n`, String(parts.length));
}

async function clearChunks(key: string) {
  await deleteChunks(key);
  await SecureStore.deleteItemAsync(`${key}.n`);
}

async function reportAuthStorageFailure<T>(operation: string, task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (error) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown storage error';
    console.error(`[auth storage] Could not ${operation}: ${detail}`);
    throw error;
  }
}

// iOS bewaart de beveiligde opslag (de Keychain) ook als de app wordt verwijderd. Zonder deze
// controle ben je na opnieuw installeren nog ingelogd, en begint de wachttijd na foute pincodes
// opnieuw bij nul. Bij de eerste start van een installatie wordt een achtergebleven login daarom
// gewist: de app verwijderen is uitloggen. De gewone opslag verdwijnt wel met de app; daarin staat
// of deze installatie al eens is gestart.
const INSTALLED = 'storywalk:installatie';
let firstStart: Promise<boolean> | null = null;
const isFirstStart = () =>
  (firstStart ??= (async () => {
    if (await AsyncStorage.getItem(INSTALLED)) return false;
    await AsyncStorage.setItem(INSTALLED, '1');
    return true;
  })().catch(() => false));

const checked = new Map<string, Promise<void>>();
/** Wist bij de eerste start van een installatie wat er nog van een eerdere installatie onder `key` staat. */
function forgetPreviousInstall(key: string) {
  let done = checked.get(key);
  if (!done) {
    done = (async () => {
      if (!(await isFirstStart())) return;
      // Een login in de gewone opslag, van voordat de login in de beveiligde opslag kwam, hoort wel bij deze installatie.
      if ((await AsyncStorage.getItem(key)) !== null) return;
      await clearChunks(key);
    })().catch(() => {});
    checked.set(key, done);
  }
  return done;
}

/** Opslag voor de login van Supabase. In de browser is er geen beveiligde opslag; daar blijft het de gewone. */
export const authStorage =
  Platform.OS === 'web'
    ? AsyncStorage
    : {
        async getItem(key: string) {
          return reportAuthStorageFailure('load the saved session', async () => {
            await forgetPreviousInstall(key);
            const value = await readChunks(key);
            if (value !== null) return value;
            // Wie al was ingelogd voordat de login in de beveiligde opslag kwam, blijft ingelogd.
            const old = await AsyncStorage.getItem(key);
            if (old !== null) {
              await writeChunks(key, old);
              await AsyncStorage.removeItem(key);
            }
            return old;
          });
        },
        async setItem(key: string, value: string) {
          await reportAuthStorageFailure('save the session securely', async () => {
            await forgetPreviousInstall(key);
            await writeChunks(key, value);
          });
        },
        async removeItem(key: string) {
          await reportAuthStorageFailure('remove the saved session', async () => {
            await clearChunks(key);
            await AsyncStorage.removeItem(key);
          });
        },
      };
