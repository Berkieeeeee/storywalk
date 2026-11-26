import type { PlaybackPositionDTO, SyncResponseDTO } from '@/state/dto';
import { supabase } from '@/state/supabase';
import { getAlleLuisterposities, getAudioId, slaPositieOp } from './db';

// Sync van de luisterpositie tussen de cache-database op de telefoon (storywalk_cache.db, zie db.js)
// en de backendfunctie storywalk-sync. Per kind en boek wint de nieuwste positie.
//
// De mp3's zelf komen niet via deze sync: de boeken en hoofdstukken komen uit storywalk.db
// (syncBoeken.ts) en het downloaden gaat met een tijdelijke link uit Azure (download.ts).
// Er gaat NOOIT een mp3 of iets uit de tabellen boek, audiobestand of audio_blob naar Supabase.
//
// De backend bewaart deze posities in audiobook_progress; mp3-bestanden blijven alleen op het toestel.

type LokalePositie = { kind_id: string; boek_id: string; volgnummer: number; positie_seconden: number; bijgewerkt_op: string };

export type SyncResultaat = { positiesVerstuurd: number; positiesOntvangen: number };

/** Synchroniseert luisterposities via de geauthenticeerde backendfunctie. */
export async function syncMetSupabase(childIds: string[]): Promise<SyncResultaat> {
  const resultaat: SyncResultaat = { positiesVerstuurd: 0, positiesOntvangen: 0 };
  const { data: sessie } = await supabase.auth.getSession();
  if (!sessie.session || childIds.length === 0) return resultaat;

  const allowedIds = new Set(childIds);
  const lokaal = ((await getAlleLuisterposities()) as LokalePositie[]).filter((p) => allowedIds.has(p.kind_id));
  const lokaalPerSleutel = new Map(lokaal.map((p) => [`${p.kind_id}|${p.boek_id}`, p]));
  const positions: PlaybackPositionDTO[] = lokaal.map((p) => ({
    childId: p.kind_id,
    bookCode: p.boek_id,
    chapterIndex: p.volgnummer,
    positionSeconds: p.positie_seconden,
    updatedAt: new Date(sqliteTijd(p.bijgewerkt_op)).toISOString(),
  }));
  const { data, error } = await supabase.functions.invoke<SyncResponseDTO>('storywalk-sync', {
    body: { action: 'sync-playback', childIds, positions },
  });
  if (error) throw new Error(`Luisterposities synchroniseren mislukt: ${error.message}`);
  if (!data || data.online !== true || !Array.isArray(data.positions)) {
    throw new Error('De backend gaf geen geldige luisterposities terug.');
  }
  resultaat.positiesVerstuurd = positions.length;

  for (const position of data.positions) {
    const key = `${position.childId}|${position.bookCode}`;
    const hier = lokaalPerSleutel.get(key);
    if (hier && sqliteTijd(hier.bijgewerkt_op) >= tijd(position.updatedAt)) continue;
    const audioId = await getAudioId(position.bookCode, position.chapterIndex);
    if (audioId === null) continue;
    await slaPositieOp(
      position.childId,
      position.bookCode,
      audioId,
      position.positionSeconds,
      naarSqliteTijd(tijd(position.updatedAt)),
    );
    resultaat.positiesOntvangen++;
  }
  return resultaat;
}

// Tijden in milliseconden, op hele seconden (SQLite bewaart datetime('now') zonder milliseconden).
const tijd = (iso: string) => Math.floor(Date.parse(iso) / 1000) * 1000;
const sqliteTijd = (s: string) => Date.parse(`${s.replace(' ', 'T')}Z`);
const naarSqliteTijd = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
