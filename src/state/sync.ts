import type { SQLiteDatabase } from 'expo-sqlite';
import {
  leesLuistertijd,
  markeerLuistertijdVerstuurd,
  neemServerLuistertijdOver,
  onverstuurdeLuistertijd,
  telLuistertijd,
  wisLuistertijd,
  zetOudeLuistertijdOver,
} from '@/db/luistertijd';
import {
  leesStappen,
  markeerVerstuurd,
  neemServerStappenOver,
  onverstuurdeStappen,
  telStappen,
  wisStappen,
  zetOudeStappenOver,
} from '@/db/stappen';
import {
  leesVoortgang,
  markeerVoortgangVerstuurd,
  neemServerVoortgangOver,
  onverstuurdeVoortgang,
  schrijfVoortgang,
  wisVoortgang,
  zetOudeVoortgangOver,
} from '@/db/voortgang';
import type { Child, State } from './AppState';
import { loadRemote, pushChanges, pushLuistertijd, pushSteps, pushVoortgang } from './database';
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
 * De stapjes, de luistertijd en de voortgang (met de stickers) staan apart, in de database op de
 * telefoon (SQLite, src/db/stappen.ts, luistertijd.ts en voortgang.ts). De app schrijft daarin en
 * van daaruit gaan ze naar Supabase. `days`, `totalSteps`, `listened`, `progress` en `stickers` in
 * `state` zijn een kopie daarvan voor de schermen; in de kopie in AsyncStorage staan ze niet.
 */
export class Sync {
  state: State;
  remote: State;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<boolean> = Promise.resolve(true);
  // Schrijfacties naar de database op de telefoon, achter elkaar. Versturen wacht hierop.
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
   * Zet de stapjes, luistertijd en voortgang uit de database op de telefoon in `state`. Een kopie van
   * een oudere versie van de app had ze nog in AsyncStorage; die worden eerst overgezet.
   */
  async loadLocal() {
    for (const c of this.state.children) {
      const sent = this.remote.children.find((r) => r.id === c.id);
      if (Object.keys(c.days).length) await zetOudeStappenOver(this.db, c.id, c.days, sent?.days ?? {});
      if (Object.keys(c.listened).length) await zetOudeLuistertijdOver(this.db, c.id, c.listened, sent?.listened ?? {});
      if (Object.keys(c.progress).length || c.stickers.length) {
        await zetOudeVoortgangOver(
          this.db,
          c.id,
          { progress: c.progress, stickers: c.stickers },
          { progress: sent?.progress ?? {}, stickers: sent?.stickers ?? [] },
        );
      }
    }
    this.state = await this.withLocal(this.state);
  }

  /** De app heeft nieuwe gegevens. Veranderde voortgang en nieuwe stickers gaan naar de database op de telefoon. */
  update(state: State) {
    if (this.stopped) return;
    const before = this.state;
    this.state = state;
    this.saveProgress(before, state);
    this.save();
    if (state !== this.remote) this.schedule(DELAY);
  }

  /** Nieuwe stapjes van de stappenteller. De app zet ze zelf ook in `state` (zie addSteps in AppState). */
  addSteps(kindId: string, datum: string, aantal: number) {
    if (this.stopped) return;
    this.write(() => telStappen(this.db, kindId, datum, aantal));
  }

  /** Nieuwe luistertijd. De app zet die zelf ook in `state` (zie addListened in AppState). */
  addListened(kindId: string, datum: string, seconden: number) {
    if (this.stopped) return;
    this.write(() => telLuistertijd(this.db, kindId, datum, seconden));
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
    this.write(() => this.wis([id]));
  }

