import { FunctionsFetchError } from '@supabase/supabase-js';
import { avatars, AvatarKey } from '@/data/images';
import { stories } from '@/data/stories';
import type { StapRij } from '@/db/stappen';
import { AccountError, OFFLINE } from './accounts';
import type { Child, ChildSettings, Reward, State, StoryProgress } from './AppState';
import { supabase } from './supabase';

// Alles wat de app in Supabase leest en schrijft. De tabellen staan beschreven in
// supabase/migrations. Een kind is een rij in `account` met rol 'kind'; in de app is
// zijn id het account_id als tekst.

const PAGE = 1000;

type Toezicht = {
  kind_id: number;
  dagdoel: number;
  balansopdrachten: boolean;
  snelle_opdrachten: boolean;
  kind: { naam: string; figuurtje: string | null; actief_boek_id: number | null } | null;
};
type DagRij = { kind_id: number; datum: string; aantal: number };
type OntgrendelingRij = { kind_id: number; boek_id: number };
type VoortgangRij = {
  kind_id: number;
  boek_id: number;
  hoofdstuk: number;
  gespaarde_stappen: number;
  uitgeluisterd: boolean;
  sticker_op: string | null;
};
type RewardKindRij = { id: string; storywalk_account_id: number | null };
type RewardRij = {
  id: string;
  name: string;
  description: string | null;
  reward_type: string;
  model_asset_key: string | null;
  sticker_asset_key: string | null;
  points_cost: number;
};
type ChildRewardRij = { child_id: string; reward_id: string };
type PointTransactionRij = { transaction_id: string; child_id: string; amount: number; reason: string };

// Tabel, kolom of functie bestaat niet: het script in supabase/migrations is nog niet (helemaal) uitgevoerd.
const NOT_SET_UP = ['42P01', '42703', '42883', 'PGRST202', 'PGRST204', 'PGRST205'];

function fail(error: { message: string; code?: string }, melding: string): never {
  console.warn(`[database] ${error.message}`);
  if (error.code && NOT_SET_UP.includes(error.code)) {
    console.warn('[database] Voer alle Supabase-migraties uit in de volgorde uit README, Database.');
    throw new AccountError('De database is nog niet bijgewerkt. Voer de Supabase-migraties uit zoals beschreven in README, Database.');
  }
  const offline = /fetch|network|timeout/i.test(error.message);
  throw new AccountError(offline ? OFFLINE : melding);
}

// De verhalen zelf staan in de database op de telefoon (src/db/audioboeken.ts). In Supabase koppelt
// de tabel audioboek alleen hun code aan een boek_id, zodat de voortgang bewaard kan worden.
type Boeken = { boekId: Map<string, number>; code: Map<number, string> };
let boekenCache: Boeken | null = null;

async function boeken(): Promise<Boeken> {
  if (boekenCache) return boekenCache;
  const { data, error } = await supabase.from('audioboek').select('boek_id, code');
  if (error) fail(error, 'De verhalen konden niet worden geladen.');
  const rows = (data ?? []) as { boek_id: number; code: string | null }[];
  const result: Boeken = { boekId: new Map(), code: new Map() };
  for (const r of rows) {
    if (!r.code) continue;
    result.boekId.set(r.code, r.boek_id);
    result.code.set(r.boek_id, r.code);
  }
  const missing = stories.filter((s) => !result.boekId.has(s.id)).map((s) => s.id);
  if (missing.length) console.warn(`[database] Niet in de tabel audioboek: ${missing.join(', ')}. De voortgang van deze verhalen wordt niet bewaard.`);
  else boekenCache = result;
  return result;
}

