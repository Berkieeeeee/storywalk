import * as Crypto from 'expo-crypto';
import type { Href } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AvatarKey } from '@/data/images';
import { stories, Story } from '@/data/stories';
import { Account, createAccount, currentAccount, removeAccount, signIn, signOut } from './accounts';
import { clearState, deletePin, getPin, loadState, saveState, setPin } from './storage';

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
  /** Of er op dit toestel een pincode voor de ouderomgeving is. */
  hasPin: boolean;
  state: State;
  getChild: (id: string) => Child | undefined;
  /** Of de ouderomgeving met de pincode is geopend. Wordt niet bewaard. */
  parentUnlocked: boolean;
  setParentUnlocked: (open: boolean) => void;
  register: (input: { email: string; password: string; parentName: string; pin: string; childName: string; avatar: AvatarKey }) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  addChild: (name: string, avatar: AvatarKey) => void;
  removeChild: (id: string) => void;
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

function makeChild(name: string, avatar: AvatarKey): Child {
  return {
    id: Crypto.randomUUID(),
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
  const [parentUnlocked, setParentUnlocked] = useState(false);
  // Van welk account de gegevens in `state` zijn; alleen die worden bewaard.
  const loadedFor = useRef<string | null>(null);

  const open = useCallback(async (acc: Account) => {
    const saved = await loadState(acc.id);
    loadedFor.current = acc.id;
    setState(saved ?? { parentName: acc.parentName, children: [] });
    setAccount(acc);
  }, []);

  const close = useCallback(async () => {
    await deletePin();
    setHasPin(false);
    setParentUnlocked(false);
    loadedFor.current = null;
    setAccount(null);
    setState(emptyState);
  }, []);

  useEffect(() => {
    (async () => {
      const [acc, pin] = await Promise.all([currentAccount(), getPin()]);
      if (acc) await open(acc);
      setHasPin(!!pin);
    })()
      .catch(() => {})
      .finally(() => setReady(true));
  }, [open]);

  useEffect(() => {
    if (account && loadedFor.current === account.id) saveState(account.id, state).catch(() => {});
  }, [account, state]);

  const updateChild = useCallback((id: string, fn: (c: Child) => Child) => {
    setState((s) => ({ ...s, children: s.children.map((c) => (c.id === id ? fn(c) : c)) }));
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      ready,
      loggedIn: !!account,
      email: account?.email ?? null,
      hasPin,
      state,
      getChild: (id) => state.children.find((c) => c.id === id),
      parentUnlocked,
      setParentUnlocked,

      register: async ({ email, password, parentName, pin, childName, avatar }) => {
        const acc = await createAccount(email, password, parentName);
        await saveState(acc.id, { parentName, children: [makeChild(childName, avatar)] });
        await setPin(pin);
        setHasPin(true);
        await open(acc);
      },

      login: async (email, password) => {
        await open(await signIn(email, password));
      },

      logout: async () => {
        await signOut();
        await close();
      },

      deleteAccount: async () => {
        if (account) {
          await removeAccount(account.id);
          await clearState(account.id);
        }
        await close();
      },

      addChild: (name, avatar) => setState((s) => ({ ...s, children: [...s.children, makeChild(name, avatar)] })),

      removeChild: (id) => setState((s) => ({ ...s, children: s.children.filter((c) => c.id !== id) })),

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

      verifyPin: async (pin) => (await getPin()) === pin,
      changePin: async (pin) => {
        await setPin(pin);
        setHasPin(true);
      },
    }),
    [ready, account, hasPin, state, parentUnlocked, open, close, updateChild],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp moet binnen AppStateProvider gebruikt worden');
  return ctx;
}
