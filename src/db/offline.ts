import type { SQLiteDatabase } from 'expo-sqlite';
import { stories } from '@/data/stories';
import type { State } from '@/state/AppState';

const placeholders = (count: number) => Array.from({ length: count }, () => '?').join(', ');

/** Keeps the relational SQLite cache in step with the complete state snapshot. */
export async function persistOfflineState(db: SQLiteDatabase, parentId: string, state: State) {
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO local_parents (id, name, created_at) VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name`,
      parentId,
      state.parentName ?? '',
      now,
    );

    for (const story of stories) {
      await db.runAsync(
        `INSERT INTO local_audiobooks (
           id, code, title, description, cover_image_path, storage_path, duration_seconds, file_size_bytes, cached_at
         ) VALUES (?, ?, ?, NULL, ?, ?, 0, 0, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           cover_image_path = excluded.cover_image_path,
           cached_at = excluded.cached_at`,
        story.id,
        story.id,
        story.title,
        story.cover,
        `stories/${story.id}`,
        now,
      );
    }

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

      for (const [code, progress] of Object.entries(child.progress)) {
        if (!stories.some((story) => story.id === code)) continue;
        await db.runAsync(
          `INSERT INTO local_audiobook_progress (
             child_id, audiobook_id, progress_seconds, completed, last_listened_at, updated_at, chapter_index, saved_steps
           ) VALUES (?, ?, 0, ?, NULL, ?, ?, ?)
           ON CONFLICT(child_id, audiobook_id) DO UPDATE SET
             completed = excluded.completed,
             updated_at = excluded.updated_at,
             chapter_index = excluded.chapter_index,
             saved_steps = excluded.saved_steps`,
          localChildId,
          code,
          progress.done ? 1 : 0,
          now,
          progress.chapter,
          progress.bank,
        );
      }

      for (const [date, seconds] of Object.entries(child.listened)) {
        await db.runAsync(
          `INSERT INTO local_child_listening_days (child_id, date, seconds) VALUES (?, ?, ?)
           ON CONFLICT(child_id, date) DO UPDATE SET seconds = excluded.seconds`,
          localChildId,
          date,
          seconds,
        );
      }

      for (const code of child.seenUnlocks) {
        if (!stories.some((story) => story.id === code)) continue;
        await db.runAsync(
          `INSERT INTO local_child_audiobook_unlocks (child_id, audiobook_id, seen_at)
           VALUES (?, ?, ?) ON CONFLICT(child_id, audiobook_id) DO NOTHING`,
          localChildId,
          code,
          now,
        );
      }

      for (const code of child.stickers) {
        const story = stories.find((item) => item.id === code);
        if (!story) continue;
        await db.runAsync(
          `INSERT INTO local_rewards (id, name, reward_type, sticker_asset_key)
           VALUES (?, ?, 'sticker', ?)
           ON CONFLICT(id) DO UPDATE SET name = excluded.name, sticker_asset_key = excluded.sticker_asset_key`,
          code,
          story.title,
          story.sticker,
        );
        await db.runAsync(
          `INSERT OR IGNORE INTO local_child_rewards (child_id, reward_id, unlocked_at, sync_status)
           VALUES (?, ?, ?, 'synced')`,
          localChildId,
          code,
          now,
        );
      }
    }
  });
}
