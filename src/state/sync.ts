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
import {
  clearPlaybackPositions,
  getPlaybackPositions,
  markPlaybackPositionsSynced,
  mergePlaybackPositions,
  savePlaybackPosition as saveLocalPlaybackPosition,
} from '@/db/audiobookStore';
import type { PlaybackPositionDTO } from './dto';
import type { State } from './AppState';
import { checkBackendOnline, loadRemote, pushChanges, syncPlayback as syncRemotePlayback } from './database';
import { Cache, saveCache } from './storage';

// Wijzigingen worden een paar seconden verzameld en dan in één keer verstuurd. Zo gaat niet
// elk stapje apart naar de database terwijl het kind loopt.
const DELAY = 3000;
// Lukt versturen niet (geen internet), dan wordt het na een halve minuut opnieuw geprobeerd.
const RETRY = 30000;
const PLAYBACK_DELAY = 10000;

type PendingSnapshot = {
  base: State;
  state: State;
  steps: Awaited<ReturnType<typeof onverstuurdeStappen>>;
  listening: Awaited<ReturnType<typeof onverstuurdeLuistertijd>>;
  progress: Awaited<ReturnType<typeof onverstuurdeVoortgang>>;
};

/**
 * Houdt de gegevens van één ouder gelijk met de database. `state` is wat de app laat zien,
 * `remote` wat de database al heeft. Beide worden ook op het toestel bewaard (zie storage.ts),
 * zodat wijzigingen zonder internet niet verloren gaan.
 *
 * De stapjes staan ook apart in SQLite (src/db/stappen.ts), waar de stappenteller ze bijwerkt.
 * De complete state-DTO, inclusief die dagtotalen, gaat via de NestJS API naar de backend.
 * De SQLite-cache bewaart de overige state en de laatste bekende remote snapshot.
 */
export class Sync {
  state: State;
  remote: State;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private playbackTimer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<boolean> = Promise.resolve(true);
  // Schrijfacties naar de database op de telefoon, achter elkaar. Versturen wacht hierop.
  private writes: Promise<void> = Promise.resolve();
  private stopped = false;
  private pendingSnapshot: PendingSnapshot | null = null;
  private pendingPlayback: PlaybackPositionDTO[] | null = null;

