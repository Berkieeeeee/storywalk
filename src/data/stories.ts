import { images, ImageKey } from './images';

export type TaskType = 'balans' | 'snel';

export type Chapter = {
  title: string;
  /** Stapjes die het kind moet zetten voordat dit hoofdstuk begint. */
  steps: number;
  text: string;
  task?: { type: TaskType; title: string; instruction: string };
};

export type Story = {
  id: string;
  title: string;
  cover: ImageKey;
  sticker: ImageKey;
  /** Totaal aantal stapjes (over alle dagen) waarna dit verhaal opengaat. */
  unlockAt: number;
  chapters: Chapter[];
};

/**
 * De audioboeken. Ze staan in de database op de telefoon (SQLite; de inhoud staat in
 * src/db/audioboeken.ts) en worden bij het opstarten ingelezen, voordat de app iets toont
 * (zie src/app/_layout.tsx). Daarna verandert deze lijst niet meer.
 */
export const stories: Story[] = [];

/** Zet de audioboeken uit de database klaar. Alleen voor src/db/local.ts. */
export function setStories(list: Story[]) {
  stories.splice(0, stories.length, ...list);
  timelines.clear();
}

export const storyImage = (key: ImageKey) => images[key];

export function stepsForStory(story: Story) {
  return story.chapters.reduce((sum, c) => sum + c.steps, 0);
}

// De voorleesstem heeft geen vaste lengte zoals een audiobestand. Daarom schatten we de duur
// van elke zin aan de hand van het aantal woorden (voorlezen gaat op 0,9 keer de normale snelheid).
const WORDS_PER_SECOND = 2.3;

export function secondsFor(text: string) {
  const words = text.trim().split(/\s+/).length;
  return Math.max(2, Math.round(words / WORDS_PER_SECOND + 0.5));
}

export function sentencesOf(text: string) {
  const parts = text.match(/[^.!?…]+[.!?…]+\s*|[^.!?…]+$/g) ?? [text];
  return parts.map((s) => s.trim()).filter(Boolean);
}

export type Line = {
  chapter: number;
  text: string;
  /** Seconden vanaf het begin van het verhaal. */
  start: number;
  seconds: number;
  /** Laatste zin van het hoofdstuk. */
  last: boolean;
};

const timelines = new Map<string, Line[]>();

/** Alle zinnen van een verhaal achter elkaar, met de hoofdstuktitel als eerste zin van elk hoofdstuk. */
export function timelineFor(story: Story): Line[] {
  const cached = timelines.get(story.id);
  if (cached) return cached;
  const lines: Line[] = [];
  let start = 0;
  story.chapters.forEach((chapter, i) => {
    const parts = [`${chapter.title}.`, ...sentencesOf(chapter.text)];
    parts.forEach((text, j) => {
      const seconds = secondsFor(text);
      lines.push({ chapter: i, text, start, seconds, last: j === parts.length - 1 });
      start += seconds;
    });
  });
  timelines.set(story.id, lines);
  return lines;
}

export function storySeconds(story: Story) {
  const lines = timelineFor(story);
  const end = lines[lines.length - 1];
  return end.start + end.seconds;
}

export function chapterSeconds(story: Story, chapter: number) {
  return timelineFor(story)
    .filter((l) => l.chapter === chapter)
    .reduce((sum, l) => sum + l.seconds, 0);
}

/** Seconden tot het begin van een hoofdstuk. */
export function chapterStart(story: Story, chapter: number) {
  if (chapter >= story.chapters.length) return storySeconds(story);
  return timelineFor(story).find((l) => l.chapter === chapter)!.start;
}

/** 83 wordt '1:23'. */
export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 83 wordt '1 min 23', 45 wordt '45 sec'. */
export function listenTime(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} sec`;
  const rest = s % 60;
  return rest ? `${Math.floor(s / 60)} min ${rest}` : `${s / 60} min`;
}

export function minutes(seconds: number) {
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}
