import { supabase } from '@/state/supabase';
import { getAlleLuisterposities, getAudioId, slaPositieOp } from './db';

// Sync van de luisterpositie tussen de cache-database op de telefoon (storywalk_cache.db, zie db.js)
// en Supabase (voortgang.positie_*), twee kanten op: per kind en boek wint de nieuwste. Alleen met
// een ingelogde ouder; zonder internet mislukt de sync stil en gaat het de volgende keer verder.
//
// De mp3's zelf komen niet via deze sync: de boeken en hoofdstukken komen uit storywalk.db
// (syncBoeken.ts) en het downloaden gaat met een tijdelijke link uit Azure (download.ts).
// Er gaat NOOIT een mp3 of iets uit de tabellen boek, audiobestand of audio_blob naar Supabase.
//
// De Supabase-kant staat in supabase/migrations/20261119120000_audio_en_luisterpositie.sql. De
// tabel hoofdstuk_audio daaruit wordt niet gebruikt: de bestandsnamen liggen vast ('<code>/<nummer>.mp3').

type SupabasePositie = {
  kind_id: number;
  boek_id: number;
  positie_hoofdstuk: number | null;
  positie_seconden: number;
  positie_bijgewerkt_op: string;
};

type LokalePositie = { kind_id: string; boek_id: string; volgnummer: number; positie_seconden: number; bijgewerkt_op: string };

export type SyncResultaat = { positiesVerstuurd: number; positiesOntvangen: number };

/** Synct de luisterposities. Doet niets als er geen ouder is ingelogd. */
export async function syncMetSupabase(): Promise<SyncResultaat> {
  const resultaat: SyncResultaat = { positiesVerstuurd: 0, positiesOntvangen: 0 };
  const { data: sessie } = await supabase.auth.getSession();
  if (!sessie.session) return resultaat;

  const { data: boekRijen, error: boekFout } = await supabase.from('audioboek').select('boek_id, code');
  if (boekFout) throw new Error(`Audioboeken uit Supabase laden mislukt: ${boekFout.message}`);
  const boeken = ((boekRijen ?? []) as { boek_id: number; code: string | null }[]).filter((b) => b.code);
  const boekId = new Map(boeken.map((b) => [b.code!, b.boek_id]));
  const code = new Map(boeken.map((b) => [b.boek_id, b.code!]));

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
    // Het hoofdstuk moet in de cache staan (zie syncBoeken.ts); anders volgt het bij een volgende sync.
    const audioId = await getAudioId(c, daar.positie_hoofdstuk);
    if (audioId === null) continue;
    await slaPositieOp(String(daar.kind_id), c, audioId, daar.positie_seconden, naarSqliteTijd(tijd(daar.positie_bijgewerkt_op)));
    resultaat.positiesOntvangen++;
  }
  return resultaat;
}

// Tijden in milliseconden, op hele seconden (SQLite bewaart datetime('now') zonder milliseconden).
const tijd = (iso: string) => Math.floor(Date.parse(iso) / 1000) * 1000;
const sqliteTijd = (s: string) => Date.parse(`${s.replace(' ', 'T')}Z`);
const naarSqliteTijd = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
