import type { SQLiteDatabase } from 'expo-sqlite';
import {
  additiveOutbox,
  leesStappen,
  markAdditiveEventsSynced,
  neemServerStappenOver,
  queueListeningSeconds,
  acknowledgeAdditiveEvents,
  clearAdditiveEvents,
  pendingAdditiveEvents,
  queueLegacyAdditiveChanges,
} from '@/db/additiveEvents';
import {
  leesLuistertijd,
  telLuistertijd,
  wisLuistertijd,
  zetOudeLuistertijdOver,
} from '@/db/luistertijd';
import {
  leesStappen,
  telStappen,
  wisStappen,
  zetOudeStappenOver,
} from '@/db/stappen';
import type { State } from './AppState';
import { loadRemote, pushAdditiveEvents, pushChanges } from './database';
import {
  leesVoortgang,
  markeerVoortgangVerstuurd,
  neemServerVoortgangOver,
  schrijfVoortgang,
  onverstuurdeVoortgang,
  wisVoortgang,
  zetOudeVoortgangOver,
} from '@/db/voortgang';
import {
  clearPlaybackPositions,
  getLocalAudiobookSelections,
  getPlaybackPositions,
  markPlaybackPositionsSynced,
  mergePlaybackPositions,
  savePlaybackPosition as saveLocalPlaybackPosition,
  type LocalPlaybackPosition,
} from '@/db/audiobookStore';
import type { State } from './AppState';
import {
  checkBackendOnline,
  decodeRemoteState,
  loadRemote,
  pushChanges,
  syncAdditiveEvents,
  syncPlayback as syncRemotePlayback,
} from './database';
import { Cache, saveCache } from './storage';

// Wijzigingen worden een paar seconden verzameld en dan in één keer verstuurd. Zo gaat niet
// elk stapje apart naar de database terwijl het kind loopt.
const DELAY = 3000;
// Lukt versturen niet (geen internet), dan wordt het na een halve minuut opnieuw geprobeerd.
const RETRY = 30000;
const PLAYBACK_DELAY = 10000;

