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

export const stories: Story[] = [
  {
    id: 'grote-bos',
    title: 'Pip en het grote bos',
    cover: 'bospad',
    sticker: 'pip',
    unlockAt: 0,
    chapters: [
      {
        title: 'Het paadje',
        steps: 0,
        text:
          'Dit is Pip, een kleine vos met een groene sjaal. Vandaag gaat Pip het grote bos in. Het paadje kronkelt tussen de bomen. Loop je met Pip mee? Zet maar een paar stapjes, dan gaan we samen op pad.',
      },
      {
        title: 'Het konijn',
        steps: 100,
        text:
          'Na een tijdje lopen hoort Pip geritsel in de struiken. Er springt een konijntje tevoorschijn. Ik ben Mo, zegt het konijn. Mag ik met je mee? Natuurlijk, zegt Pip. Samen lopen ze verder.',
      },
      {
        title: 'De smalle boomstam',
        steps: 150,
        text:
          'Het pad stopt bij een beekje. Er ligt een smalle boomstam over het water. Pip en Mo moeten heel goed hun evenwicht houden. Kun jij dat ook? Sta even op één been, net als Pip op de boomstam.',
        task: {
          type: 'balans',
          title: 'Op één been',
          instruction: 'Sta op één been en tel mee tot vijf.',
        },
      },
      {
        title: 'De open plek',
        steps: 150,
        text:
          'Het is gelukt! Aan de overkant is een open plek vol bloemen. De zon schijnt warm. Pip en Mo gaan even zitten. Wat een mooie wandeling, zegt Mo. Morgen gaan we weer, zegt Pip. Goed gedaan, jij liep de hele weg mee!',
      },
    ],
  },
  {
    id: 'maanbos',
    title: 'Het maanbos',
    cover: 'maanbos',
    sticker: 'stickerMaanbos',
    unlockAt: 500,
    chapters: [
      {
        title: 'De avond valt',
        steps: 0,
        text:
          'Het wordt al donker als Pip en Mo bij het maanbos komen. De maan schijnt zilver tussen de bomen. Kom, fluistert Pip. Laten we kijken wat er in het maanbos woont.',
      },
      {
        title: 'Sluipen',
        steps: 120,
        text:
          'Achter een grote steen slaapt een oude uil. Hij snurkt zachtjes. Pip en Mo willen hem niet wakker maken. Sluip jij heel zachtjes mee? Kleine, voorzichtige stapjes, en sta even stil op één been.',
        task: {
          type: 'balans',
          title: 'Sssst… op één been',
          instruction: 'Sta stil op één been, net zo stil als Pip.',
        },
      },
      {
        title: 'De glimwormen',
        steps: 150,
        text:
          'Het is gelukt, de uil slaapt nog. Verderop dansen honderden glimwormen in de lucht. Het lijkt wel of de sterren naar beneden zijn gekomen. Mo lacht. Wat mooi, zegt hij.',
      },
      {
        title: 'Naar huis',
        steps: 150,
        text:
          'De glimwormen wijzen de weg terug naar huis. Pip en Mo lopen samen onder de maan. Thuis kruipen ze lekker onder een dekentje. Slaap lekker, Pip. Slaap lekker, Mo. En goed gedaan, jij!',
      },
    ],
  },
  {
    id: 'kleine-rivier',
    title: 'De kleine rivier',
    cover: 'rivier',
    sticker: 'konijn',
    unlockAt: 750,
    chapters: [
      {
        title: 'Een bootje',
        steps: 0,
        text:
          'Bij de kleine rivier ligt een houten bootje. Er zit een briefje aan vast. Breng mij naar de molen, staat erop. Pip en Mo kijken elkaar aan. Een nieuw avontuur!',
      },
      {
        title: 'Snel, de regen!',
        steps: 120,
        text:
          'Ze lopen langs de oever. Opeens worden de wolken donker. Er komt een bui aan! Snel, roept Pip, naar die grote boom. Loop jij ook snel mee? Tien vlugge stapjes!',
        task: {
          type: 'snel',
          title: 'Snel naar de boom',
          instruction: 'Zet tien snelle stapjes, maar pas goed op.',
        },
      },
      {
        title: 'De regenboog',
        steps: 150,
        text:
          'Onder de boom blijven ze droog. Als de bui over is, staat er een regenboog boven de rivier. Kijk, zegt Mo, de molen! Hij staat precies onder de regenboog.',
      },
      {
        title: 'Bij de molen',
        steps: 150,
        text:
          'De molenaar is blij met het bootje. Dat is van mijn kleindochter, zegt ze. Dank jullie wel! Pip en Mo krijgen allebei een warme pannenkoek. Wat een dag. Goed gelopen, jij!',
      },
    ],
  },
];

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
