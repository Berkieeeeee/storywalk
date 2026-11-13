import type { Child, State } from './AppState';
import { loadRemote, pushChanges } from './database';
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
 */
export class Sync {
  state: State;
  remote: State;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<boolean> = Promise.resolve(true);
  private stopped = false;

  constructor(
    readonly accountId: string,
    cache: Cache,
  ) {
    this.state = cache.state;
    this.remote = cache.remote;
  }

  /** De app heeft nieuwe gegevens. */
  update(state: State) {
    if (this.stopped) return;
    this.state = state;
    this.save();
    if (state !== this.remote) this.schedule(DELAY);
  }

  /** Een kind dat net in de database is aangemaakt. `asStored` is hoe het daar nu staat. */
  addedChild(asStored: Child) {
    this.remote = { ...this.remote, children: [...this.remote.children, asStored] };
    this.save();
  }

  /** Een kind dat net uit de database is verwijderd. */
  removedChild(id: string) {
    this.remote = { ...this.remote, children: this.remote.children.filter((c) => c.id !== id) };
    this.save();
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
    const server = await loadRemote(this.accountId);
    if (this.stopped || this.state !== before) return null;
    this.state = this.remote = server;
    this.save();
    return server;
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
    if (next === this.remote) return true;
    try {
      await pushChanges(this.remote, next);
    } catch {
      this.schedule(RETRY);
      return false;
    }
    this.remote = next;
    this.save();
    if (this.state !== next) this.schedule(DELAY);
    return true;
  }

  private save() {
    if (!this.stopped) saveCache(this.accountId, { state: this.state, remote: this.remote }).catch(() => {});
  }
}
