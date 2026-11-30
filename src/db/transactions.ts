import type { SQLiteDatabase } from 'expo-sqlite';

const queues = new WeakMap<SQLiteDatabase, Promise<void>>();

export function withSerializedTransaction<T>(db: SQLiteDatabase, task: () => Promise<T>): Promise<T> {
  const transaction = (queues.get(db) ?? Promise.resolve()).then(async () => {
    let result!: T;
    await db.withTransactionAsync(async () => {
      result = await task();
    });
    return result;
  });
  queues.set(
    db,
    transaction.then(
      () => undefined,
      () => undefined,
    ),
  );
  return transaction;
}
