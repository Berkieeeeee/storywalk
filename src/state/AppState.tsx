import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AvatarKey } from '@/data/images';
import { stories, Story } from '@/data/stories';
import { clearAll, getPin, loadJSON, saveJSON, setPin } from './storage';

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
  activeStoryId: string;
  progress: Record<string, StoryProgress>;
  stickers: string[];
};

type State = {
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

type Ctx = {
  ready: boolean;
  state: State;
  hasAccount: boolean;
  getChild: (id: string) => Child | undefined;
  createAccount: (input: { parentName: string; pin: string; childName: string; avatar: AvatarKey }) => Promise<void>;
  addChild: (name: string, avatar: AvatarKey) => void;
  removeChild: (id: string) => void;
  updateSettings: (id: string, patch: Partial<ChildSettings>) => void;
  addSteps: (id: string, steps: number) => void;
  setActiveStory: (id: string, storyId: string) => void;
  completeChapter: (id: string) => void;
  restartStory: (id: string, storyId: string) => void;
  verifyPin: (pin: string) => Promise<boolean>;
  changePin: (pin: string) => Promise<void>;
  resetEverything: () => Promise<void>;
};

const AppContext = createContext<Ctx | null>(null);

const newId = () => Math.random().toString(36).slice(2, 10);

function makeChild(name: string, avatar: AvatarKey): Child {
  return {
    id: newId(),
    name,
    avatar,
    settings: { ...defaultSettings },
    totalSteps: 0,
    days: {},
    activeStoryId: stories[0].id,
    progress: {},
    stickers: [],
  };
}

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(emptyState);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    loadJSON<State>()
      .then((saved) => {
        if (saved) setState(saved);
      })
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, []);

  useEffect(() => {
    if (loaded.current) saveJSON(state).catch(() => {});
  }, [state]);

  const updateChild = useCallback((id: string, fn: (c: Child) => Child) => {
    setState((s) => ({ ...s, children: s.children.map((c) => (c.id === id ? fn(c) : c)) }));
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      ready,
      state,
      hasAccount: !!state.parentName,
      getChild: (id) => state.children.find((c) => c.id === id),

      createAccount: async ({ parentName, pin, childName, avatar }) => {
        await setPin(pin);
        setState({ parentName, children: [makeChild(childName, avatar)] });
      },

      addChild: (name, avatar) =>
        setState((s) => ({ ...s, children: [...s.children, makeChild(name, avatar)] })),

      removeChild: (id) => setState((s) => ({ ...s, children: s.children.filter((c) => c.id !== id) })),

      updateSettings: (id, patch) =>
        updateChild(id, (c) => ({ ...c, settings: { ...c.settings, ...patch } })),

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
      changePin: async (pin) => setPin(pin),

      resetEverything: async () => {
        await clearAll();
        setState(emptyState);
      },
    }),
    [ready, state, updateChild],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp moet binnen AppStateProvider gebruikt worden');
  return ctx;
}
