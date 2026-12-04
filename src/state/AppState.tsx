import type { Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import type { AvatarKey } from '@/data/images';
import { stories, Story } from '@/data/stories';
import { Account, AccountError, checkPassword, createAccount, currentAccount, OFFLINE, onSignedOut, removeAccount, signIn, signOut } from './accounts';
import { createChild, deleteChild, purchaseReward } from './database';
import { clearCache, deletePin, getPin, loadCache, loadPinLock, NO_PIN_LOCK, PinLock, savePinLock, setPin } from './storage';
import { Sync } from './sync';

export type ChildSettings = {
  dailyGoal: number;
  balanceTasks: boolean;
  fastTasks: boolean;
};

export type StoryProgress = {
  /** Index van het hoofdstuk dat als volgende wordt voorgelezen. */
  chapter: number;
  /** Stapjes gezet sinds het vorige hoofdstuk. */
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
  days: Record<string, number>;
  /** Seconden voorgelezen per dag, sleutel is YYYY-MM-DD. */
  listened: Record<string, number>;
  /** Verhalen waarvoor het kind het scherm 'Hoera, een nieuw verhaal!' al heeft gezien. */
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

export function progressFor(child: Child, storyId: string): StoryProgress {
  return child.progress[storyId] ?? { chapter: 0, bank: 0, done: false };
}

export function isUnlocked(child: Child, story: Story) {
  return child.totalSteps >= story.unlockAt;
}

/** Het kindportaal van een kind. De gegenereerde routetypes kennen /kind/[id] niet, omdat de tabs in een groep staan. */
export function kindportaal(childId: string) {
  return `/kind/${childId}` as Href;
}

/** Een verhaal dat net is opengegaan en nog niet is gevierd. */
export function newlyUnlocked(child: Child) {
  return stories.find((s) => s.unlockAt > 0 && isUnlocked(child, s) && !child.seenUnlocks.includes(s.id));
}

/** Het eerstvolgende verhaal dat nog op slot zit. */
export function nextLocked(child: Child) {
  return stories.filter((s) => !isUnlocked(child, s)).sort((a, b) => a.unlockAt - b.unlockAt)[0];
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
  /** Of deze ouder op dit toestel een pincode voor de ouderomgeving heeft. */
  hasPin: boolean;
  /** Het account is zojuist gemaakt; de ouder voegt nu een kind toe en kiest een pincode. Wordt niet bewaard. */
  justRegistered: boolean;
  state: State;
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
  /** Maakt het kind aan in de database; daarvoor is internet nodig. */
  addChild: (name: string, avatar: AvatarKey) => Promise<void>;
  /** Verwijdert het kind uit de database; daarvoor is internet nodig. */
  removeChild: (id: string) => Promise<void>;
  updateProfile: (id: string, patch: { name?: string; avatar?: AvatarKey }) => void;
  updateSettings: (id: string, patch: Partial<ChildSettings>) => void;
  addSteps: (id: string, steps: number) => void;
  buyReward: (id: string, rewardId: string) => Promise<boolean>;
  addListened: (id: string, seconds: number) => void;
  markUnlockSeen: (id: string, storyId: string) => void;
  setActiveStory: (id: string, storyId: string) => void;
  completeChapter: (id: string) => void;
  restartStory: (id: string, storyId: string) => void;
  /** Of dit de pincode is. Telt foute pogingen; tijdens de wachttijd is het antwoord altijd nee. */
  verifyPin: (pin: string) => Promise<boolean>;
  changePin: (pin: string) => Promise<void>;
};

const AppContext = createContext<Ctx | null>(null);

function makeChild(id: string, name: string, avatar: AvatarKey): Child {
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
    seenUnlocks: stories.filter((s) => s.unlockAt === 0).map((s) => s.id),
    activeStoryId: stories[0].id,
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
  const [ready, setReady] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [justRegistered, setJustRegistered] = useState(false);
  const [parentUnlocked, setParentUnlocked] = useState(false);
  const [pinLock, setPinLock] = useState<PinLock>(NO_PIN_LOCK);
  // Dezelfde waarde, maar altijd de nieuwste, ook als er snel achter elkaar wordt geprobeerd.
  const pinLockRef = useRef<PinLock>(NO_PIN_LOCK);
  // Houdt de gegevens van de ingelogde ouder gelijk met de database.
  const sync = useRef<Sync | null>(null);
  // De database op de telefoon (SQLite, zie src/db/LocalDatabase.tsx); daarin staan onder meer de stapjes.
  const db = useSQLiteContext();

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
      loadCache(acc.id),
      getPin(acc.id).catch(() => null),
      loadPinLock(acc.id).catch(() => NO_PIN_LOCK),
    ]);
    const empty: State = { parentName: acc.parentName || null, children: [], rewards: [] };
    const s = new Sync(acc.id, cache ?? { state: empty, remote: empty }, db);
    await s.loadSteps().catch((e: unknown) => console.warn('[stappen]', e));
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

  useEffect(() => {
    const date = todayKey();
    for (const child of state.children) {
      if (child.rewardChildId && (child.days[date] ?? 0) >= child.settings.dailyGoal) {
        updateChild(child.id, (current) => addDailyGoalPoints(current, date));
      }
    }
  }, [state.children, updateChild]);

  const addChild = useCallback(async (name: string, avatar: AvatarKey) => {
    const created = await createChild(name, avatar);
    const child = { ...makeChild(created.id, name, avatar), rewardChildId: created.rewardChildId };
    // Het kindprofiel en de UUID-koppeling zijn al door voeg_kind_toe aangemaakt.
    sync.current?.addedChild({ ...child, activeStoryId: '', seenUnlocks: [] });
    setState((s) => ({ ...s, children: [...s.children, child] }));
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      ready,
      loggedIn: !!account,
      email: account?.email ?? null,
      hasPin,
      justRegistered,
      state,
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
          await signOut();
          throw e;
        }
      },

      login: async (email, password) => {
        const acc = await signIn(email, password);
        try {
          await open(acc, true);
        } catch (e) {
          await signOut();
          throw e;
        }
      },

      logout: async () => {
        const s = sync.current;
        if (s) {
          // Alles wat al in de database staat, hoeft niet op dit toestel te blijven.
          if (await s.flush()) {
            await clearCache(s.accountId);
            await s.forgetSteps();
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
          await clearCache(s.accountId);
          await s.forgetSteps();
        }
      },

      addChild,

      removeChild: async (id) => {
        await deleteChild(id);
        sync.current?.removedChild(id);
        setState((s) => ({ ...s, children: s.children.filter((c) => c.id !== id) }));
      },

      updateProfile: (id, patch) => updateChild(id, (c) => ({ ...c, ...patch })),

      updateSettings: (id, patch) =>
        updateChild(id, (c) => addDailyGoalPoints({ ...c, settings: { ...c.settings, ...patch } }, todayKey())),

      addSteps: (id, steps) => {
        if (steps <= 0) return;
        const key = todayKey();
        // De stapjes gaan naar de database op de telefoon en van daaruit naar Supabase (zie sync.ts).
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
        const result = await purchaseReward(child.rewardChildId, reward.id);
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
        updateChild(id, (c) => {
          const key = todayKey();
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
          };
        }),

      restartStory: (id, storyId) =>
        updateChild(id, (c) => ({
          ...c,
          activeStoryId: storyId,
          progress: { ...c.progress, [storyId]: { chapter: 0, bank: 0, done: false } },
        })),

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
    [ready, account, hasPin, justRegistered, state, parentUnlocked, pinLock, open, close, updateChild, addChild, updatePinLock, allowSystemDialog],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp moet binnen AppStateProvider gebruikt worden');
  return ctx;
}
