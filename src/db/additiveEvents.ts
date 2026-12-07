import type { SQLiteDatabase } from 'expo-sqlite';
import { withSerializedTransaction } from './transactions';

export type AdditiveMetric = 'steps' | 'listeningSeconds';

export type LocalAdditiveEvent = {
  eventId: string;
  childId: string;
  date: string;
  delta: number;
  metric: AdditiveMetric;
};

type EventRow = {
  event_id: string;
  child_id: string;
  event_date: string;
  delta: number;
  metric: AdditiveMetric;
};

type LegacyTotalRow = {
  child_id: string;
  date: string;
  total: number;
  sent: number;
};

const placeholders = (count: number) => Array.from({ length: count }, () => '?').join(', ');

export async function nieuwLokaalId(db: SQLiteDatabase): Promise<string> {
  const row = await db.getFirstAsync<{ id: string }>(
    `SELECT lower(hex(randomblob(4))) || '-' ||
            lower(hex(randomblob(2))) || '-' ||
            lower(hex(randomblob(2))) || '-' ||
            lower(hex(randomblob(2))) || '-' ||
            lower(hex(randomblob(6))) AS id`,
  );
  if (!row?.id) throw new Error('SQLite kon geen lokaal id genereren.');
  return row.id;
}

export async function enqueueAdditiveEvent(
  db: SQLiteDatabase,
  childId: string,
  date: string,
  delta: number,
  metric: AdditiveMetric,
  updateLocalTotal: () => Promise<void>,
) {
  if (!Number.isSafeInteger(delta) || delta <= 0 || delta > 2_147_483_647) {
    throw new Error('Een synchronisatie-event moet een positief geheel getal zijn.');
  }
  const eventId = await nieuwLokaalId(db);
  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      'INSERT INTO pending_additive_events (event_id, child_id, event_date, metric, delta) VALUES (?, ?, ?, ?, ?)',
      eventId,
      childId,
      date,
      metric,
      delta,
    );
    await updateLocalTotal();
  });
}

/** Converts unsent totals from older app versions into durable events exactly once. */
export async function queueLegacyAdditiveChanges(db: SQLiteDatabase) {
  await withSerializedTransaction(db, async () => {
    await queueLegacyMetric(db, 'steps', 'stappen', 'aantal');
    await queueLegacyMetric(db, 'listeningSeconds', 'luistertijd', 'seconden');
  });
}

async function queueLegacyMetric(
  db: SQLiteDatabase,
  metric: AdditiveMetric,
  table: 'stappen' | 'luistertijd',
  totalColumn: 'aantal' | 'seconden',
) {
  const rows = await db.getAllAsync<LegacyTotalRow>(
    `SELECT kind_id AS child_id, datum AS date, ${totalColumn} AS total, verstuurd AS sent
       FROM ${table} WHERE ${totalColumn} > verstuurd`,
  );
  for (const row of rows) {
    const pending = await db.getFirstAsync<{ delta: number }>(
      `SELECT COALESCE(SUM(delta), 0) AS delta
         FROM pending_additive_events
        WHERE child_id = ? AND event_date = ? AND metric = ?`,
      row.child_id,
      row.date,
      metric,
    );
    let remaining = Math.max(0, row.total - row.sent - (pending?.delta ?? 0));
    while (remaining > 0) {
      const delta = Math.min(remaining, 2_147_483_647);
      await db.runAsync(
        'INSERT INTO pending_additive_events (event_id, child_id, event_date, metric, delta) VALUES (?, ?, ?, ?, ?)',
        await nieuwLokaalId(db),
        row.child_id,
        row.date,
        metric,
        delta,
      );
      remaining -= delta;
    }
  }
}

export async function pendingAdditiveEvents(db: SQLiteDatabase, childIds: string[]): Promise<LocalAdditiveEvent[]> {
  if (childIds.length === 0) return [];
  const rows = await db.getAllAsync<EventRow>(
    `SELECT event_id, child_id, event_date, delta, metric
       FROM pending_additive_events
      WHERE child_id IN (${placeholders(childIds.length)})
      ORDER BY rowid`,
    childIds,
  );
  return rows.map((row) => ({
    eventId: row.event_id,
    childId: row.child_id,
    date: row.event_date,
    delta: row.delta,
    metric: row.metric,
  }));
}

export async function acknowledgeAdditiveEvents(db: SQLiteDatabase, eventIds: string[]) {
  if (eventIds.length === 0) return;
  await withSerializedTransaction(db, async () => {
    const rows = await db.getAllAsync<EventRow>(
      `SELECT event_id, child_id, event_date, delta, metric
         FROM pending_additive_events WHERE event_id IN (${placeholders(eventIds.length)})`,
      eventIds,
    );
    await db.runAsync(
      `DELETE FROM pending_additive_events WHERE event_id IN (${placeholders(eventIds.length)})`,
      eventIds,
    );
    const acceptedByDay = new Map<string, EventRow>();
    for (const row of rows) {
      const key = `${row.metric}:${row.child_id}:${row.event_date}`;
      const group = acceptedByDay.get(key);
      if (group) group.delta += row.delta;
      else acceptedByDay.set(key, { ...row });
    }
    for (const row of acceptedByDay.values()) {
      const table = row.metric === 'steps' ? 'stappen' : 'luistertijd';
      await db.runAsync(
        `UPDATE ${table} SET verstuurd = verstuurd + ? WHERE kind_id = ? AND datum = ?`,
        row.delta,
        row.child_id,
        row.event_date,
      );
    }
  });
}

export async function applyServerAdditiveTotals(
  db: SQLiteDatabase,
  childId: string,
  days: Record<string, number> | undefined,
  listened: Record<string, number> | undefined,
) {
  if (days) await applyServerMetric(db, childId, 'steps', days);
  if (listened) await applyServerMetric(db, childId, 'listeningSeconds', listened);
}

async function applyServerMetric(
  db: SQLiteDatabase,
  childId: string,
  metric: AdditiveMetric,
  totals: Record<string, number>,
) {
  const table = metric === 'steps' ? 'stappen' : 'luistertijd';
  const totalColumn = metric === 'steps' ? 'aantal' : 'seconden';
  for (const [date, total] of Object.entries(totals)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isSafeInteger(total) || total < 0) {
      throw new Error('De backend gaf ongeldige dagtotalen voor de synchronisatie terug.');
    }
  }
  await withSerializedTransaction(db, async () => {
    const pendingRows = await db.getAllAsync<{ event_date: string; delta: number }>(
      `SELECT event_date, SUM(delta) AS delta FROM pending_additive_events
        WHERE child_id = ? AND metric = ? GROUP BY event_date`,
      childId,
      metric,
    );
    const pending = new Map(pendingRows.map((row) => [row.event_date, row.delta]));
    const dates = new Set([...Object.keys(totals), ...pending.keys()]);
    await db.runAsync(`DELETE FROM ${table} WHERE kind_id = ?`, childId);
    for (const date of dates) {
      const serverTotal = totals[date] ?? 0;
      const sent = pending.get(date) ?? 0;
      const total = serverTotal + sent;
      if (total === 0) continue;
      await db.runAsync(
        `INSERT INTO ${table} (kind_id, datum, ${totalColumn}, verstuurd) VALUES (?, ?, ?, ?)`,
        childId,
        date,
        total,
        serverTotal,
      );
    }
  });
}

export async function clearAdditiveEvents(db: SQLiteDatabase, childIds: string[]) {
  if (childIds.length === 0) return;
  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      `DELETE FROM pending_additive_events WHERE child_id IN (${placeholders(childIds.length)})`,
      childIds,
    );
  });
}
