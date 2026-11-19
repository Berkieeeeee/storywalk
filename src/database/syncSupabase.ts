import type { SQLiteDatabase } from 'expo-sqlite';
import { supabase } from '@/state/supabase';
import { getAlleLuisterposities, getAudioId, slaBoekOp, slaPositieOp } from './db';

// Sync tussen de cache-database op de telefoon (storywalk_cache.db, zie db.js) en Supabase.
//
// 1. Supabase → telefoon: per hoofdstuk de url van de mp3 (audioboek.audiobestand_url + de
//    bestandsnaam uit hoofdstuk_audio). Daarna kan de app de hoofdstukken downloaden.
// 2. Luisterpositie, twee kanten op: per kind en boek wint de nieuwste (voortgang.positie_* in
//    Supabase, luisterpositie op de telefoon). Alleen met een ingelogde ouder.
//
// Er gaat NOOIT een mp3 of iets uit de tabellen boek, audiobestand of audio_blob naar Supabase.
// Zonder internet mislukt de sync stil; de volgende keer gaat het gewoon verder.
//
// De Supabase-kant staat in supabase/migrations/20261119120000_audio_en_luisterpositie.sql.

type SupabaseBoek = {
  boek_id: number;
  code: string | null;
  audiobestand_url: string | null;
  hoofdstuk_audio: { nummer: number; bestandsnaam: string; duur_seconden: number | null }[];
};

type SupabasePositie = {
  kind_id: number;
  boek_id: number;
  positie_hoofdstuk: number | null;
  positie_seconden: number;
  positie_bijgewerkt_op: string;
};

type LokalePositie = { kind_id: string; boek_id: string; volgnummer: number; positie_seconden: number; bijgewerkt_op: string };

export type SyncResultaat = { boeken: number; hoofdstukken: number; positiesVerstuurd: number; positiesOntvangen: number };

/** Doet de hele sync. `bron` is storywalk.db (voor de titels van boeken en hoofdstukken). */
export async function syncMetSupabase(bron: SQLiteDatabase): Promise<SyncResultaat> {
  const resultaat: SyncResultaat = { boeken: 0, hoofdstukken: 0, positiesVerstuurd: 0, positiesOntvangen: 0 };

  const { data, error } = await supabase
    .from('audioboek')
    .select('boek_id, code, audiobestand_url, hoofdstuk_audio(nummer, bestandsnaam, duur_seconden)');
  if (error) throw new Error(`Audioboeken uit Supabase laden mislukt: ${error.message}`);
  const boeken = ((data ?? []) as SupabaseBoek[]).filter((b): b is SupabaseBoek & { code: string } => !!b.code);

  await syncMp3Urls(bron, boeken, resultaat);

  const { data: sessie } = await supabase.auth.getSession();
  if (sessie.session) await syncPosities(boeken, resultaat);

  return resultaat;
}

/** Supabase → telefoon: de url van elk hoofdstuk. Alleen voor boeken die de app kent (storywalk.db). */
async function syncMp3Urls(bron: SQLiteDatabase, boeken: (SupabaseBoek & { code: string })[], resultaat: SyncResultaat) {
  const titels = new Map(
    (await bron.getAllAsync<{ code: string; titel: string }>('SELECT code, titel FROM audioboek')).map((b) => [b.code, b.titel]),
  );
  const hoofdstukTitels = new Map(
    (await bron.getAllAsync<{ boek: string; nummer: number; titel: string }>('SELECT boek, nummer, titel FROM hoofdstuk')).map((h) => [
      `${h.boek}|${h.nummer}`,
      h.titel,
    ]),
  );

  for (const boek of boeken) {
    const titel = titels.get(boek.code);
    if (!titel || !boek.audiobestand_url || boek.hoofdstuk_audio.length === 0) continue;
    const bestanden = boek.hoofdstuk_audio.map((h) => ({
      volgnummer: h.nummer,
      titel: hoofdstukTitels.get(`${boek.code}|${h.nummer}`) ?? null,
      azure_url: mp3Url(boek.audiobestand_url!, h.bestandsnaam),
      duur_seconden: h.duur_seconden,
    }));
    await slaBoekOp({ boek_id: boek.code, titel }, bestanden);
    resultaat.boeken++;
    resultaat.hoofdstukken += bestanden.length;
  }
}

