import { FunctionsFetchError } from '@supabase/supabase-js';
<<<<<<< Updated upstream
import { avatars, AvatarKey } from '@/data/images';
import { stories } from '@/data/stories';
import type { LuisterRij } from '@/db/luistertijd';
import type { StapRij } from '@/db/stappen';
import type { VoortgangRij as LokaleVoortgangRij } from '@/db/voortgang';
=======
import type { AvatarKey } from '@/data/images';
import type { SyncRequestDTO, SyncResponseDTO } from './dto';
>>>>>>> Stashed changes
import { AccountError, OFFLINE } from './accounts';
import type { State } from './AppState';
import { supabase } from './supabase';

function throwSyncError(error: { message: string; code?: string }, message: string): never {
  console.warn(`[sync] ${error.code ?? 'error'}: ${error.message}`);
  if (/fetch|network|timeout/i.test(error.message)) throw new AccountError(OFFLINE);
  throw new AccountError(message);
}

const isAvatarKey = (avatar: string): avatar is AvatarKey => avatar === 'pip' || avatar === 'konijn';

async function requestSync(body: SyncRequestDTO): Promise<SyncResponseDTO> {
  const { data, error } = await supabase.functions.invoke<SyncResponseDTO>('storywalk-sync', { body });
  if (error instanceof FunctionsFetchError) throw new AccountError(OFFLINE);
  if (error) throwSyncError(error, 'De gegevens konden niet worden gesynchroniseerd.');
  if (!data || data.online !== true) throw new AccountError('De synchronisatie gaf geen geldig antwoord.');
  return data;
}

/** Reachability check against the authenticated backend, not just the device's network interface. */
export async function checkBackendOnline(): Promise<boolean> {
  try {
    return (await requestSync({ action: 'ping' })).online;
  } catch (error) {
    if (error instanceof AccountError && error.message === OFFLINE) return false;
    throw error;
  }
}

<<<<<<< Updated upstream
function groupBy<T extends { kind_id: number }>(rows: T[]) {
  const map = new Map<number, T[]>();
  for (const r of rows) map.set(r.kind_id, [...(map.get(r.kind_id) ?? []), r]);
  return (kindId: number) => map.get(kindId) ?? [];
}

const isAvatar = (v: string | null): v is AvatarKey => !!v && v in avatars;

/**
 * Wat loadRemote teruggeeft: de gegevens zoals de app ze laat zien, en per kind (id) per verhaal
 * (code) wanneer de sticker is verdiend. Die datum bewaart de telefoon in SQLite (src/db/voortgang.ts).
 */
export type Remote = { state: State; stickerOp: Record<string, Record<string, string>> };

/** Laadt de ouder en al zijn kinderen uit de database. `authId` is de id van de Supabase-gebruiker. */
export async function loadRemote(authId: string): Promise<Remote> {
  const [ouderRes, b] = await Promise.all([
    supabase.from('account').select('account_id, naam').eq('auth_id', authId).eq('rol', 'ouder').maybeSingle(),
    boeken(),
  ]);
  if (ouderRes.error) fail(ouderRes.error, 'Je account kon niet worden geladen.');
  if (!ouderRes.data) {
    console.warn('[database] Geen rij in account voor deze gebruiker. Is supabase/migrations al uitgevoerd in de SQL Editor?');
    throw new AccountError('Je account kon niet worden geladen. Probeer het later opnieuw.');
  }
  const ouder = ouderRes.data as { account_id: number; naam: string };

  const { data, error } = await supabase
    .from('ouderlijk_toezicht')
    .select('kind_id, dagdoel, balansopdrachten, snelle_opdrachten, kind:account!kind_id(naam, figuurtje, actief_boek_id)')
    .eq('ouder_id', ouder.account_id)
    .order('kind_id');
  if (error) fail(error, 'De kinderen konden niet worden geladen.');
  const links = ((data ?? []) as unknown as Toezicht[]).filter((l) => l.kind);
  const ids = links.map((l) => l.kind_id);

  const [stappen, luisteren, ontgrendeld, voortgang] = await Promise.all([
    perKind<DagRij>('stappen', 'kind_id, datum, aantal:aantal_stappen', ids, 'datum'),
    perKind<DagRij>('luistertijd', 'kind_id, datum, aantal:seconden', ids, 'datum'),
    perKind<OntgrendelingRij>('ontgrendeling', 'kind_id, boek_id', ids, 'ontgrendeld_op'),
    perKind<VoortgangRij>('voortgang', 'kind_id, boek_id, hoofdstuk, gespaarde_stappen, uitgeluisterd, sticker_op', ids, 'boek_id'),
  ]);
  const stappenVan = groupBy(stappen);
  const luisterenVan = groupBy(luisteren);
  const ontgrendeldVan = groupBy(ontgrendeld);
  const voortgangVan = groupBy(voortgang);

  const stickerOp: Remote['stickerOp'] = {};
  const children = links.map((l): Child => {
    const kind = l.kind!;
    const days = Object.fromEntries(stappenVan(l.kind_id).map((r) => [r.datum, r.aantal]));
    const progress: Record<string, StoryProgress> = {};
    const stickers: { code: string; op: string }[] = [];
    for (const r of voortgangVan(l.kind_id)) {
      const code = b.code.get(r.boek_id);
      if (!code) continue;
      progress[code] = { chapter: r.hoofdstuk, bank: r.gespaarde_stappen, done: r.uitgeluisterd };
      if (r.sticker_op) stickers.push({ code, op: r.sticker_op });
    }
    stickerOp[String(l.kind_id)] = Object.fromEntries(stickers.map((s) => [s.code, s.op]));
    return {
      id: String(l.kind_id),
      name: kind.naam,
      avatar: isAvatar(kind.figuurtje) ? kind.figuurtje : 'pip',
      settings: { dailyGoal: l.dagdoel, balanceTasks: l.balansopdrachten, fastTasks: l.snelle_opdrachten },
      totalSteps: Object.values(days).reduce((sum, n) => sum + n, 0),
      days,
      listened: Object.fromEntries(luisterenVan(l.kind_id).map((r) => [r.datum, r.aantal])),
      seenUnlocks: ontgrendeldVan(l.kind_id).flatMap((r) => b.code.get(r.boek_id) ?? []),
      activeStoryId: (kind.actief_boek_id != null && b.code.get(kind.actief_boek_id)) || stories[0].id,
      progress,
      stickers: stickers.sort((x, y) => x.op.localeCompare(y.op)).map((s) => s.code),
    };
  });

  return { state: { parentName: ouder.naam, children }, stickerOp };
}