/** Alle rijen van de kinderen, in stukken van 1000 (meer geeft Supabase niet in één keer). */
async function perKind<T>(table: string, columns: string, kindIds: number[], order: string): Promise<T[]> {
  if (kindIds.length === 0) return [];
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .in('kind_id', kindIds)
      .order('kind_id')
      .order(order)
      .range(from, from + PAGE - 1);
    if (error) fail(error, 'De gegevens konden niet worden geladen.');
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

async function perRewardChild<T>(table: string, columns: string, childIds: string[], order: string): Promise<T[]> {
  if (childIds.length === 0) return [];
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .in('child_id', childIds)
      .order('child_id')
      .order(order)
      .range(from, from + PAGE - 1);
    if (error) fail(error, 'De beloningen konden niet worden geladen.');
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

function groupBy<T extends { kind_id: number }>(rows: T[]) {
  const map = new Map<number, T[]>();
  for (const r of rows) map.set(r.kind_id, [...(map.get(r.kind_id) ?? []), r]);
  return (kindId: number) => map.get(kindId) ?? [];
}

function groupByString<T extends { kind_id: string }>(rows: T[]) {
  const map = new Map<string, T[]>();
  for (const r of rows) map.set(r.kind_id, [...(map.get(r.kind_id) ?? []), r]);
  return (childId: string) => map.get(childId) ?? [];
}

const isAvatar = (v: string | null): v is AvatarKey => !!v && v in avatars;

/** Laadt de ouder en al zijn kinderen uit de database. `authId` is de id van de Supabase-gebruiker. */
export async function loadRemote(authId: string): Promise<State> {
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

  const [stappen, luisteren, ontgrendeld, voortgang, rewardChildrenRes, rewardsRes] = await Promise.all([
    perKind<DagRij>('stappen', 'kind_id, datum, aantal:aantal_stappen', ids, 'datum'),
    perKind<DagRij>('luistertijd', 'kind_id, datum, aantal:seconden', ids, 'datum'),
    perKind<OntgrendelingRij>('ontgrendeling', 'kind_id, boek_id', ids, 'ontgrendeld_op'),
    perKind<VoortgangRij>('voortgang', 'kind_id, boek_id, hoofdstuk, gespaarde_stappen, uitgeluisterd, sticker_op', ids, 'boek_id'),
    ids.length
      ? supabase.from('children').select('id, storywalk_account_id').in('storywalk_account_id', ids)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('rewards')
      .select('id, name, description, reward_type, model_asset_key, sticker_asset_key, points_cost')
      .order('created_at'),
  ]);
  if (rewardChildrenRes.error) fail(rewardChildrenRes.error, 'De kindbeloningen konden niet worden geladen.');
  if (rewardsRes.error) fail(rewardsRes.error, 'De beloningen konden niet worden geladen.');

  const rewardChildren = (rewardChildrenRes.data ?? []) as RewardKindRij[];
  const rewardChildByAccount = new Map(rewardChildren.flatMap((r) => (r.storywalk_account_id == null ? [] : [[r.storywalk_account_id, r.id] as const])));
  const rewardChildIds = rewardChildren.map((r) => r.id);
  const [childRewards, pointRows] = await Promise.all([
    perRewardChild<ChildRewardRij>('child_rewards', 'child_id, reward_id', rewardChildIds, 'unlocked_at'),
    perRewardChild<PointTransactionRij>(
      'child_point_transactions',
      'transaction_id, child_id, amount, reason',
      rewardChildIds,
      'created_at',
    ),
  ]);
  const unlockedByChild = groupByString(childRewards.map((r) => ({ kind_id: r.child_id, reward_id: r.reward_id })));
  const pointsByChild = groupByString(pointRows.map((r) => ({
    kind_id: r.child_id,
    transaction: { id: r.transaction_id, amount: r.amount, reason: r.reason },
  })));
  const stappenVan = groupBy(stappen);
  const luisterenVan = groupBy(luisteren);
  const ontgrendeldVan = groupBy(ontgrendeld);
  const voortgangVan = groupBy(voortgang);

  const children = links.map((l): Child => {
    const kind = l.kind!;
    const rewardChildId = rewardChildByAccount.get(l.kind_id) ?? null;
    const pointTransactions = pointsByChild(rewardChildId ?? '').map((r) => r.transaction);
    const days = Object.fromEntries(stappenVan(l.kind_id).map((r) => [r.datum, r.aantal]));
    const progress: Record<string, StoryProgress> = {};
    const stickers: { code: string; op: string }[] = [];
    for (const r of voortgangVan(l.kind_id)) {
      const code = b.code.get(r.boek_id);
      if (!code) continue;
      progress[code] = { chapter: r.hoofdstuk, bank: r.gespaarde_stappen, done: r.uitgeluisterd };
      if (r.sticker_op) stickers.push({ code, op: r.sticker_op });
    }
    return {
      id: String(l.kind_id),
      rewardChildId,
      name: kind.naam,
      avatar: isAvatar(kind.figuurtje) ? kind.figuurtje : 'pip',
      settings: { dailyGoal: l.dagdoel, balanceTasks: l.balansopdrachten, fastTasks: l.snelle_opdrachten },
      totalSteps: Object.values(days).reduce((sum, n) => sum + n, 0),
      pointTransactions,
      points: pointTransactions.reduce((sum, transaction) => sum + transaction.amount, 0),
      unlockedRewards: [...new Set(unlockedByChild(rewardChildId ?? '').map((r) => r.reward_id))],
      days,
      listened: Object.fromEntries(luisterenVan(l.kind_id).map((r) => [r.datum, r.aantal])),
      seenUnlocks: ontgrendeldVan(l.kind_id).flatMap((r) => b.code.get(r.boek_id) ?? []),
      activeStoryId: (kind.actief_boek_id != null && b.code.get(kind.actief_boek_id)) || stories[0].id,
      progress,
      stickers: stickers.sort((x, y) => x.op.localeCompare(y.op)).map((s) => s.code),
    };
  });

  const rewards = ((rewardsRes.data ?? []) as RewardRij[]).map((r): Reward => ({
    id: r.id,
    name: r.name,
    description: r.description,
    rewardType: r.reward_type,
    modelAssetKey: r.model_asset_key,
    stickerAssetKey: r.sticker_asset_key,
    pointsCost: r.points_cost,
  }));
  return { parentName: ouder.naam, children, rewards };
}

const sameSettings = (a: ChildSettings, b: ChildSettings) =>
  a.dailyGoal === b.dailyGoal && a.balanceTasks === b.balanceTasks && a.fastTasks === b.fastTasks;

const sameProgress = (a?: StoryProgress, b?: StoryProgress) =>
  a?.chapter === b?.chapter && a?.bank === b?.bank && a?.done === b?.done;

const changedKeys = (before: Record<string, number>, after: Record<string, number>) =>
  Object.keys(after).filter((k) => after[k] !== before[k]);

/**
 * Stuurt alles wat tussen `prev` (wat de database al heeft) en `next` is veranderd naar de database.
 * Elke schrijfactie zet een eindwaarde neer, dus nog een keer proberen na een fout kan geen kwaad.
 * De stapjes gaan niet hiermee, maar met pushSteps, vanuit de database op de telefoon.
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
      writes.push(
        supabase
          .from('children')
          .update({ name: c.name, avatar: c.avatar })
          .eq('storywalk_account_id', kind_id),
      );
    }

    if (!sameSettings(old.settings, c.settings)) {
      writes.push(
        supabase
          .from('ouderlijk_toezicht')
          .update({ dagdoel: c.settings.dailyGoal, balansopdrachten: c.settings.balanceTasks, snelle_opdrachten: c.settings.fastTasks })
          .eq('kind_id', kind_id),
      );
      writes.push(
        supabase
          .from('children')
          .update({
            daily_goal: c.settings.dailyGoal,
            balance_tasks: c.settings.balanceTasks,
            fast_tasks: c.settings.fastTasks,
          })
          .eq('storywalk_account_id', kind_id),
      );
    }

    const rewardChildId = c.rewardChildId;
    if (rewardChildId) {
      const oldTransactions = new Set(old.pointTransactions.map((transaction) => transaction.id));
      const newTransactions = c.pointTransactions
        .filter((transaction) => !oldTransactions.has(transaction.id))
        .map((transaction) => ({
          transaction_id: transaction.id,
          child_id: rewardChildId,
          amount: transaction.amount,
          reason: transaction.reason,
        }));
      if (newTransactions.length) {
        writes.push(
          supabase
            .from('child_point_transactions')
            .upsert(newTransactions, { onConflict: 'transaction_id', ignoreDuplicates: true }),
        );
      }
    }

    const luisteren = changedKeys(old.listened, c.listened).map((datum) => ({ kind_id, datum, seconden: c.listened[datum] }));
    if (luisteren.length) writes.push(supabase.from('luistertijd').upsert(luisteren, { onConflict: 'kind_id,datum' }));

    const ontgrendeld = c.seenUnlocks
      .filter((code) => !old.seenUnlocks.includes(code))
      .flatMap((code) => b.boekId.get(code) ?? [])
      .map((boek_id) => ({ kind_id, boek_id }));
    if (ontgrendeld.length) {
      writes.push(supabase.from('ontgrendeling').upsert(ontgrendeld, { onConflict: 'kind_id,boek_id', ignoreDuplicates: true }));
    }

    // Eén rij per verhaal. sticker_op wordt alleen meegestuurd als de sticker nieuw is, zodat de oude datum blijft staan.
    for (const code of new Set([...Object.keys(c.progress), ...c.stickers])) {
      const boek_id = b.boekId.get(code);
      const newSticker = c.stickers.includes(code) && !old.stickers.includes(code);
      if (boek_id === undefined || (!newSticker && sameProgress(old.progress[code], c.progress[code]))) continue;
      const p = c.progress[code] ?? { chapter: 0, bank: 0, done: false };
      writes.push(
        supabase.from('voortgang').upsert(
          {
            kind_id,
            boek_id,
            hoofdstuk: p.chapter,
            gespaarde_stappen: p.bank,
            uitgeluisterd: p.done,
            ...(newSticker ? { sticker_op: new Date().toISOString() } : {}),
          },
          { onConflict: 'kind_id,boek_id' },
        ),
      );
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
 * Een tijdelijke link (SAS-URL) om een audiobestand uit Azure Blob Storage te downloaden; hij werkt
 * 15 minuten. Sla hem niet op, maar vraag vlak voor elke download een nieuwe. De link komt van de
 * Edge Function in supabase/functions/audiobestand-sas-url.
 */
export async function audiobestandUrl(boek: string, nummer: number): Promise<{ url: string; verloopt_op: string }> {
  const { data, error } = await supabase.functions.invoke<{ url: string; verloopt_op: string }>('audiobestand-sas-url', {
    body: { boek, nummer },
  });
  if (error instanceof FunctionsFetchError) throw new AccountError(OFFLINE);
  if (error || !data) fail({ message: error?.message ?? 'Geen antwoord van audiobestand-sas-url' }, 'Het audiobestand kon niet worden opgehaald.');
  return data;
}

/** Maakt een kind aan in beide profieltabelen en geeft de bijbehorende ids terug. */
export async function createChild(name: string, avatar: AvatarKey): Promise<{ id: string; rewardChildId: string }> {
  const { data, error } = await supabase.rpc('voeg_kind_toe', { p_naam: name, p_figuurtje: avatar });
  if (error) fail(error, `${name} kon niet worden toegevoegd. Probeer het opnieuw.`);
  const id = String(data);
  const rewardChild = await supabase
    .from('children')
    .select('id')
    .eq('storywalk_account_id', Number(id))
    .single();
  if (rewardChild.error) fail(rewardChild.error, `${name} is gemaakt, maar het beloningsprofiel kon niet worden geladen.`);
  if (typeof rewardChild.data.id !== 'string') throw new AccountError('Het beloningsprofiel heeft geen geldig id.');
  return { id, rewardChildId: rewardChild.data.id };
}

/** Verwijdert een kind met al zijn stapjes, luistertijd, voortgang en stickers. */
export async function deleteChild(id: string) {
  const { error } = await supabase.rpc('verwijder_kind', { p_kind_id: Number(id) });
  if (error) fail(error, 'Het kind kon niet worden verwijderd. Probeer het opnieuw.');
}

export async function purchaseReward(
  childId: string,
  rewardId: string,
): Promise<{ purchased: boolean; alreadyUnlocked: boolean; pointsBalance: number }> {
  const { data, error } = await supabase.rpc('purchase_storywalk_reward', {
    p_child_id: childId,
    p_reward_id: rewardId,
  });
  if (error) fail(error, 'De beloning kon niet worden ontgrendeld.');
  if (
    !data ||
    typeof data !== 'object' ||
    !('purchased' in data) ||
    !('already_unlocked' in data) ||
    !('points_balance' in data) ||
    typeof data.purchased !== 'boolean' ||
    typeof data.already_unlocked !== 'boolean' ||
    typeof data.points_balance !== 'number'
  ) {
    throw new AccountError('De database gaf geen geldige reactie op de aankoop.');
  }
  return {
    purchased: data.purchased,
    alreadyUnlocked: data.already_unlocked,
    pointsBalance: data.points_balance,
  };
}
