import type { SQLiteDatabase } from 'expo-sqlite';
import type { AudiobookDto } from '@/types/audiobook';

export type GedownloadAudioboek = AudiobookDto & { gedownloadOp: string };
export type GedownloadAudioboekMetAudio = GedownloadAudioboek & { audioBlob: Uint8Array };

type GedownloadAudioboekRij = {
  id: string;
  title: string;
  description: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  gedownloadOp: string;
};

/** Slaat metadata en de volledige audio als BLOB op, of vervangt een bestaande download. */
export async function slaGedownloadAudioboekOp(db: SQLiteDatabase, boek: AudiobookDto, audio: Uint8Array) {
  await db.runAsync(
    `INSERT INTO gedownload_audioboek
       (id, titel, beschrijving, bestandsnaam, bestandstype, grootte_bytes, audio_blob, gedownload_op)
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT (id) DO UPDATE SET
       titel = excluded.titel,
       beschrijving = excluded.beschrijving,
       bestandsnaam = excluded.bestandsnaam,
       bestandstype = excluded.bestandstype,
       grootte_bytes = excluded.grootte_bytes,
       audio_blob = excluded.audio_blob,
       gedownload_op = datetime('now')`,
    boek.id,
    boek.title,
    boek.description,
    boek.fileName,
    boek.fileType,
    audio.byteLength,
    audio,
  );
}

/** Lijst met lokale downloads, zonder de mogelijk grote audiobytes te laden. */
export function getGedownloadeAudioboeken(db: SQLiteDatabase): Promise<GedownloadAudioboek[]> {
  return db.getAllAsync<GedownloadAudioboekRij>(
    `SELECT id, titel AS title, beschrijving AS description, bestandsnaam AS fileName,
            bestandstype AS fileType, grootte_bytes AS fileSize, gedownload_op AS gedownloadOp
       FROM gedownload_audioboek
      ORDER BY gedownload_op DESC, titel`,
  );
}

/** Eén lokale download met de audio-BLOB, bijvoorbeeld voor offline afspelen. */
export function getGedownloadAudioboek(db: SQLiteDatabase, id: string): Promise<GedownloadAudioboekMetAudio | null> {
  return db.getFirstAsync<GedownloadAudioboekMetAudio>(
    `SELECT id, titel AS title, beschrijving AS description, bestandsnaam AS fileName,
            bestandstype AS fileType, grootte_bytes AS fileSize, gedownload_op AS gedownloadOp,
            audio_blob AS audioBlob
       FROM gedownload_audioboek
      WHERE id = ?`,
    id,
  );
}