  constructor(
    readonly accountId: string,
    cache: Cache,
    private readonly db: SQLiteDatabase,
    private readonly onMergedState?: (state: State) => void,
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

  /** Een kind dat net uit de database is verwijderd. */
  removedChild(id: string) {
    this.pendingPlayback = this.pendingPlayback?.filter((position) => position.childId !== id) ?? null;
    this.save();
    this.write(async () => {
      await this.wis([id]);
      await clearPlaybackPositions(this.db, [id]);
    });
  }

  /** Wist de gegevens van de kinderen van deze ouder van het toestel, na uitloggen of account verwijderen. */
  async forgetLocal() {
    const ids = this.state.children.map((c) => c.id);
    this.write(async () => {
      await this.wis(ids);
      await clearPlaybackPositions(this.db, ids);
    });
    await this.writes;
  }

  /** Slaat de positie in het complete audioboek lokaal op en plant een gebundelde sync. */
  updatePlaybackPosition(childId: string, bookCode: string, positionSeconds: number) {
    if (this.stopped || positionSeconds < 0) return;
    if (this.pendingPlayback?.length === 0) this.pendingPlayback = null;
    this.write(() => saveLocalPlaybackPosition(this.db, childId, bookCode, positionSeconds));
    this.schedulePlayback(PLAYBACK_DELAY);
  }

  /** Verstuurt meteen wat nog niet in de database staat. Geeft true als alles er nu in staat. */
  flush(): Promise<boolean> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.playbackTimer) clearTimeout(this.playbackTimer);
    this.playbackTimer = null;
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
    if (!(await checkBackendOnline())) return null;
    if (!(await this.flush())) return null;
    const before = this.state;
    const server = await loadRemote();
    if (this.stopped || this.state !== before) return null;
    // De gegevens van de server in de database op de telefoon zetten, en de schermen die laten zien.
    await this.writes;
    for (const c of server.children) {
      await neemServerStappenOver(this.db, c.id, c.days);
      await neemServerLuistertijdOver(this.db, c.id, c.listened);
      await neemServerVoortgangOver(this.db, c.id, c.progress, {});
    }
    const gone = before.children.filter((c) => !server.children.some((s) => s.id === c.id)).map((c) => c.id);
    if (gone.length) {
      await this.wis(gone);
      await clearPlaybackPositions(this.db, gone);
      this.pendingPlayback = this.pendingPlayback?.filter((position) => !gone.includes(position.childId)) ?? null;
    }
    const merged = await this.withLocal(server);
    if (this.stopped || this.state !== before) return null;
    await this.syncPlaybackPositions(merged.children.map((child) => child.id));
    if (this.stopped || this.state !== before) return null;
    this.state = this.remote = merged;
    this.save();
    return merged;
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.playbackTimer) clearTimeout(this.playbackTimer);
    this.timer = null;
    this.playbackTimer = null;
  }

  private schedule(delay: number) {
    if (this.timer || this.stopped) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, delay);
  }

  private schedulePlayback(delay: number) {
    if (this.playbackTimer || this.stopped) return;
    this.playbackTimer = setTimeout(() => {
      this.playbackTimer = null;
      void this.flush();
    }, delay);
  }

  private async push(): Promise<boolean> {
    if (this.stopped) return false;
    try {
      await this.writes;
      if (!this.pendingSnapshot) {
        const next = this.state;
        const ids = new Set(next.children.map((c) => c.id));
        const steps = (await onverstuurdeStappen(this.db)).filter((r) => ids.has(r.kind_id));
        const listening = (await onverstuurdeLuistertijd(this.db)).filter((r) => ids.has(r.kind_id));
        const progress = (await onverstuurdeVoortgang(this.db)).filter((r) => ids.has(r.kind_id));
        if (next !== this.remote || steps.length > 0 || listening.length > 0 || progress.length > 0) {
          this.pendingSnapshot = { base: this.remote, state: next, steps, listening, progress };
        }
      }

      const snapshot = this.pendingSnapshot;
      if (snapshot) {
        const merged = await pushChanges(snapshot.base, snapshot.state);
        await markeerVerstuurd(this.db, snapshot.steps);
        await markeerLuistertijdVerstuurd(this.db, snapshot.listening);
        await markeerVoortgangVerstuurd(this.db, snapshot.progress);
        this.remote = await this.withLocal(merged);
        this.pendingSnapshot = null;
        if (this.state === snapshot.state) {
          this.state = this.remote;
          this.onMergedState?.(this.remote);
        }
        this.save();
      }

      const childIds = this.state.children.map((child) => child.id);
      if (!this.pendingPlayback) {
        const rows = await getPlaybackPositions(this.db, childIds, true);
        this.pendingPlayback = rows.map((row) => ({
          childId: row.child_id,
          bookCode: row.book_code,
          positionSeconds: row.position_seconds,
          updatedAt: row.updated_at,
        }));
      }
      const pendingPlayback = this.pendingPlayback;
      if (pendingPlayback?.length && childIds.length > 0) {
        const sent = pendingPlayback;
        const positions = await syncRemotePlayback(childIds, sent);
        await markPlaybackPositionsSynced(this.db, sent);
        await mergePlaybackPositions(this.db, positions);
        this.pendingPlayback = null;
      } else {
        this.pendingPlayback = null;
      }

      if (this.state !== this.remote) this.schedule(DELAY);
      const stillPending = await getPlaybackPositions(this.db, childIds, true);
      if (stillPending.length > 0) this.schedulePlayback(PLAYBACK_DELAY);
      return true;
    } catch (e) {
      console.warn('[sync] Remote sync failed; local changes are retained for retry.', e);
      this.schedule(RETRY);
      return false;
    }
  }

  private async syncPlaybackPositions(childIds: string[]) {
    if (childIds.length === 0) return;
    const rows = await getPlaybackPositions(this.db, childIds);
    const sent = rows.map((row) => ({
      childId: row.child_id,
      bookCode: row.book_code,
      positionSeconds: row.position_seconds,
      updatedAt: row.updated_at,
    }));
    const remote = await syncRemotePlayback(childIds, sent);
    await markPlaybackPositionsSynced(this.db, sent);
    await mergePlaybackPositions(this.db, remote);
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
          stickers: [...new Set([...c.stickers, ...v.stickers])],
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
    if (!this.stopped) {
      saveCache(
        this.db,
        this.accountId,
        { state: withoutDays(this.state), remote: withoutDays(this.remote) },
        this.state,
      ).catch((e: unknown) => console.warn('[sync] Could not save the local cache.', e));
    }
  }
}

// Stapdagen worden apart in SQLite bewaard; de overige gegevens blijven onderdeel van de snapshot.
const withoutDays = (state: State): State => ({
  ...state,
  children: state.children.map((c) => ({ ...c, days: {}, totalSteps: 0 })),
});
