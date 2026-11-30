import type { SQLiteDatabase } from 'expo-sqlite';
import { MIGRATIONS } from './migrations';
import { withSerializedTransaction } from './transactions';

/**
 * De database op de telefoon (SQLite). Draait bij het opstarten, voordat de app iets toont
 * (zie src/app/_layout.tsx): migraties uitvoeren, tabellen herstellen en oude gebundelde verhaaldata opruimen.
 */
export async function prepareLocalDatabase(db: SQLiteDatabase) {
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
    for (const migration of MIGRATIONS.slice(3, 6)) {
      const idempotent = migration
        .replace(/\bCREATE TABLE\b/g, 'CREATE TABLE IF NOT EXISTS')
        .replace(/\bCREATE UNIQUE INDEX\b/g, 'CREATE UNIQUE INDEX IF NOT EXISTS')
        .replace(/\bCREATE INDEX\b/g, 'CREATE INDEX IF NOT EXISTS');
      await db.execAsync(idempotent);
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