const sameSettings = (a: ChildSettings, b: ChildSettings) =>
  a.dailyGoal === b.dailyGoal && a.balanceTasks === b.balanceTasks && a.fastTasks === b.fastTasks;

/**
 * Stuurt alles wat tussen `prev` (wat de database al heeft) en `next` is veranderd naar de database.
 * Elke schrijfactie zet een eindwaarde neer, dus nog een keer proberen na een fout kan geen kwaad.
 * De stapjes, de luistertijd en de voortgang gaan niet hiermee, maar met pushSteps, pushLuistertijd
 * en pushVoortgang, vanuit de database op de telefoon.
 */
export async function pushChanges(prev: State, next: State): Promise<void> {
  if (prev === next) return;
  const b = await boeken();
  const before = new Map(prev.children.map((c) => [c.id, c]));
  const writes: PromiseLike<{ error: { message: string; code?: string } | null }>[] = [];

  for (const c of next.children) {
    const old = before.get(c.id);
    if (!old || old === c) continue;
    const kind_id = Number(c.id);

    if (old.name !== c.name || old.avatar !== c.avatar || old.activeStoryId !== c.activeStoryId) {
      writes.push(
        supabase
          .from('account')
          .update({ naam: c.name, figuurtje: c.avatar, actief_boek_id: b.boekId.get(c.activeStoryId) ?? null })
          .eq('account_id', kind_id),
      );
    }

    if (!sameSettings(old.settings, c.settings)) {
      writes.push(
        supabase
          .from('ouderlijk_toezicht')
          .update({ dagdoel: c.settings.dailyGoal, balansopdrachten: c.settings.balanceTasks, snelle_opdrachten: c.settings.fastTasks })
          .eq('kind_id', kind_id),
      );
    }

    const ontgrendeld = c.seenUnlocks
      .filter((code) => !old.seenUnlocks.includes(code))
      .flatMap((code) => b.boekId.get(code) ?? [])
      .map((boek_id) => ({ kind_id, boek_id }));
    if (ontgrendeld.length) {
      writes.push(supabase.from('ontgrendeling').upsert(ontgrendeld, { onConflict: 'kind_id,boek_id', ignoreDuplicates: true }));
    }

  }

  const results = await Promise.all(writes);
  const failed = results.find((r) => r.error);
  if (failed?.error) fail(failed.error, 'De wijzigingen konden niet worden opgeslagen.');
}

/**
 * Stuurt stapjes uit de database op de telefoon (src/db/stappen.ts) naar de tabel stappen. Het aantal
 * vervangt wat er voor die dag staat, dus nog een keer proberen na een fout kan geen kwaad.
 */
