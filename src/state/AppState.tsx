import type { Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import type { AvatarKey } from '@/data/images';
import { stories, Story } from '@/data/stories';
import { Account, AccountError, checkPassword, createAccount, currentAccount, OFFLINE, onSignedOut, removeAccount, signIn, signOut } from './accounts';
import { createChild, purchaseReward } from './database';
import {
  clearLocalAudiobookSelection,
  getCachedAudiobookCatalog,
  getLocalAudiobook,
  getLocalAudiobookCatalog,
  saveLocalAudiobookSelection,
} from '@/db/audiobookStore';
import { nieuwLokaalId } from '@/db/stappen';
import type { AudiobookCatalogDTO } from './dto';
import { Account, checkPassword, createAccount, currentAccount, onSignedOut, removeAccount, signIn, signOut } from './accounts';
import { clearDownloadedAudiobooks, refreshAudiobookCatalog as fetchAudiobookCatalog } from './audiobooks';
import { unregisterPushNotifications } from './pushNotifications';
import { clearCache, deletePin, getPin, loadCache, loadPinLock, NO_PIN_LOCK, PinLock, savePinLock, setPin } from './storage';
import { Sync } from './sync';

export type ChildSettings = {
  dailyGoal: number;
  balanceTasks: boolean;
  fastTasks: boolean;
};

/** Legacy gameplay state kept in local snapshots for migration compatibility. */
export type StoryProgress = {
  chapter: number;
  bank: number;
  done: boolean;
};

export type Child = {
  id: string;
  rewardChildId: string | null;
  name: string;
  avatar: AvatarKey;
  settings: ChildSettings;
  totalSteps: number;
  points: number;
  pointTransactions: PointTransaction[];
  unlockedRewards: string[];
  /** Stapjes per dag, sleutel is YYYY-MM-DD. */
  /** Legacy step totals per day, keyed by YYYY-MM-DD. */
  days: Record<string, number>;
  /** Seconden voorgelezen per dag, sleutel is YYYY-MM-DD. */
  listened: Record<string, number>;
  /** Legacy story unlock data. */
  seenUnlocks: string[];
  activeStoryId: string;
  progress: Record<string, StoryProgress>;
  stickers: string[];
};

export type PointTransaction = {
  id: string;
  amount: number;
  reason: string;
};

export type Reward = {
  id: string;
  name: string;
  description: string | null;
  rewardType: string;
  modelAssetKey: string | null;
  stickerAssetKey: string | null;
  pointsCost: number;
};

export type State = {
  parentName: string | null;
  children: Child[];
  rewards: Reward[];
};

const emptyState: State = { parentName: null, children: [], rewards: [] };

export const defaultSettings: ChildSettings = { dailyGoal: 500, balanceTasks: true, fastTasks: false };
const DAILY_GOAL_POINTS = 5;

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Het kindportaal van een kind. De gegenereerde routetypes kennen /kind/[id] niet, omdat de tabs in een groep staan. */
export function kindportaal(childId: string) {
  return `/kind/${childId}` as Href;
}

/** Na elke 5 foute pincodes achter elkaar moet je wachten: 30 seconden, dan steeds twee keer zo lang, tot 15 minuten. */
const PIN_TRIES = 5;
function afterWrongPin(lock: PinLock): PinLock {
  const fails = lock.fails + 1;
  if (fails % PIN_TRIES !== 0) return { fails, until: 0 };
  const wait = Math.min(30_000 * 2 ** (fails / PIN_TRIES - 1), 15 * 60_000);
  return { fails, until: Date.now() + wait };
}

type Ctx = {
  /** Ingelogde ouder, gegevens en pincode zijn geladen. */
  ready: boolean;
  loggedIn: boolean;
  email: string | null;
  accountId: string | null;
  /** Of deze ouder op dit toestel een pincode voor de ouderomgeving heeft. */
  hasPin: boolean;
  /** Het account is zojuist gemaakt; de ouder voegt nu een kind toe en kiest een pincode. Wordt niet bewaard. */
  justRegistered: boolean;
  state: State;
  audiobooks: AudiobookCatalogDTO[];
  audiobooksLoading: boolean;
  audiobooksError: string | null;
  refreshAudiobooks: () => Promise<void>;
  addLocalAudiobook: (book: AudiobookCatalogDTO) => void;
  getChild: (id: string) => Child | undefined;
  /**
   * Of de ouderomgeving met de pincode is geopend. Wordt niet bewaard, en gaat weer op slot zodra je
   * de ouderomgeving verlaat (src/app/_layout.tsx) of de app naar de achtergrond gaat.
   */
  parentUnlocked: boolean;
  setParentUnlocked: (open: boolean) => void;
  /**
   * Voor een systeemvenster dat de app zelf opent, zoals de vraag om de locatie. Op Android geldt zo'n
   * venster als 'naar de achtergrond', en zonder dit zou de ouderomgeving midden in de vraag op slot
   * gaan. Blijft de app tijdens het venster langer dan een minuut weg, dan gaat ze bij terugkomst
   * alsnog op slot.
   */
  allowSystemDialog: <T>(show: () => Promise<T>) => Promise<T>;
  /** Tot wanneer (Date.now()) de pincode niet ingevuld mag worden, na te veel foute pogingen. */
  pinLockedUntil: number;
  /** Maakt het account en logt in. Het kind en de pincode komen daarna (zie src/app/index.tsx). */
  register: (input: { email: string; password: string; parentName: string }) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Of dit het wachtwoord van de ingelogde ouder is; daarvoor is internet nodig. */
  checkPassword: (password: string) => Promise<boolean>;
  /** Verwijdert het account uit de database. Log daarna uit met logout. */
  deleteAccount: () => Promise<void>;
  /** Maakt lokaal een kindprofiel aan; de backend synchroniseert dit zodra er verbinding is. */
  addChild: (name: string, avatar: AvatarKey) => Promise<void>;
  /** Verwijdert het kind uit de database; daarvoor is internet nodig. */
  removeChild: (id: string) => Promise<void>;
  updateProfile: (id: string, patch: { name?: string; avatar?: AvatarKey }) => void;
  updateSettings: (id: string, patch: Partial<ChildSettings>) => void;
  addSteps: (id: string, steps: number) => void;
  buyReward: (id: string, rewardId: string) => Promise<boolean>;
  addListened: (id: string, seconds: number) => void;
  completeAudiobook: (childId: string, bookCode: string) => void;
  setPlaybackPosition: (childId: string, bookCode: string, positionSeconds: number) => void;
  setActiveAudiobook: (id: string, audiobookId: string) => void;
  /** Of dit de pincode is. Telt foute pogingen; tijdens de wachttijd is het antwoord altijd nee. */
  verifyPin: (pin: string) => Promise<boolean>;
  changePin: (pin: string) => Promise<void>;
};

const AppContext = createContext<Ctx | null>(null);

function makeChild(id: string, name: string, avatar: AvatarKey, audiobookId: string | null): Child {
  return {
    id,
    rewardChildId: null,
    name,
    avatar,
    settings: { ...defaultSettings },
    totalSteps: 0,
    points: 0,
    pointTransactions: [],
    unlockedRewards: [],
    days: {},
    listened: {},
    seenUnlocks: [],
    activeStoryId: audiobookId ?? '',
    progress: {},
    stickers: [],
  };
}

function addDailyGoalPoints(child: Child, date: string): Child {
  const transactionId = `daily-goal:${child.id}:${date}`;
  if (
    !child.rewardChildId ||
    (child.days[date] ?? 0) < child.settings.dailyGoal ||
    child.pointTransactions.some((t) => t.id === transactionId)
  ) {
    return child;
  }
  const pointTransactions = [...child.pointTransactions, { id: transactionId, amount: DAILY_GOAL_POINTS, reason: 'dagdoel' }];
  return { ...child, pointTransactions, points: child.points + DAILY_GOAL_POINTS };
}

/** Zo lang mag de app tijdens een systeemvenster weg zijn zonder dat de ouderomgeving op slot gaat. */
const SYSTEM_DIALOG_GRACE_MS = 60_000;

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [state, setState] = useState<State>(emptyState);
  const [audiobooks, setAudiobooks] = useState<AudiobookCatalogDTO[]>([]);
  const [audiobooksLoading, setAudiobooksLoading] = useState(false);
  const [audiobooksError, setAudiobooksError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [justRegistered, setJustRegistered] = useState(false);
  const [parentUnlocked, setParentUnlocked] = useState(false);
  const [pinLock, setPinLock] = useState<PinLock>(NO_PIN_LOCK);
  // Dezelfde waarde, maar altijd de nieuwste, ook als er snel achter elkaar wordt geprobeerd.
  const pinLockRef = useRef<PinLock>(NO_PIN_LOCK);
  // Houdt de gegevens van de ingelogde ouder gelijk met de database.
  const sync = useRef<Sync | null>(null);
  // De database op de telefoon (SQLite, zie src/db/LocalDatabase.tsx) bewaart de offline snapshot,
  // catalogusmetadata en luisterposities.
  const db = useSQLiteContext();

  const refreshAudiobooks = useCallback(async () => {
    let cached: AudiobookCatalogDTO[] = [];
    let local: AudiobookCatalogDTO[] = [];
    setAudiobooksError(null);
    setAudiobooksLoading(true);
    try {
      local = await getLocalAudiobookCatalog(db);
      cached = await getCachedAudiobookCatalog(db);
      setAudiobooks([...cached, ...local]);
      setAudiobooks([...(await fetchAudiobookCatalog(db)), ...local]);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Onbekende fout.';
      setAudiobooks([...cached, ...local]);
      setAudiobooksError(
        cached.length > 0
          ? `De catalogus kon niet worden bijgewerkt; opgeslagen luisterboeken worden getoond. ${detail}`
          : `De catalogus kon niet worden opgehaald. ${detail}`,
      );
      console.warn('[audiobooks] Live catalog refresh failed.', error);
    } finally {
      setAudiobooksLoading(false);
    }
  }, [db]);

  const addLocalAudiobook = useCallback((book: AudiobookCatalogDTO) => {
    setAudiobooks((current) => [...current.filter((item) => item.id !== book.id), book].sort((a, b) => a.title.localeCompare(b.title)));
  }, []);

  const updatePinLock = useCallback((accountId: string, lock: PinLock) => {
    pinLockRef.current = lock;
    setPinLock(lock);
    savePinLock(accountId, lock).catch(() => {});
  }, []);

  /**
   * Opent de gegevens van een ouder. Staat er een kopie op het toestel, dan is die meteen te zien
   * en wordt de database op de achtergrond bijgewerkt. Na het inloggen (`fromServer`) of zonder
   * kopie komen de gegevens eerst uit de database. `registered`: het account is zojuist gemaakt.
   */
  const open = useCallback(async (acc: Account, fromServer: boolean, registered = false) => {
    const [cache, pin, lock] = await Promise.all([
      loadCache(db, acc.id),
      getPin(acc.id).catch(() => null),
      loadPinLock(acc.id).catch(() => NO_PIN_LOCK),
    ]);
    const empty: State = { parentName: acc.parentName || null, children: [], rewards: [] };
    const s = new Sync(acc.id, cache ?? { state: empty, remote: empty }, db);
    await s.loadSteps().catch((e: unknown) => console.warn('[stappen]', e));
    const empty: State = { parentName: acc.parentName || null, children: [] };
    const s = new Sync(
      acc.id,
      cache ?? { state: empty, remote: empty, remoteInitialized: false },
      db,
      setState,
      cache?.remoteInitialized ?? false,
    );
    await s.loadLocal().catch((e: unknown) => console.warn('[database op de telefoon]', e));
    let shown = s.state;
    if (fromServer || !cache) {
      try {
        shown = (await s.refresh()) ?? s.state;
      } catch (e) {
        // Na het inloggen moet het lukken; bij het opstarten zonder internet werkt de app verder en probeert het later.
        if (fromServer) throw e;
      }
    }
    sync.current?.stop();
    sync.current = s;
    pinLockRef.current = lock;
    setPinLock(lock);
    setState(shown);
    setHasPin(!!pin);
    setJustRegistered(registered);
    setParentUnlocked(false);
    setAccount(acc);
    return !fromServer && !!cache;
  }, [db]);

  /** Haalt op de achtergrond de nieuwste gegevens op, bijvoorbeeld van een ander toestel. */
  const refresh = useCallback(async () => {
    const s = sync.current;
    if (!s) return;
    const before = s.state;
    const server = await s.refresh().catch(() => null);
    if (server && sync.current === s) setState((cur) => (cur === before ? server : cur));
  }, []);

  const close = useCallback(() => {
    sync.current?.stop();
    sync.current = null;
    pinLockRef.current = NO_PIN_LOCK;
    setPinLock(NO_PIN_LOCK);
    setHasPin(false);
    setJustRegistered(false);
    setParentUnlocked(false);
    setAccount(null);
    setState(emptyState);
  }, []);

  useEffect(() => {
    (async () => {
      const acc = await currentAccount();
      if (acc && (await open(acc, false))) refresh();
    })()
      .catch(() => {})
      .finally(() => setReady(true));
  }, [open, refresh]);

  // Login verlopen of ingetrokken: terug naar het begin. Niet-verstuurde wijzigingen en de pincode blijven op het toestel bewaard.
  useEffect(() => onSignedOut(close), [close]);

  useEffect(() => {
    if (!account) return;
    void refreshAudiobooks();
  }, [account, refreshAudiobooks]);

  // Hoeveel systeemvensters de app nu zelf open heeft (zie allowSystemDialog), en wanneer de app
  // tijdens zo'n venster naar de achtergrond ging.
  const systemDialogs = useRef(0);
  const awayDuringDialog = useRef<number | null>(null);

  // Naar de achtergrond: meteen versturen en de ouderomgeving op slot, want wie de telefoon daarna
  // oppakt is misschien het kind. Terug op de voorgrond: de nieuwste gegevens ophalen.
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', (status) => {
      if (status === 'active') {
        // Tijdens een systeemvenster lang weg geweest: misschien is de telefoon weggelegd. Dan alsnog op slot.
        const since = awayDuringDialog.current;
        awayDuringDialog.current = null;
        if (since !== null && Date.now() - since > SYSTEM_DIALOG_GRACE_MS) setParentUnlocked(false);
        refresh();
      } else if (status === 'background') {
        sync.current?.flush();
        if (systemDialogs.current > 0) awayDuringDialog.current ??= Date.now();
        else setParentUnlocked(false);
      }
    });
    return () => sub.remove();
  }, [refresh]);

  const allowSystemDialog = useCallback(async <T,>(show: () => Promise<T>): Promise<T> => {
    systemDialogs.current += 1;
    try {
      return await show();
    } finally {
      systemDialogs.current -= 1;
    }
  }, []);

  useEffect(() => {
    if (account && sync.current?.accountId === account.id) sync.current.update(state);
  }, [account, state]);

  const updateChild = useCallback((id: string, fn: (c: Child) => Child) => {
    setState((s) => {
      const current = s.children.find((c) => c.id === id);
      if (!current) return s;
      const updated = fn(current);
      return updated === current ? s : { ...s, children: s.children.map((c) => (c.id === id ? updated : c)) };
    });
  }, []);

  const addChild = useCallback(async (name: string, avatar: AvatarKey) => {
    const created = await createChild(name, avatar);
    const child = { ...makeChild(created.id, name, avatar), rewardChildId: created.rewardChildId };
    setState((s) => ({ ...s, children: [...s.children, child] }));
  const setPlaybackPosition = useCallback((childId: string, bookCode: string, positionSeconds: number) => {
    sync.current?.updatePlaybackPosition(childId, bookCode, positionSeconds);
  }, []);
  const addSteps = useCallback(
    (id: string, steps: number) => {
      if (steps <= 0) return;
      const key = todayKey();
      sync.current?.addSteps(id, key, steps);
      updateChild(id, (child) => ({
        ...child,
        totalSteps: child.totalSteps + steps,
        days: { ...child.days, [key]: (child.days[key] ?? 0) + steps },
      }));
    },
    [updateChild],
  );
  const addListened = useCallback(
    (id: string, seconds: number) => {
      if (seconds <= 0) return;
      const key = todayKey();
      sync.current?.addListened(id, key, seconds);
      updateChild(id, (c) => ({ ...c, listened: { ...c.listened, [key]: (c.listened[key] ?? 0) + seconds } }));
    },
    [updateChild],
  );

  // Een nieuw kind krijgt een lokaal id en staat eerst alleen op het toestel; de sync stuurt het
  // daarna mee (zie src/state/sync.ts).
  const addChild = useCallback(
    async (name: string, avatar: AvatarKey) => {
      const id = await nieuwLokaalId(db);
      const child = makeChild(id, name, avatar, audiobooks[0]?.id ?? null);
      setState((s) => ({ ...s, children: [...s.children, child] }));
    },
    [audiobooks, db],
  );

  const value = useMemo<Ctx>(
    () => ({
      ready,
      loggedIn: !!account,
      email: account?.email ?? null,
      accountId: account?.id ?? null,
      hasPin,
      justRegistered,
      state,
      audiobooks,
      audiobooksLoading,
      audiobooksError,
      refreshAudiobooks,
      addLocalAudiobook,
      getChild: (id) => state.children.find((c) => c.id === id),
      parentUnlocked,
      setParentUnlocked,
      allowSystemDialog,
      pinLockedUntil: pinLock.until,

      register: async ({ email, password, parentName }) => {
        const acc = await createAccount(email, password, parentName);
        try {
          await open(acc, true, true);
        } catch (e) {
          // De login bestaat nu wel. Bij een nieuwe poging met hetzelfde wachtwoord gaat createAccount daarmee verder.
          console.error('[account] Registration succeeded, but app setup failed.', e);
          await signOut();
          throw e;
        }
      },

      login: async (email, password) => {
        const acc = await signIn(email, password);
        try {
          await open(acc, true);
        } catch (e) {
          console.error('[account] Sign-in succeeded, but app setup failed.', e);
          await signOut();
          throw e;
        }
      },

      logout: async () => {
        const s = sync.current;
        try {
          await unregisterPushNotifications();
        } catch (e) {
          console.warn('[notifications] Could not unregister the push token before logout.', e);
        }
        if (s) {
          // Alles wat al in de database staat, hoeft niet op dit toestel te blijven.
          if (await s.flush()) {
            await clearCache(db, s.accountId);
            await s.forgetLocal();
          }
          await deletePin(s.accountId).catch(() => {});
          await savePinLock(s.accountId, NO_PIN_LOCK).catch(() => {});
        }
        await signOut();
        close();
      },

      checkPassword: async (password) => !!account && (await checkPassword(account.email, password)),

      deleteAccount: async () => {
        await removeAccount();
        const s = sync.current;
        s?.stop();
        if (s) {
          await clearCache(db, s.accountId);
          await s.forgetLocal();
          await clearDownloadedAudiobooks(db, s.accountId);
        }
      },

      addChild,

      removeChild: async (id) => {
        sync.current?.removedChild(id);
        setState((s) => ({ ...s, children: s.children.filter((c) => c.id !== id) }));
      },

      updateProfile: (id, patch) => updateChild(id, (c) => ({ ...c, ...patch })),

      updateSettings: (id, patch) =>
        updateChild(id, (c) => ({ ...c, settings: { ...c.settings, ...patch } })),

      addSteps: (id, steps) => {
        if (steps <= 0) return;
        const key = todayKey();
        // De stapjes gaan naar de lokale outbox en van daaruit naar de backend (zie sync.ts).
        sync.current?.addSteps(id, key, steps);
        updateChild(id, (c) => {
          const p = progressFor(c, c.activeStoryId);
          return addDailyGoalPoints({
            ...c,
            totalSteps: c.totalSteps + steps,
            days: { ...c.days, [key]: (c.days[key] ?? 0) + steps },
            progress: p.done ? c.progress : { ...c.progress, [c.activeStoryId]: { ...p, bank: p.bank + steps } },
          }, key);
        });
      },

      buyReward: async (id, rewardId) => {
        const child = state.children.find((c) => c.id === id);
        const reward = state.rewards.find((r) => r.id === rewardId);
        if (!child?.rewardChildId || !reward || child.unlockedRewards.includes(rewardId)) return false;

        if (sync.current && !(await sync.current.flush())) throw new AccountError(OFFLINE);
        const result = await purchaseReward(child.id, reward.id);
        if (!result.purchased && !result.alreadyUnlocked) return false;
        const transactionId = `reward:${child.rewardChildId}:${reward.id}`;
        updateChild(id, (c) => {
          if (c.unlockedRewards.includes(reward.id)) {
            return { ...c, points: result.pointsBalance };
          }
          const pointTransactions = !result.purchased || reward.pointsCost === 0 || c.pointTransactions.some((t) => t.id === transactionId)
            ? c.pointTransactions
            : [...c.pointTransactions, { id: transactionId, amount: -reward.pointsCost, reason: 'beloning' }];
          return {
            ...c,
            points: result.pointsBalance,
            pointTransactions,
            unlockedRewards: [...c.unlockedRewards, reward.id],
          };
        });
        return true;
      },

      addListened: (id, seconds) => {
        if (seconds <= 0) return;
        const key = todayKey();
        sync.current?.addListeningSeconds(id, key, seconds);
        updateChild(id, (c) => {
          return { ...c, listened: { ...c.listened, [key]: (c.listened[key] ?? 0) + seconds } };
        });
      },

      markUnlockSeen: (id, storyId) =>
        updateChild(id, (c) => (c.seenUnlocks.includes(storyId) ? c : { ...c, seenUnlocks: [...c.seenUnlocks, storyId] })),

      setActiveStory: (id, storyId) => updateChild(id, (c) => ({ ...c, activeStoryId: storyId })),

      completeChapter: (id) =>
        updateChild(id, (c) => {
          const story = stories.find((s) => s.id === c.activeStoryId);
          if (!story) return c;
          const p = progressFor(c, story.id);
          const next = p.chapter + 1;
          const done = next >= story.chapters.length;
          return {
            ...c,
            progress: { ...c.progress, [story.id]: { chapter: done ? p.chapter : next, bank: 0, done } },
            stickers: done && !c.stickers.includes(story.id) ? [...c.stickers, story.id] : c.stickers,
      addSteps,

      addListened,

      completeAudiobook: (childId, bookCode) =>
        updateChild(childId, (child) => {
          const progress = child.progress[bookCode] ?? { chapter: 0, bank: 0, done: false };
          if (progress.done) return child;
          return {
            ...child,
            progress: { ...child.progress, [bookCode]: { ...progress, done: true } },
          };
        }),

      setPlaybackPosition,

      setActiveAudiobook: (id, audiobookId) => {
        void (async () => {
          if (await getLocalAudiobook(db, audiobookId)) {
            await saveLocalAudiobookSelection(db, id, audiobookId);
          } else {
            await clearLocalAudiobookSelection(db, id);
          }
          updateChild(id, (c) => ({ ...c, activeStoryId: audiobookId }));
        })().catch((error: unknown) => console.warn('Geselecteerd luisterboek lokaal opslaan mislukt:', error));
      },

      verifyPin: async (pin) => {
        if (!account || Date.now() < pinLockRef.current.until) return false;
        const ok = (await getPin(account.id).catch(() => null)) === pin;
        if (ok) {
          if (pinLockRef.current.fails > 0) updatePinLock(account.id, NO_PIN_LOCK);
        } else updatePinLock(account.id, afterWrongPin(pinLockRef.current));
        return ok;
      },
      changePin: async (pin) => {
        if (!account) return;
        await setPin(account.id, pin);
        // Een nieuwe pincode kiezen kan alleen met de oude pincode of het wachtwoord; de wachttijd vervalt.
        updatePinLock(account.id, NO_PIN_LOCK);
        setHasPin(true);
      },
    }),
    [ready, account, hasPin, justRegistered, state, audiobooks, audiobooksLoading, audiobooksError, refreshAudiobooks, addLocalAudiobook, parentUnlocked, pinLock, open, close, updateChild, addChild, updatePinLock, allowSystemDialog, setPlaybackPosition, addSteps, addListened, db],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp moet binnen AppStateProvider gebruikt worden');
  return ctx;
}
