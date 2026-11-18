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
    code TEXT PRIMARY KEY NOT NULL,                -- dezelfde code als in de tabel audioboek in Supabase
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
];
