import type { SQLiteDatabase } from 'expo-sqlite';
import { ImageKey, images } from '@/data/images';
import { setStories, Story, TaskType } from '@/data/stories';
import { AUDIOBOEKEN } from './audioboeken';
import { MIGRATIONS } from './migrations';

/**
 * De database op de telefoon (SQLite). Draait bij het opstarten, voordat de app iets toont
 * (zie src/app/_layout.tsx): de opbouw bijwerken, de audioboeken bijwerken en ze inlezen.
 */
export async function prepareLocalDatabase(db: SQLiteDatabase) {
  await db.execAsync('PRAGMA foreign_keys = ON');
  await migrate(db);
  await updateAudiobooks(db);
  setStories(await loadStories(db));
}

/** Voert de migraties uit die op dit toestel nog niet zijn gedraaid. `user_version` telt hoeveel dat er zijn. */
async function migrate(db: SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const done = row?.user_version ?? 0;
  if (done > MIGRATIONS.length) {
    // Bijvoorbeeld na het wisselen naar een oudere branch. Klopt er iets niet, verwijder dan de app.
    console.warn(`De database op dit toestel heeft ${done} migraties, deze versie van de app kent er ${MIGRATIONS.length}.`);
  }
  for (let i = done; i < MIGRATIONS.length; i++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[i]);
      await db.execAsync(`PRAGMA user_version = ${i + 1}`);
    });
  }
}

/** Zet de audioboeken uit audioboeken.ts in de database, als die lijst is veranderd sinds de vorige keer. */
async function updateAudiobooks(db: SQLiteDatabase) {
  const stored = await db.getFirstAsync<{ waarde: string }>("SELECT waarde FROM meta WHERE sleutel = 'audioboeken'");
  if (stored?.waarde === AUDIOBOEKEN) return;
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM hoofdstuk; DELETE FROM audioboek;');
    await db.execAsync(AUDIOBOEKEN);
    await db.runAsync("INSERT OR REPLACE INTO meta (sleutel, waarde) VALUES ('audioboeken', ?)", AUDIOBOEKEN);
  });
}

type BookRow = { code: string; titel: string; omslag: string; sticker: string; open_bij_stappen: number };
type ChapterRow = {
  boek: string;
  titel: string;
  stappen: number;
  tekst: string;
  opdracht: TaskType | null;
  opdracht_titel: string | null;
  opdracht_uitleg: string | null;
};

const isImageKey = (key: string): key is ImageKey => Object.keys(images).includes(key);

/** De audioboeken uit de database, in de vorm die de rest van de app gebruikt (zie Story in src/data/stories.ts). */
export async function loadStories(db: SQLiteDatabase): Promise<Story[]> {
  const books = await db.getAllAsync<BookRow>('SELECT code, titel, omslag, sticker, open_bij_stappen FROM audioboek ORDER BY volgorde, code');
  const chapters = await db.getAllAsync<ChapterRow>(
    'SELECT boek, titel, stappen, tekst, opdracht, opdracht_titel, opdracht_uitleg FROM hoofdstuk ORDER BY boek, nummer',
  );
  // Fouten in audioboeken.ts komen zo meteen bij het opstarten aan het licht, met een duidelijke melding.
  if (books.length === 0) throw new Error('Er staat geen enkel audioboek in src/db/audioboeken.ts.');
  return books.map((book) => {
    const { code, omslag, sticker } = book;
    if (!isImageKey(omslag)) throw new Error(`Audioboek '${code}': omslag '${omslag}' staat niet in src/data/images.ts.`);
    if (!isImageKey(sticker)) throw new Error(`Audioboek '${code}': sticker '${sticker}' staat niet in src/data/images.ts.`);
    const own = chapters.filter((c) => c.boek === code);
    if (own.length === 0) throw new Error(`Audioboek '${code}' heeft geen hoofdstukken.`);
    return {
      id: code,
      title: book.titel,
      cover: omslag,
      sticker,
      unlockAt: book.open_bij_stappen,
      chapters: own.map((c) => ({
        title: c.titel,
        steps: c.stappen,
        text: c.tekst,
        ...(c.opdracht && { task: { type: c.opdracht, title: c.opdracht_titel ?? '', instruction: c.opdracht_uitleg ?? '' } }),
      })),
    };
  });
}
