import type { Href } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import type { AvatarKey } from '@/data/images';
import { stories, Story } from '@/data/stories';
import { Account, checkPassword, createAccount, currentAccount, onSignedOut, removeAccount, signIn, signOut } from './accounts';
import { createChild, deleteChild } from './database';
import { clearCache, deletePin, getPin, loadCache, setPin } from './storage';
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
  name: string;
  avatar: AvatarKey;
  settings: ChildSettings;
  totalSteps: number;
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

export type State = {
  parentName: string | null;
  children: Child[];
};

const emptyState: State = { parentName: null, children: [] };

export const defaultSettings: ChildSettings = { dailyGoal: 500, balanceTasks: true, fastTasks: false };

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
  /** Of de ouderomgeving met de pincode is geopend. Wordt niet bewaard. */
  parentUnlocked: boolean;
  setParentUnlocked: (open: boolean) => void;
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
  addListened: (id: string, seconds: number) => void;
  markUnlockSeen: (id: string, storyId: string) => void;
  setActiveStory: (id: string, storyId: string) => void;
  completeChapter: (id: string) => void;
  restartStory: (id: string, storyId: string) => void;
  verifyPin: (pin: string) => Promise<boolean>;
  changePin: (pin: string) => Promise<void>;
};

const AppContext = createContext<Ctx | null>(null);

function makeChild(id: string, name: string, avatar: AvatarKey): Child {
  return {
    id,
    name,
    avatar,
    settings: { ...defaultSettings },
    totalSteps: 0,
    days: {},
    listened: {},
    seenUnlocks: stories.filter((s) => s.unlockAt === 0).map((s) => s.id),
    activeStoryId: stories[0].id,
    progress: {},
    stickers: [],
  };
}

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [state, setState] = useState<State>(emptyState);
  const [ready, setReady] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [justRegistered, setJustRegistered] = useState(false);
  const [parentUnlocked, setParentUnlocked] = useState(false);
  // Houdt de gegevens van de ingelogde ouder gelijk met de database.
  const sync = useRef<Sync | null>(null);

  /**
   * Opent de gegevens van een ouder. Staat er een kopie op het toestel, dan is die meteen te zien
   * en wordt de database op de achtergrond bijgewerkt. Na het inloggen (`fromServer`) of zonder
   * kopie komen de gegevens eerst uit de database.
   */
  const open = useCallback(async (acc: Account, fromServer: boolean) => {
    const [cache, pin] = await Promise.all([loadCache(acc.id), getPin(acc.id).catch(() => null)]);
    const empty: State = { parentName: acc.parentName || null, children: [] };
    const s = new Sync(acc.id, cache ?? { state: empty, remote: empty });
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
    setState(shown);
    setHasPin(!!pin);
    setJustRegistered(false);
    setAccount(acc);
    return !fromServer && !!cache;
  }, []);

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

  // Naar de achtergrond: meteen versturen. Terug op de voorgrond: de nieuwste gegevens ophalen.
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', (status) => {
      if (status === 'active') refresh();
      else if (status === 'background') sync.current?.flush();
    });
    return () => sub.remove();
  }, [refresh]);

  useEffect(() => {
    if (account && sync.current?.accountId === account.id) sync.current.update(state);
  }, [account, state]);

  const updateChild = useCallback((id: string, fn: (c: Child) => Child) => {
    setState((s) => ({ ...s, children: s.children.map((c) => (c.id === id ? fn(c) : c)) }));
  }, []);

  const addChild = useCallback(async (name: string, avatar: AvatarKey) => {
    const id = await createChild(name, avatar);
    const child = makeChild(id, name, avatar);
    // In de database staat nu alleen de naam en het figuurtje; de rest gaat met de volgende synchronisatie mee.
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

      register: async ({ email, password, parentName }) => {
        const acc = await createAccount(email, password, parentName);
        try {
          await open(acc, true);
        } catch (e) {
          // De login bestaat nu wel. Bij een nieuwe poging met hetzelfde wachtwoord gaat createAccount daarmee verder.
          await signOut();
          throw e;
        }
        setJustRegistered(true);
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
          if (await s.flush()) await clearCache(s.accountId);
          await deletePin(s.accountId).catch(() => {});
        }
        await signOut();
        close();
      },

      checkPassword: async (password) => !!account && (await checkPassword(account.email, password)),

      deleteAccount: async () => {
        await removeAccount();
        const s = sync.current;
        s?.stop();
        if (s) await clearCache(s.accountId);
      },

      addChild,

      removeChild: async (id) => {
        await deleteChild(id);
        sync.current?.removedChild(id);
        setState((s) => ({ ...s, children: s.children.filter((c) => c.id !== id) }));
      },

      updateProfile: (id, patch) => updateChild(id, (c) => ({ ...c, ...patch })),

      updateSettings: (id, patch) => updateChild(id, (c) => ({ ...c, settings: { ...c.settings, ...patch } })),

      addSteps: (id, steps) => {
        if (steps <= 0) return;
        updateChild(id, (c) => {
          const key = todayKey();
          const p = progressFor(c, c.activeStoryId);
          return {
            ...c,
            totalSteps: c.totalSteps + steps,
            days: { ...c.days, [key]: (c.days[key] ?? 0) + steps },
            progress: p.done ? c.progress : { ...c.progress, [c.activeStoryId]: { ...p, bank: p.bank + steps } },
          };
        });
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

      verifyPin: async (pin) => !!account && (await getPin(account.id)) === pin,
      changePin: async (pin) => {
        if (!account) return;
        await setPin(account.id, pin);
        setHasPin(true);
      },
    }),
    [ready, account, hasPin, justRegistered, state, parentUnlocked, open, close, updateChild, addChild],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp moet binnen AppStateProvider gebruikt worden');
  return ctx;
}