/** De map van het boek + de bestandsnaam, met precies één '/' ertussen. */
export function mp3Url(map: string, bestandsnaam: string) {
  return `${map.replace(/\/+$/, '')}/${bestandsnaam.split('/').map(encodeURIComponent).join('/')}`;
}

/** Luisterpositie, twee kanten op. Per kind en boek wint de nieuwste. */
async function syncPosities(boeken: (SupabaseBoek & { code: string })[], resultaat: SyncResultaat) {
  const boekId = new Map(boeken.map((b) => [b.code, b.boek_id]));
  const code = new Map(boeken.map((b) => [b.boek_id, b.code]));

  const { data, error } = await supabase
    .from('voortgang')
    .select('kind_id, boek_id, positie_hoofdstuk, positie_seconden, positie_bijgewerkt_op')
    .not('positie_bijgewerkt_op', 'is', null);
  if (error) throw new Error(`Luisterposities uit Supabase laden mislukt: ${error.message}`);

  const online = new Map<string, SupabasePositie>();
  for (const r of (data ?? []) as SupabasePositie[]) {
    const c = code.get(r.boek_id);
    if (c) online.set(`${r.kind_id}|${c}`, r);
  }
  const lokaal = (await getAlleLuisterposities()) as LokalePositie[];
  const lokaalPerSleutel = new Map(lokaal.map((p) => [`${p.kind_id}|${p.boek_id}`, p]));

  // Telefoon → Supabase: posities die hier nieuwer zijn.
  const versturen = [];
  for (const p of lokaal) {
    const kindId = Number(p.kind_id);
    const id = boekId.get(p.boek_id);
    if (!Number.isInteger(kindId) || id === undefined) continue; // geen echt kind of boek in Supabase
    const daar = online.get(`${p.kind_id}|${p.boek_id}`);
    if (daar && tijd(daar.positie_bijgewerkt_op) >= sqliteTijd(p.bijgewerkt_op)) continue;
    versturen.push({
      kind_id: kindId,
      boek_id: id,
      positie_hoofdstuk: p.volgnummer,
      positie_seconden: p.positie_seconden,
      positie_bijgewerkt_op: new Date(sqliteTijd(p.bijgewerkt_op)).toISOString(),
    });
  }
  if (versturen.length) {
    const { error: fout } = await supabase.from('voortgang').upsert(versturen, { onConflict: 'kind_id,boek_id' });
    if (fout) throw new Error(`Luisterposities naar Supabase sturen mislukt: ${fout.message}`);
    resultaat.positiesVerstuurd = versturen.length;
  }

  // Supabase → telefoon: posities die daar nieuwer zijn (bijvoorbeeld van een ander toestel).
  for (const [sleutel, daar] of online) {
    if (daar.positie_hoofdstuk === null) continue;
    const hier = lokaalPerSleutel.get(sleutel);
    if (hier && sqliteTijd(hier.bijgewerkt_op) >= tijd(daar.positie_bijgewerkt_op)) continue;
    const c = code.get(daar.boek_id)!;
    // Het hoofdstuk moet op de telefoon staan (zie syncMp3Urls); anders volgt het bij een volgende sync.
    const audioId = await getAudioId(c, daar.positie_hoofdstuk);
    if (audioId === null) continue;
    await slaPositieOp(String(daar.kind_id), c, audioId, daar.positie_seconden, naarSqliteTijd(tijd(daar.positie_bijgewerkt_op)));
    resultaat.positiesOntvangen++;
  }
}

// Tijden in milliseconden, op hele seconden (SQLite bewaart datetime('now') zonder milliseconden).
const tijd = (iso: string) => Math.floor(Date.parse(iso) / 1000) * 1000;
const sqliteTijd = (s: string) => Date.parse(`${s.replace(' ', 'T')}Z`);
const naarSqliteTijd = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
