import type { SQLiteDatabase } from 'expo-sqlite';
import {
  additiveOutbox,
  leesStappen,
  markAdditiveEventsSynced,
  neemServerStappenOver,
  queueListeningSeconds,
  telStappen,
  wisStappen,
  zetOudeStappenOver,
} from '@/db/stappen';
import type { State } from './AppState';
import { loadRemote, pushAdditiveEvents, pushChanges } from './database';
import { Cache, saveCache } from './storage';

// Wijzigingen worden een paar seconden verzameld en dan in één keer verstuurd. Zo gaat niet
// elk stapje apart naar de database terwijl het kind loopt.
const DELAY = 3000;
// Lukt versturen niet (geen internet), dan wordt het na een halve minuut opnieuw geprobeerd.
const RETRY = 30000;

/**
 * Houdt de gegevens van één ouder gelijk met de database. `state` is wat de app laat zien,
 * `remote` wat de database al heeft. Beide worden ook op het toestel bewaard (zie storage.ts),
 * zodat wijzigingen zonder internet niet verloren gaan.
 *
 * De stapjes staan apart, in de database op de telefoon (SQLite, src/db/stappen.ts): de
 * stappenteller schrijft daarin en van daaruit gaan ze naar de backend. `days` en `totalSteps` in
 * `state` zijn een kopie daarvan voor de schermen; in de kopie in AsyncStorage staan ze niet.
 */
export class Sync {
  state: State;
  remote: State;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<boolean> = Promise.resolve(true);
  // Schrijfacties naar de stappentabel, achter elkaar. Versturen wacht hierop.
  private writes: Promise<void> = Promise.resolve();
  private stopped = false;

  constructor(
    readonly accountId: string,
    cache: Cache,
    private readonly db: SQLiteDatabase,
  ) {
    this.state = cache.state;
    this.remote = cache.remote;
  }

  /**
   * Zet de stapjes uit de database op de telefoon in `state`. Een kopie van een oudere versie van
   * de app had de stapjes nog in AsyncStorage; die worden eerst overgezet.
   */
  async loadSteps() {
    for (const c of this.state.children) {
      if (Object.keys(c.days).length === 0) continue;
      const sent = this.remote.children.find((r) => r.id === c.id)?.days ?? {};
      await zetOudeStappenOver(this.db, c.id, c.days, sent);
    }
    this.state = await this.withSteps(this.state);
  }

  /** De app heeft nieuwe gegevens. */
  update(state: State) {
    if (this.stopped) return;
    this.state = state;
    this.save();
    if (state !== this.remote) this.schedule(DELAY);
  }

  /** Nieuwe stapjes van de stappenteller. De app zet ze zelf ook in `state` (zie addSteps in AppState). */
  addSteps(kindId: string, datum: string, aantal: number) {
    if (this.stopped) return;
    this.write(() => telStappen(this.db, kindId, datum, aantal));
  }

  addListeningSeconds(kindId: string, datum: string, seconds: number) {
    if (this.stopped) return;
    this.write(() => queueListeningSeconds(this.db, kindId, datum, seconds));
  }

  /** Een kind dat net uit de database is verwijderd. */
  removedChild(id: string) {
    this.write(() => wisStappen(this.db, [id]));
  }

  /** Wist de stapjes van de kinderen van deze ouder van het toestel, na uitloggen of account verwijderen. */
  async forgetSteps() {
    const ids = this.state.children.map((c) => c.id);
    this.write(() => wisStappen(this.db, ids));
    await this.writes;
  }

  /** Verstuurt meteen wat nog niet in de database staat. Geeft true als alles er nu in staat. */
  flush(): Promise<boolean> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    // Achter elkaar, nooit twee keer tegelijk.
    this.queue = this.queue.then(() => this.push());
    return this.queue;
  }

  /**
   * Haalt de nieuwste gegevens uit de database, bijvoorbeeld van een ander toestel.
   * Eerst gaan de eigen wijzigingen erheen. Geeft null als dat niet lukt of als de app
   * intussen iets heeft veranderd; dan blijft alles zoals het is.
   */
  async refresh(): Promise<State | null> {
    if (!(await this.flush())) return null;
    const before = this.state;
    const server = await loadRemote(this.accountId, this.state.parentName);
    if (this.stopped || this.state !== before) return null;
    // De stapjes van de server in de database op de telefoon zetten, en de schermen die laten zien.
    await this.writes;
    for (const c of server.children) await neemServerStappenOver(this.db, c.id, c.days);
    const gone = before.children.filter((c) => !server.children.some((s) => s.id === c.id)).map((c) => c.id);
    if (gone.length) await wisStappen(this.db, gone);
    const merged = await this.withSteps(server);
    if (this.stopped || this.state !== before) return null;
    this.state = this.remote = merged;
    this.save();
    return merged;
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(delay: number) {
    if (this.timer || this.stopped) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, delay);
  }

  private async push(): Promise<boolean> {
    if (this.stopped) return false;
    const next = this.state;
    try {
      if (next !== this.remote) await pushChanges(this.remote, next);
      await this.pushSteps(next);
    } catch (error) {
      console.warn('[sync]', error);
      this.schedule(RETRY);
      return false;
    }
    if (this.remote !== next) {
      this.remote = next;
      this.save();
    }
    if (this.state !== next) this.schedule(DELAY);
    return true;
  }

  /** Stuurt stap- en luistertijdevents uit de lokale outbox naar de backend. */
  private async pushSteps(state: State) {
    await this.writes;
    // Alleen events van kinderen die nog bij dit account horen.
    const ids = new Set(state.children.map((c) => c.id));
    const rows = (await additiveOutbox(this.db)).filter((r) => ids.has(r.kind_id));
    for (let from = 0; from < rows.length; from += 500) {
      const batch = rows.slice(from, from + 500);
      const accepted = await pushAdditiveEvents(batch);
      await markAdditiveEventsSynced(this.db, accepted);
    }
  }

  /** `state` met de stapjes uit de database op de telefoon. */
  private async withSteps(state: State): Promise<State> {
    const perKind = await leesStappen(this.db, state.children.map((c) => c.id));
    return {
      ...state,
      children: state.children.map((c) => {
        const days = perKind.get(c.id) ?? {};
        return { ...c, days, totalSteps: Object.values(days).reduce((sum, n) => sum + n, 0) };
      }),
    };
  }

  private write(task: () => Promise<void>) {
    this.writes = this.writes
      .catch(() => undefined)
      .then(task)
      .catch((error: unknown) => {
        console.warn('[sync-opslag]', error);
        throw error;
      });
  }

  private save() {
    if (!this.stopped) saveCache(this.accountId, { state: withoutDays(this.state), remote: withoutDays(this.remote) }).catch(() => {});
  }
}

// De stapjes staan in de database op de telefoon, niet in de kopie in AsyncStorage.
const withoutDays = (state: State): State => ({ ...state, children: state.children.map((c) => ({ ...c, days: {}, totalSteps: 0 })) });