/**
 * Houdt de gegevens van één ouder gelijk met de database. `state` is wat de app laat zien,
 * `remote` wat de database al heeft. Beide worden ook op het toestel bewaard (zie storage.ts),
 * zodat wijzigingen zonder internet niet verloren gaan.
 *
 * De stapjes staan apart, in de database op de telefoon (SQLite, src/db/stappen.ts): de
 * stappenteller schrijft daarin en van daaruit gaan ze naar de backend. `days` en `totalSteps` in
 * `state` zijn een kopie daarvan voor de schermen; in de kopie in AsyncStorage staan ze niet.
 * Additive totals live in SQLite and sync through a durable event outbox. Per-book completion is
 * synchronized with the account snapshot.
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
  private pendingPlayback: LocalPlaybackPosition[] | null = null;
  private hasRemoteSnapshot: boolean;

  constructor(
    readonly accountId: string,
    cache: Cache,
    private readonly db: SQLiteDatabase,
    private readonly onMergedState?: (state: State) => void,
    hasRemoteSnapshot = true,
  ) {
    this.state = cache.state;
    this.remote = cache.remote;
    this.hasRemoteSnapshot = hasRemoteSnapshot;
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

  /** The app state changed; persist the snapshot and schedule remote synchronization. */
  update(state: State) {
    if (this.stopped) return;
    const before = this.state;
    this.state = state;
    this.saveProgress(before, state);
    this.save();
    if (state !== this.remote) this.schedule(DELAY);
  }

  /** Nieuwe luistertijd. De app zet die zelf ook in `state` (zie addListened in AppState). */
  addListened(kindId: string, datum: string, seconden: number) {
    if (this.stopped || seconden <= 0) return;
    this.write(() => telLuistertijd(this.db, kindId, datum, seconden));
  }

  addListeningSeconds(kindId: string, datum: string, seconds: number) {
    if (this.stopped) return;
    this.write(() => queueListeningSeconds(this.db, kindId, datum, seconds));
  addSteps(kindId: string, datum: string, aantal: number) {
    if (this.stopped || aantal <= 0) return;
    this.write(() => telStappen(this.db, kindId, datum, aantal));
  }

  /** Een kind dat net uit de database is verwijderd. */
  removedChild(id: string) {
    this.write(() => wisStappen(this.db, [id]));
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
   * Met een bekende serverkopie gaan eigen wijzigingen eerst; bij een eerste synchronisatie wordt de server
   * eerst geladen. Geeft null als dat niet lukt of als de app intussen iets heeft veranderd.
   */
  async refresh(): Promise<State | null> {
    if (!(await checkBackendOnline())) return null;
    const hadRemoteSnapshot = this.hasRemoteSnapshot;
    // On a new device, the empty initial state is not a deletion baseline. Load the server first.
    if (hadRemoteSnapshot && !(await this.flush())) return null;
    const before = this.state;
    const server = await loadRemote(this.accountId, this.state.parentName);
    const server = await loadRemote(this.db);
    if (this.stopped || this.state !== before) return null;
    // De gegevens van de server in de database op de telefoon zetten, en de schermen die laten zien.
    await this.writes;
    for (const c of server.children) {
      await neemServerVoortgangOver(this.db, c.id, c.progress, {});
    }
    const serverIds = new Set(server.children.map((child) => child.id));
    const localOnly = hadRemoteSnapshot ? [] : before.children.filter((child) => !serverIds.has(child.id));
    const gone = hadRemoteSnapshot ? before.children.filter((c) => !serverIds.has(c.id)).map((c) => c.id) : [];
    if (gone.length) {
      await this.wis(gone);
      await clearPlaybackPositions(this.db, gone);
      this.pendingPlayback = this.pendingPlayback?.filter((position) => !gone.includes(position.childId)) ?? null;
    }
    const remote = await this.withLocal(server);
    const merged = localOnly.length ? { ...remote, children: [...remote.children, ...localOnly] } : remote;
    if (this.stopped || this.state !== before) return null;
    await this.syncPlaybackPositions(remote.children.map((child) => child.id));
    if (this.stopped || this.state !== before) return null;
    this.state = merged;
    this.remote = remote;
    this.hasRemoteSnapshot = true;
    this.save();
    if (!sameReplaceableState(merged, remote)) this.schedule(DELAY);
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
      if (next !== this.remote) await pushChanges(this.remote, next);
      await this.pushSteps(next);
    } catch (error) {
      console.warn('[sync]', error);
      if (!this.hasRemoteSnapshot) {
        const loaded = await this.refresh();
        if (loaded) this.onMergedState?.(loaded);
        if (!this.hasRemoteSnapshot) {
          this.schedule(RETRY);
          return false;
        }
      }
      await this.writes;
      await queueLegacyAdditiveChanges(this.db);
      const progressRows = await onverstuurdeVoortgang(this.db);
      const localProgressRows = progressRows.filter((row) => row.boek.startsWith('local-'));
      if (localProgressRows.length > 0) await markeerVoortgangVerstuurd(this.db, localProgressRows);
      const remoteProgressRows = progressRows.filter((row) => !row.boek.startsWith('local-'));

      const previousRemote = this.remote;
      let server = await loadRemote(this.db);
      for (const child of server.children) {
        await neemServerVoortgangOver(this.db, child.id, child.progress, {});
      }
      await this.writes;
      server = await this.withLocal(server);
      this.state = await this.withLocal(this.state);
      const serverIds = new Set(server.children.map((child) => child.id));
      const previousIds = new Set(previousRemote.children.map((child) => child.id));
      const deletedRemotely = previousRemote.children
        .filter((child) => !serverIds.has(child.id))
        .map((child) => child.id);
      if (deletedRemotely.length > 0) {
        await this.wis(deletedRemotely);
        await clearPlaybackPositions(this.db, deletedRemotely);
        this.pendingPlayback =
          this.pendingPlayback?.filter((position) => !deletedRemotely.includes(position.childId)) ?? null;
        this.state = {
          ...this.state,
          children: this.state.children.filter((child) => !deletedRemotely.includes(child.id)),
        };
        this.onMergedState?.(this.state);
      }
      const newChildren = this.state.children.filter((child) => !serverIds.has(child.id) && !previousIds.has(child.id));
      if (newChildren.length > 0) {
        const seedState = { ...server, children: [...server.children, ...newChildren] };
        const seeded = await pushChanges(this.db, server, seedState);
        server = await this.withLocal(seeded);
        this.remote = server;
        this.state = await this.withLocal(this.state);
      }

      const events = await pendingAdditiveEvents(this.db, server.children.map((child) => child.id));
      if (events.length > 0) {
        const result = await syncAdditiveEvents(events);
        await acknowledgeAdditiveEvents(this.db, result.acceptedEventIds);
        const eventState = await decodeRemoteState(this.db, result.state);
        server = await this.withLocal(eventState);
        this.remote = server;
        this.state = await this.withLocal(this.state);
        this.onMergedState?.(this.state);
        if (result.acceptedEventIds.length !== events.length) {
          this.schedule(RETRY);
          return false;
        }
      }

      const next = this.state;
      if (remoteProgressRows.length > 0 || !sameReplaceableState(next, server)) {
        const merged = await pushChanges(this.db, server, next);
        await markeerVoortgangVerstuurd(this.db, remoteProgressRows);
        this.remote = await this.withLocal(merged);
        if (this.state === next) {
          this.state = await this.withLocal(merged);
          this.onMergedState?.(this.state);
        } else {
          this.state = await this.withLocal(this.state);
        }
      } else {
        this.remote = server;
      }
      this.save();

      const childIds = this.state.children.map((child) => child.id);
      const rows = await getPlaybackPositions(this.db, childIds, true);
      this.pendingPlayback = rows.map((row) => ({
        childId: row.child_id,
        bookCode: row.book_code,
        positionSeconds: row.position_seconds,
        updatedAt: row.updated_at,
      }));
      const pendingPlayback = this.pendingPlayback;
      if (pendingPlayback?.length && childIds.length > 0) {
        const sent = pendingPlayback;
        const positions = await syncRemotePlayback(this.db, childIds, sent);
        await markPlaybackPositionsSynced(this.db, sent);
        await mergePlaybackPositions(this.db, positions);
        this.pendingPlayback = null;
      } else {
        this.pendingPlayback = null;
      }

      const beforeLatestLoad = this.state;
      const latest = await loadRemote(this.db);
      this.remote = await this.withLocal(latest);
      if (this.state === beforeLatestLoad) {
        this.state = this.remote;
        this.onMergedState?.(this.remote);
      } else {
        this.state = await this.withLocal(this.state);
        this.schedule(DELAY);
      }
      const stillPending = await getPlaybackPositions(this.db, childIds, true);
      if (stillPending.length > 0) this.schedulePlayback(PLAYBACK_DELAY);
      if ((await pendingAdditiveEvents(this.db, childIds)).length > 0) this.schedule(RETRY);
      this.save();
      return true;
    } catch (e) {
      console.warn('[sync] Remote sync failed; local changes are retained for retry.', e);
      this.schedule(RETRY);
      return false;
    }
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
  private async syncPlaybackPositions(childIds: string[]) {
    if (childIds.length === 0) return;
    const rows = await getPlaybackPositions(this.db, childIds);
    const sent: LocalPlaybackPosition[] = rows.map((row) => ({
      childId: row.child_id,
      bookCode: row.book_code,
      positionSeconds: row.position_seconds,
      updatedAt: row.updated_at,
    }));
    const remote = await syncRemotePlayback(this.db, childIds, sent);
    await markPlaybackPositionsSynced(this.db, sent);
    await mergePlaybackPositions(this.db, remote);
  }

  /** `state` met de stapjes, luistertijd en voortgang uit de database op de telefoon. */
  private async withLocal(state: State): Promise<State> {
    const ids = state.children.map((c) => c.id);
    const [stappen, luisteren, voortgang, localSelections] = await Promise.all([
      leesStappen(this.db, ids),
      leesLuistertijd(this.db, ids),
      leesVoortgang(this.db, ids),
      getLocalAudiobookSelections(this.db, ids),
    ]);
    return {
      parentName: state.parentName,
      children: state.children.map((c) => {
        const days = stappen.get(c.id) ?? {};
        const v = voortgang.get(c.id) ?? { progress: {}, stickers: [] };
        return {
          ...c,
          activeStoryId: localSelections.get(c.id) ?? c.activeStoryId,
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
      .then(() => wisVoortgang(this.db, ids))
      .then(() => clearAdditiveEvents(this.db, ids));
  }

  private write(task: () => Promise<void>) {
    this.writes = this.writes
      .catch(() => undefined)
      .then(task)
      .catch((error: unknown) => {
        console.warn('[sync-opslag]', error);
        throw error;
      });
    this.writes = this.writes.then(task).catch((e: unknown) => console.warn('[database op de telefoon]', e));
  }

  private save() {
    if (!this.stopped) {
      saveCache(
        this.db,
        this.accountId,
        {
          state: withoutDays(this.state),
          remote: withoutDays(this.remote),
          remoteInitialized: this.hasRemoteSnapshot,
        },
        this.state,
      ).catch((e: unknown) => console.warn('[sync] Could not save the local cache.', e));
    }
  }
}

function sameReplaceableState(left: State, right: State) {
  const project = (state: State) => ({
    parentName: state.parentName,
    children: state.children.map(({ id, name, avatar, settings, activeStoryId }) => ({
      id,
      name,
      avatar,
      settings,
      activeStoryId,
    })),
  });
  return JSON.stringify(project(left)) === JSON.stringify(project(right));
}

// Stapdagen worden apart in SQLite bewaard; de overige gegevens blijven onderdeel van de snapshot.
const withoutDays = (state: State): State => ({
  ...state,
  children: state.children.map((c) => ({ ...c, days: {}, totalSteps: 0 })),
});