  /** Wist de gegevens van de kinderen van deze ouder van het toestel, na uitloggen of account verwijderen. */
  async forgetLocal() {
    const ids = this.state.children.map((c) => c.id);
    this.write(() => this.wis(ids));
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
    const { state: server, stickerOp } = await loadRemote(this.accountId);
    if (this.stopped || this.state !== before) return null;
    // De gegevens van de server in de database op de telefoon zetten, en de schermen die laten zien.
    await this.writes;
    for (const c of server.children) {
      await neemServerStappenOver(this.db, c.id, c.days);
      await neemServerLuistertijdOver(this.db, c.id, c.listened);
      await neemServerVoortgangOver(this.db, c.id, c.progress, stickerOp[c.id] ?? {});
    }
    const gone = before.children.filter((c) => !server.children.some((s) => s.id === c.id)).map((c) => c.id);
    if (gone.length) await this.wis(gone);
    const merged = await this.withLocal(server);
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
      await this.pushLocal(next);
    } catch {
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

  /** Stuurt de stapjes, luistertijd en voortgang uit de database op de telefoon die nog niet in Supabase staan. */
  private async pushLocal(state: State) {
    await this.writes;
    // Alleen van kinderen van deze ouder; van een verwijderd kind weigert Supabase ze.
    const ids = new Set(state.children.map((c) => c.id));

    const stappen = (await onverstuurdeStappen(this.db)).filter((r) => ids.has(r.kind_id));
    if (stappen.length) {
      await pushSteps(stappen);
      await markeerVerstuurd(this.db, stappen);
    }

    const luisteren = (await onverstuurdeLuistertijd(this.db)).filter((r) => ids.has(r.kind_id));
    if (luisteren.length) {
      await pushLuistertijd(luisteren);
      await markeerLuistertijdVerstuurd(this.db, luisteren);
    }

    const voortgang = (await onverstuurdeVoortgang(this.db)).filter((r) => ids.has(r.kind_id));
    if (voortgang.length) await markeerVoortgangVerstuurd(this.db, await pushVoortgang(voortgang));
  }

  /** `state` met de stapjes, luistertijd en voortgang uit de database op de telefoon. */
  private async withLocal(state: State): Promise<State> {
    const ids = state.children.map((c) => c.id);
    const [stappen, luisteren, voortgang] = [await leesStappen(this.db, ids), await leesLuistertijd(this.db, ids), await leesVoortgang(this.db, ids)];
    return {
      parentName: state.parentName,
      children: state.children.map((c) => {
        const days = stappen.get(c.id) ?? {};
        const v = voortgang.get(c.id) ?? { progress: {}, stickers: [] };
        return {
          ...c,
          days,
          totalSteps: Object.values(days).reduce((sum, n) => sum + n, 0),
          listened: luisteren.get(c.id) ?? {},
          progress: v.progress,
          stickers: v.stickers,
        };
      }),
    };
  }

  /** Schrijft de voortgang van de verhalen die tussen `before` en `after` zijn veranderd naar de database op de telefoon. */
  private saveProgress(before: State, after: State) {
    const oud = new Map(before.children.map((c) => [c.id, c]));
    for (const c of after.children) {
      const o = oud.get(c.id);
      if (o === c || (o && o.progress === c.progress && o.stickers === c.stickers)) continue;
      for (const boek of new Set([...Object.keys(c.progress), ...c.stickers])) {
        const p = c.progress[boek] ?? { chapter: 0, bank: 0, done: false };
        const q = o?.progress[boek];
        const sticker = c.stickers.includes(boek);
        const zelfde = !!q && q.chapter === p.chapter && q.bank === p.bank && q.done === p.done;
        if (zelfde && sticker === !!o?.stickers.includes(boek)) continue;
        this.write(() => schrijfVoortgang(this.db, c.id, boek, p, sticker));
      }
    }
  }

  private wis(ids: string[]) {
    return wisStappen(this.db, ids)
      .then(() => wisLuistertijd(this.db, ids))
      .then(() => wisVoortgang(this.db, ids));
  }

  private write(task: () => Promise<void>) {
    this.writes = this.writes.then(task).catch((e: unknown) => console.warn('[database op de telefoon]', e));
  }

  private save() {
    if (!this.stopped) saveCache(this.accountId, { state: withoutLocal(this.state), remote: withoutLocal(this.remote) }).catch(() => {});
  }
}

// De stapjes, luistertijd en voortgang staan in de database op de telefoon, niet in de kopie in AsyncStorage.
const withoutLocal = (state: State): State => ({
  ...state,
  children: state.children.map((c) => ({ ...c, days: {}, totalSteps: 0, listened: {}, progress: {}, stickers: [] })),
});
