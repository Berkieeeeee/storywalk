import type { SQLiteDatabase } from 'expo-sqlite';
import type { State } from '@/state/AppState';

const placeholders = (count: number) => Array.from({ length: count }, () => '?').join(', ');

/** Keeps the relational SQLite cache in step with the complete state snapshot. */
export async function persistOfflineState(db: SQLiteDatabase, parentId: string, state: State) {
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO local_parents (id, name, created_at) VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name`,
    parentId,
    state.parentName ?? '',
    now,
  );

  const childIds = state.children.map((child) => `${parentId}:${child.id}`);
  if (childIds.length === 0) {
    await db.runAsync('DELETE FROM local_children WHERE parent_id = ?', parentId);
  } else {
    await db.runAsync(
      `DELETE FROM local_children WHERE parent_id = ? AND id NOT IN (${placeholders(childIds.length)})`,
      parentId,
      ...childIds,
    );
  }

  for (const child of state.children) {
    const localChildId = `${parentId}:${child.id}`;
    await db.runAsync(
      `INSERT INTO local_children (
           id, parent_id, name, total_steps, avatar, daily_goal, balance_tasks, fast_tasks, active_audiobook_code, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           parent_id = excluded.parent_id,
           name = excluded.name,
           total_steps = excluded.total_steps,
           avatar = excluded.avatar,
           daily_goal = excluded.daily_goal,
           balance_tasks = excluded.balance_tasks,
           fast_tasks = excluded.fast_tasks,
           active_audiobook_code = excluded.active_audiobook_code`,
        localChildId,
        parentId,
        child.name,
        child.totalSteps,
        child.avatar,
        child.settings.dailyGoal,
        child.settings.balanceTasks ? 1 : 0,
        child.settings.fastTasks ? 1 : 0,
        child.activeStoryId,
      now,
    );

    for (const [date, seconds] of Object.entries(child.listened)) {
      await db.runAsync(
        `INSERT INTO local_child_listening_days (child_id, date, seconds) VALUES (?, ?, ?)
           ON CONFLICT(child_id, date) DO UPDATE SET seconds = excluded.seconds`,
        localChildId,
        date,
        seconds,
      );
    }
  }
}
