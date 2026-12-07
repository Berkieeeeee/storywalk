// De opbouw (tabellen) van de database op de telefoon, een SQLite-bestand per toestel. Bij het
// opstarten voert de app de migraties uit die op dat toestel nog niet zijn gedraaid (zie local.ts).
//
// Wil je de opbouw veranderen, zet dan een nieuwe migratie onderaan de lijst. Pas een migratie die
// al in git staat niet meer aan en verwijder er geen: een telefoon die hem al heeft uitgevoerd, doet
// dat niet opnieuw en zou de wijziging missen.
//
// De audioboeken zelf staan niet hier, maar in audioboeken.ts.
export const MIGRATIONS: string[] = [
  // 1. Audioboeken met hun hoofdstukken.
  `
  CREATE TABLE audioboek (
    code TEXT PRIMARY KEY NOT NULL,                -- dezelfde code als audiobooks.story_code via de backend
    titel TEXT NOT NULL,
    omslag TEXT NOT NULL,                          -- sleutel uit src/data/images.ts
    sticker TEXT NOT NULL,                         -- sleutel uit src/data/images.ts
    open_bij_stappen INTEGER NOT NULL DEFAULT 0 CHECK (open_bij_stappen >= 0),
    volgorde INTEGER NOT NULL                      -- volgorde op het avonturenpad
  );

  CREATE TABLE hoofdstuk (
    boek TEXT NOT NULL REFERENCES audioboek (code) ON DELETE CASCADE,
    nummer INTEGER NOT NULL CHECK (nummer >= 0),   -- 0, 1, 2, ... in de volgorde van voorlezen
    titel TEXT NOT NULL,
    stappen INTEGER NOT NULL DEFAULT 0 CHECK (stappen >= 0),
    tekst TEXT NOT NULL,
    opdracht TEXT CHECK (opdracht IN ('balans', 'snel')),
    opdracht_titel TEXT,
    opdracht_uitleg TEXT,
    PRIMARY KEY (boek, nummer),
    -- Een opdracht heeft altijd een soort, een titel en een uitleg; zonder opdracht zijn ze alle drie leeg.
    CHECK ((opdracht IS NULL) = (opdracht_titel IS NULL) AND (opdracht IS NULL) = (opdracht_uitleg IS NULL))
  );

  -- Wat de app over deze database onthoudt, zoals welke versie van audioboeken.ts erin staat.
  CREATE TABLE meta (
    sleutel TEXT PRIMARY KEY NOT NULL,
    waarde TEXT NOT NULL
  );
  `,

  // 2. Gedownloade audio per hoofdstuk en de luisterpositie per boek. Geen foreign key naar
  // audioboek of hoofdstuk: die worden bij elke nieuwe versie van audioboeken.ts leeggemaakt en
  // opnieuw gevuld, en dan zouden alle downloads en posities meegaan.
  `
  CREATE TABLE audiobestand (
    boek TEXT NOT NULL,                            -- code van het audioboek
    nummer INTEGER NOT NULL CHECK (nummer >= 0),   -- nummer van het hoofdstuk
    url TEXT NOT NULL,                             -- waar het bestand online staat
    lokaal_pad TEXT,                               -- waar het bestand op de telefoon staat, na het downloaden
    grootte_bytes INTEGER CHECK (grootte_bytes IS NULL OR grootte_bytes >= 0),
    duur_seconden INTEGER CHECK (duur_seconden IS NULL OR duur_seconden >= 0),
    download_status TEXT NOT NULL DEFAULT 'wachtend' CHECK (download_status IN ('wachtend', 'bezig', 'klaar', 'mislukt')),
    gedownload_op TEXT,
    verloopt_op TEXT NOT NULL DEFAULT (datetime('now', '+30 days')), -- daarna mag het bestand weg
    PRIMARY KEY (boek, nummer)
  );
  CREATE INDEX audiobestand_status ON audiobestand (download_status);
  CREATE INDEX audiobestand_verloopt ON audiobestand (verloopt_op);

  -- Waar het kind gebleven is, per boek.
  CREATE TABLE luisterpositie (
    boek TEXT PRIMARY KEY NOT NULL,
    nummer INTEGER NOT NULL CHECK (nummer >= 0),
    positie_seconden INTEGER NOT NULL DEFAULT 0 CHECK (positie_seconden >= 0),
    bijgewerkt_op TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `,

  // 3. Stapjes per kind per dag, zoals de stappenteller ze telt. Deltas gaan naar de backend-outbox
  // (zie stappen.ts en src/state/sync.ts).
  `
  CREATE TABLE stappen (
    kind_id TEXT NOT NULL,                         -- UUID van het kind, of een legacy numeriek id als tekst
    datum TEXT NOT NULL,                           -- YYYY-MM-DD, de datum op de telefoon
    aantal INTEGER NOT NULL DEFAULT 0 CHECK (aantal >= 0),
    verstuurd INTEGER NOT NULL DEFAULT 0 CHECK (verstuurd >= 0), -- bevestigd aantal in de backend
    PRIMARY KEY (kind_id, datum)
  );
  `,

  // 4. Retry-veilige stap- en luistertijd-events voor de backend-sync.
  `
  CREATE TABLE additive_outbox (
    event_id TEXT PRIMARY KEY NOT NULL,
    kind_id TEXT NOT NULL,
    datum TEXT NOT NULL,
    delta INTEGER NOT NULL CHECK (delta > 0),
    metric TEXT NOT NULL CHECK (metric IN ('steps', 'listeningSeconds'))
  );

  INSERT INTO additive_outbox (event_id, kind_id, datum, delta, metric)
  SELECT
    lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-' ||
    lower(hex(randomblob(2))) || '-' || lower(hex(randomblob(2))) || '-' ||
    lower(hex(randomblob(6))),
    kind_id,
    datum,
    aantal - verstuurd,
    'steps'
  FROM stappen
  WHERE aantal > verstuurd;
  `,
];
