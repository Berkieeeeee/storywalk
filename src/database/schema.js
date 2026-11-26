// StoryWalk - schema van de lokale SQLite-database (zonder testdata)
// Zelfde ontwerp als storywalk_cache.sql, maar met CREATE ... IF NOT EXISTS,
// zodat het veilig is om dit bij elke start van de app uit te voeren.

export const SCHEMA_VERSIE = 3;

// Wat er moet gebeuren op een toestel met een oudere versie, vóór SCHEMA_SQL draait.
// CREATE TABLE IF NOT EXISTS verandert een bestaande tabel niet, dus een tabel met een nieuwe opbouw
// moet eerst weg. Sleutel = de versie die het toestel daarna heeft.
export const UPGRADES = {
  // 3: luisterpositie is per kind (kind_id erbij). De oude posities hadden geen kind en vervallen.
  3: 'DROP TABLE IF EXISTS luisterpositie;',
};

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS boek (
    boek_id           TEXT PRIMARY KEY,
    titel             TEXT    NOT NULL,
    auteur            TEXT,
    leeftijd_min      INTEGER,
    leeftijd_max      INTEGER,
    omslag_pad        TEXT,
    versie            INTEGER NOT NULL DEFAULT 1,
    gedownload_op     TEXT    NOT NULL DEFAULT (datetime('now')),
    laatst_geopend    TEXT,
    verloopt_op       TEXT    NOT NULL DEFAULT (datetime('now', '+30 days')),
    CHECK (leeftijd_min IS NULL OR leeftijd_max IS NULL OR leeftijd_min <= leeftijd_max)
);

CREATE TABLE IF NOT EXISTS audiobestand (
    audio_id          INTEGER PRIMARY KEY AUTOINCREMENT,
    boek_id           TEXT    NOT NULL,
    volgnummer        INTEGER NOT NULL,
    titel             TEXT,
    azure_url         TEXT    NOT NULL,
    lokaal_pad        TEXT,
    grootte_bytes     INTEGER CHECK (grootte_bytes IS NULL OR grootte_bytes >= 0),
    duur_seconden     INTEGER CHECK (duur_seconden IS NULL OR duur_seconden >= 0),
    download_status   TEXT    NOT NULL DEFAULT 'wachtend'
                      CHECK (download_status IN ('wachtend', 'bezig', 'klaar', 'mislukt')),
    gedownload_op     TEXT,
    FOREIGN KEY (boek_id) REFERENCES boek(boek_id) ON DELETE CASCADE,
    UNIQUE (boek_id, volgnummer)
);

-- De mp3-bestanden zelf, als BLOB. Alleen lokaal op de telefoon, wordt NIET gesynct.
-- Aparte tabel zodat queries op audiobestand niet steeds de hele mp3 meeladen.
CREATE TABLE IF NOT EXISTS audio_blob (
    audio_id          INTEGER PRIMARY KEY,
    mp3               BLOB    NOT NULL,
    opgeslagen_op     TEXT    NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (audio_id) REFERENCES audiobestand(audio_id) ON DELETE CASCADE
);

-- Waar een kind gebleven is, per kind en per boek. Meerdere kinderen kunnen één toestel delen.
-- Wordt via storywalk-sync gesynchroniseerd met de backend (src/database/syncSupabase.ts).
CREATE TABLE IF NOT EXISTS luisterpositie (
    kind_id           TEXT    NOT NULL,     -- account_id van het kind in Supabase
    boek_id           TEXT    NOT NULL,
    audio_id          INTEGER NOT NULL,
    positie_seconden  INTEGER NOT NULL DEFAULT 0 CHECK (positie_seconden >= 0),
    bijgewerkt_op     TEXT    NOT NULL DEFAULT (datetime('now')),   -- UTC
    PRIMARY KEY (kind_id, boek_id),
    FOREIGN KEY (boek_id)  REFERENCES boek(boek_id)          ON DELETE CASCADE,
    FOREIGN KEY (audio_id) REFERENCES audiobestand(audio_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_audio_boek    ON audiobestand(boek_id);
CREATE INDEX IF NOT EXISTS idx_audio_status  ON audiobestand(download_status);
CREATE INDEX IF NOT EXISTS idx_boek_verloopt ON boek(verloopt_op);

CREATE VIEW IF NOT EXISTS boek_overzicht AS
SELECT
    b.boek_id,
    b.titel,
    COUNT(a.audio_id) AS aantal_bestanden,
    SUM(CASE WHEN a.download_status = 'klaar' THEN 1 ELSE 0 END) AS aantal_gedownload,
    COALESCE(SUM(CASE WHEN a.download_status = 'klaar' THEN a.grootte_bytes END), 0) AS opslag_bytes,
    CASE
        WHEN COUNT(a.audio_id) > 0
         AND SUM(CASE WHEN a.download_status = 'klaar' THEN 1 ELSE 0 END) = COUNT(a.audio_id)
        THEN 1 ELSE 0
    END AS volledig_offline,
    b.verloopt_op
FROM boek b
LEFT JOIN audiobestand a ON a.boek_id = b.boek_id
GROUP BY b.boek_id;
`;