export async function pushSteps(rows: StapRij[]) {
  for (let from = 0; from < rows.length; from += PAGE) {
    const stappen = rows.slice(from, from + PAGE).map((r) => ({ kind_id: Number(r.kind_id), datum: r.datum, aantal_stappen: r.aantal }));
    const { error } = await supabase.from('stappen').upsert(stappen, { onConflict: 'kind_id,datum' });
    if (error) fail(error, 'De stapjes konden niet worden opgeslagen.');
  }
}

/**
 * Stuurt luistertijd uit de database op de telefoon (src/db/luistertijd.ts) naar de tabel luistertijd.
 * Net als bij de stapjes vervangt het aantal wat er voor die dag staat.
 */
export async function pushLuistertijd(rows: LuisterRij[]) {
  for (let from = 0; from < rows.length; from += PAGE) {
    const luisteren = rows.slice(from, from + PAGE).map((r) => ({ kind_id: Number(r.kind_id), datum: r.datum, seconden: r.seconden }));
    const { error } = await supabase.from('luistertijd').upsert(luisteren, { onConflict: 'kind_id,datum' });
    if (error) fail(error, 'De luistertijd kon niet worden opgeslagen.');
  }
}

/**
 * Stuurt voortgang uit de database op de telefoon (src/db/voortgang.ts) naar de tabel voortgang, één
 * rij per kind en verhaal. sticker_op gaat alleen mee als de sticker nog niet in Supabase staat, zodat
 * de oude datum blijft staan. Geeft de rijen terug die verstuurd zijn: een verhaal dat niet in de
 * tabel audioboek staat, kan niet worden bewaard en blijft op de telefoon.
 */
export async function pushVoortgang(rows: LokaleVoortgangRij[]): Promise<LokaleVoortgangRij[]> {
  const b = await boeken();
  const bekend = rows.filter((r) => b.boekId.has(r.boek));
  const naarSupabase = (r: LokaleVoortgangRij) => ({
    kind_id: Number(r.kind_id),
    boek_id: b.boekId.get(r.boek)!,
    hoofdstuk: r.hoofdstuk,
    gespaarde_stappen: r.gespaarde_stappen,
    uitgeluisterd: r.uitgeluisterd === 1,
  });
  // In twee groepen, want rijen in één upsert moeten dezelfde kolommen hebben: een kolom die bij een
  // rij ontbreekt, zou anders leeg worden gemaakt.
  const metSticker = bekend.filter((r) => r.sticker_op && !r.sticker_verstuurd).map((r) => ({ ...naarSupabase(r), sticker_op: r.sticker_op }));
  const zonderSticker = bekend.filter((r) => !(r.sticker_op && !r.sticker_verstuurd)).map(naarSupabase);
  for (const groep of [metSticker, zonderSticker]) {
    for (let from = 0; from < groep.length; from += PAGE) {
      const { error } = await supabase.from('voortgang').upsert(groep.slice(from, from + PAGE), { onConflict: 'kind_id,boek_id' });
      if (error) fail(error, 'De voortgang kon niet worden opgeslagen.');
    }
  }
  return bekend;
}

/**
 * Een tijdelijke link (SAS-URL) om een audiobestand uit Azure Blob Storage te downloaden; hij werkt
 * 15 minuten. Sla hem niet op, maar vraag vlak voor elke download een nieuwe. De link komt van de
 * Edge Function in supabase/functions/audiobestand-sas-url.
=======
/** Loads the latest complete state from the backend using the signed-in Supabase session. */
export async function loadRemote(_authId?: string): Promise<State> {
  const response = await requestSync({ action: 'load' });
  if (!response.state || !Array.isArray(response.state.children)) {
    throw new AccountError('De server gaf ongeldige accountgegevens terug.');
  }
  const children = response.state.children.map((child) => {
    if (!isAvatarKey(child.avatar)) {
      throw new AccountError(`De server gaf een onbekend figuurtje terug voor ${child.name}.`);
    }
    return { ...child, avatar: child.avatar };
  });
  return { parentName: response.state.parentName, children };
}

/** Sends the complete local state to the authenticated backend for an atomic per-parent update. */
export async function pushChanges(prev: State, next: State): Promise<void> {
  await requestSync({ action: 'sync', base: prev, state: next });
}

/**
 * Requests a short-lived URL for an audiobook asset. The storage secret stays in the Edge Function.
>>>>>>> Stashed changes
 */
export async function audiobestandUrl(boek: string, nummer: number): Promise<{ url: string; verloopt_op: string }> {
  const { data, error } = await supabase.functions.invoke<{ url: string; verloopt_op: string }>('audiobestand-sas-url', {
    body: { boek, nummer },
  });
  if (error instanceof FunctionsFetchError) throw new AccountError(OFFLINE);
  if (error || !data) throwSyncError(error ?? { message: 'Geen antwoord van audiobestand-sas-url' }, 'Het audiobestand kon niet worden opgehaald.');
  return data;
}
