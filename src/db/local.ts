import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';
import { MIGRATIONS } from './migrations';
import { withSerializedTransaction } from './transactions';

/**
 * De database op de telefoon (SQLite). Draait bij het opstarten, voordat de app iets toont
 * (zie src/app/_layout.tsx): migraties uitvoeren, tabellen herstellen en oude gebundelde verhaaldata opruimen.
 */
export async function prepareLocalDatabase(db: SQLiteDatabase) {
  // Is de database bezet ('database is locked'), probeer het dan nog een paar keer. Dat gebeurt tijdens
  // het ontwikkelen na herladen: de verbinding van de vorige versie van de app wordt pas iets later
  // gesloten, soms midden in het schrijven. Elke stap hieronder kan veilig opnieuw: een mislukte
  // migratie wordt teruggedraaid, en herstellen en opruimen geven steeds hetzelfde resultaat.
  // Opnieuw proberen moet hier gebeuren: mislukt dit, dan onthoudt SQLiteProvider die fout en
  // probeert hij het zelf pas weer na een volledige herstart van de app.
  for (let poging = 1; ; poging++) {
    try {
      return await prepare(db);
    } catch (e) {
      if (!isBezet(e)) throw e;
      if (poging === POGINGEN) {
        throw new Error('De database op de telefoon is bezet. Sluit de app helemaal af (ook uit de app-switcher) en open hem opnieuw.');
      }
      await new Promise((r) => setTimeout(r, 500 * poging));
    }
  }
}

const POGINGEN = 3;
const isBezet = (e: unknown) => e instanceof Error && /database is locked|SQLITE_BUSY/i.test(e.message);

async function prepare(db: SQLiteDatabase) {
  // Wacht tot 2 seconden als een andere verbinding de database even vasthoudt.
  await db.execAsync('PRAGMA busy_timeout = 2000');
  // Met WAL zitten lezen en schrijven elkaar niet in de weg (aanbevolen door expo-sqlite). In de
  // browser kan het niet; daar zorgt de web lock in LocalDatabase.tsx dat er maar één verbinding is.
  if (Platform.OS !== 'web') await db.execAsync('PRAGMA journal_mode = WAL');
  await db.execAsync('PRAGMA foreign_keys = ON');
  await migrate(db);
  await repairLocalSchema(db);
  await clearLegacyStoryData(db);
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
    await withSerializedTransaction(db, async () => {
      await db.execAsync(MIGRATIONS[i]);
      await db.execAsync(`PRAGMA user_version = ${i + 1}`);
    });
  }
}

/** Expo Go keeps this file across branches, so its version can outlive its actual table schema. */
async function repairLocalSchema(db: SQLiteDatabase) {
  await withSerializedTransaction(db, async () => {
    // Shared SQLite files can carry migration versions from another branch.
    for (const migration of [MIGRATIONS[3], MIGRATIONS[4], MIGRATIONS[5], MIGRATIONS[7]]) {
      const idempotent = migration
        .replace(/\bCREATE TABLE\b/g, 'CREATE TABLE IF NOT EXISTS')
        .replace(/\bCREATE UNIQUE INDEX\b/g, 'CREATE UNIQUE INDEX IF NOT EXISTS')
        .replace(/\bCREATE INDEX\b/g, 'CREATE INDEX IF NOT EXISTS');
      await db.execAsync(idempotent);
    }

    const legacyOutbox = await db.getFirstAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'additive_outbox'",
    );
    if (legacyOutbox) {
      // Move only unacknowledged events before retiring the older outbox.
      await db.runAsync(
        `INSERT OR IGNORE INTO pending_additive_events (event_id, child_id, event_date, metric, delta)
         SELECT event_id, kind_id, datum, metric, delta FROM additive_outbox`,
      );
      await db.execAsync('DROP TABLE additive_outbox');
    }

    const cacheColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(sync_cache)');
    if (!cacheColumns.some((column) => column.name === 'remote_initialized')) {
      await db.execAsync(
        'ALTER TABLE sync_cache ADD COLUMN remote_initialized INTEGER NOT NULL DEFAULT 1 CHECK (remote_initialized IN (0, 1))',
      );
    }
  });
}

async function clearLegacyStoryData(db: SQLiteDatabase) {
  const legacyTables = [
    'hoofdstuk',
    'audioboek',
    'meta',
    'voortgang',
    'local_audiobook_progress',
    'local_child_audiobook_unlocks',
    'local_child_audiobook_goals',
    'local_child_rewards',
    'local_rewards',
    'downloaded_audiobooks',
    'local_audiobooks',
  ];
  await withSerializedTransaction(db, async () => {
    for (const table of legacyTables) {
      const exists = await db.getFirstAsync<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
        table,
      );
      if (exists) await db.runAsync(`DELETE FROM ${table}`);
    }
  });
}
