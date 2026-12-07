// De opbouw (tabellen) van de database op de telefoon, een SQLite-bestand per toestel. Bij het
// opstarten voert de app de migraties uit die op dat toestel nog niet zijn gedraaid (zie local.ts).
//
// Wil je de opbouw veranderen, zet dan een nieuwe migratie onderaan de lijst. Pas een migratie die
// al in git staat niet meer aan en verwijder er geen: een telefoon die hem al heeft uitgevoerd, doet
// dat niet opnieuw en zou de wijziging missen.
//
// Catalogusdata komt van de backend; de oudere storytabellen blijven alleen voor migratiecompatibiliteit bestaan.
export const MIGRATIONS: string[] = [
  // 1. Legacy story catalog schema; retained because existing local databases already ran it.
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

  -- Legacy metadata table retained for compatibility with earlier app versions.
  CREATE TABLE meta (
    sleutel TEXT PRIMARY KEY NOT NULL,
    waarde TEXT NOT NULL
  );
  `,

  // 2. Legacyhoofdstukaudio en luisterpositie. Migration 7 verwijdert deze tabellen; playback van
  // een compleet audioboek staat vanaf migration 6 in audiobook_playback_positions.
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
  // 3. Legacy step totals retained for existing account snapshots and database compatibility.
  `
  CREATE TABLE stappen (
    kind_id TEXT NOT NULL,                         -- id van het kind: nieuwe UUID of oud account_id als tekst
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
  // 4. Listening totals and legacy story progress kept for backward compatibility.
  `
  -- Seconden voorgelezen per kind per dag.
  CREATE TABLE luistertijd (
    kind_id TEXT NOT NULL,                         -- account_id in Supabase, als tekst
    datum TEXT NOT NULL,                           -- YYYY-MM-DD, de datum op de telefoon
    seconden INTEGER NOT NULL DEFAULT 0 CHECK (seconden >= 0),
    verstuurd INTEGER NOT NULL DEFAULT 0 CHECK (verstuurd >= 0), -- het aantal dat al in Supabase staat
    PRIMARY KEY (kind_id, datum)
  );

  -- Per kind en verhaal: waar het kind is, zoals de tabel voortgang in Supabase (één rij per verhaal).
  CREATE TABLE voortgang (
    kind_id TEXT NOT NULL,
    boek TEXT NOT NULL,                            -- legacy audiobook code
    hoofdstuk INTEGER NOT NULL DEFAULT 0 CHECK (hoofdstuk >= 0), -- het hoofdstuk dat als volgende wordt voorgelezen
    gespaarde_stappen INTEGER NOT NULL DEFAULT 0 CHECK (gespaarde_stappen >= 0),
    uitgeluisterd INTEGER NOT NULL DEFAULT 0 CHECK (uitgeluisterd IN (0, 1)),
    sticker_op TEXT,                               -- wanneer het kind de sticker kreeg (ISO); leeg = geen sticker
    -- Telt op bij elke wijziging op dit toestel. 'verstuurd' is de wijziging die in Supabase staat;
    -- verschillen ze, dan moet de rij nog verstuurd worden.
    wijziging INTEGER NOT NULL DEFAULT 0,
    verstuurd INTEGER NOT NULL DEFAULT 0,
    -- Of sticker_op al in Supabase staat. Alleen een nieuwe sticker stuurt zijn datum mee, zodat de
    -- datum in Supabase blijft zoals hij was.
    sticker_verstuurd INTEGER NOT NULL DEFAULT 0 CHECK (sticker_verstuurd IN (0, 1)),
    PRIMARY KEY (kind_id, boek)
  );

  `,

  // 5. DTO-cache en offline kopieën van de accountgegevens. De app_state-cache bewaart ook velden
  // die niet in de tabellen uit het datamodel zitten, zoals dagelijkse stapjes en verhaalinstellingen.
  `
  CREATE TABLE sync_cache (
    parent_id TEXT PRIMARY KEY NOT NULL,
    state_json TEXT NOT NULL,
    remote_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE local_parents (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE local_children (
    id TEXT PRIMARY KEY NOT NULL,
    parent_id TEXT NOT NULL REFERENCES local_parents(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    total_steps INTEGER NOT NULL DEFAULT 0,
    avatar TEXT,
    daily_goal INTEGER NOT NULL DEFAULT 500,
    balance_tasks INTEGER NOT NULL DEFAULT 1,
    fast_tasks INTEGER NOT NULL DEFAULT 0,
    active_audiobook_code TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX local_children_parent_id ON local_children(parent_id);

  CREATE TABLE local_audiobooks (
    id TEXT PRIMARY KEY NOT NULL,
    code TEXT UNIQUE,
    title TEXT NOT NULL,
    description TEXT,
    cover_image_path TEXT,
    storage_path TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    cached_at TEXT NOT NULL
  );

  CREATE TABLE local_audiobook_progress (
    child_id TEXT NOT NULL REFERENCES local_children(id) ON DELETE CASCADE,
    audiobook_id TEXT NOT NULL REFERENCES local_audiobooks(id) ON DELETE CASCADE,
    progress_seconds INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    last_listened_at TEXT,
    updated_at TEXT NOT NULL,
    chapter_index INTEGER NOT NULL DEFAULT 0,
    saved_steps INTEGER NOT NULL DEFAULT 0,
    sticker_earned_at TEXT,
    sync_status TEXT NOT NULL DEFAULT 'synced' CHECK (sync_status IN ('synced', 'pending', 'failed')),
    PRIMARY KEY (child_id, audiobook_id)
  );
  CREATE INDEX local_progress_child_id ON local_audiobook_progress(child_id);

  CREATE TABLE local_child_listening_days (
    child_id TEXT NOT NULL REFERENCES local_children(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    seconds INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (child_id, date)
  );

  CREATE TABLE local_child_audiobook_unlocks (
    child_id TEXT NOT NULL REFERENCES local_children(id) ON DELETE CASCADE,
    audiobook_id TEXT NOT NULL REFERENCES local_audiobooks(id) ON DELETE CASCADE,
    seen_at TEXT NOT NULL,
    PRIMARY KEY (child_id, audiobook_id)
  );

  CREATE TABLE local_child_audiobook_goals (
    id TEXT PRIMARY KEY NOT NULL,
    child_id TEXT NOT NULL REFERENCES local_children(id) ON DELETE CASCADE,
    audiobook_id TEXT NOT NULL REFERENCES local_audiobooks(id) ON DELETE CASCADE,
    target_total_steps INTEGER NOT NULL CHECK (target_total_steps > 0),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'achieved', 'cancelled')),
    created_at TEXT NOT NULL,
    achieved_at TEXT,
    sync_status TEXT NOT NULL DEFAULT 'synced' CHECK (sync_status IN ('synced', 'pending', 'failed'))
  );
  CREATE UNIQUE INDEX one_local_active_goal_per_child
    ON local_child_audiobook_goals(child_id) WHERE status = 'active';

  CREATE TABLE downloaded_audiobooks (
    audiobook_id TEXT PRIMARY KEY NOT NULL REFERENCES local_audiobooks(id) ON DELETE CASCADE,
    parent_id TEXT NOT NULL REFERENCES local_parents(id) ON DELETE CASCADE,
    local_file_path TEXT NOT NULL,
    downloaded_at TEXT NOT NULL,
    download_status TEXT NOT NULL DEFAULT 'completed'
      CHECK (download_status IN ('downloading', 'completed', 'failed'))
  );
  CREATE INDEX downloaded_audiobooks_parent_id ON downloaded_audiobooks(parent_id);

  CREATE TABLE local_rewards (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    reward_type TEXT NOT NULL CHECK (reward_type IN ('character', 'cosmetic', 'sticker')),
    model_asset_key TEXT,
    sticker_asset_key TEXT
  );

  CREATE TABLE local_child_rewards (
    child_id TEXT NOT NULL REFERENCES local_children(id) ON DELETE CASCADE,
    reward_id TEXT NOT NULL REFERENCES local_rewards(id) ON DELETE CASCADE,
    unlocked_at TEXT NOT NULL,
    sync_status TEXT NOT NULL DEFAULT 'synced' CHECK (sync_status IN ('synced', 'pending', 'failed')),
    PRIMARY KEY (child_id, reward_id)
  );
  CREATE INDEX local_rewards_child_id ON local_child_rewards(child_id);
  `,

  // 6. Catalogusmetadata, hele-audioboekdownloads en playbackposities uit de NestJS API.
  `
  CREATE TABLE audiobook_catalog (
    code TEXT PRIMARY KEY NOT NULL,
    remote_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    cover_image_path TEXT,
    duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 0),
    file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes >= 0),
    cached_at TEXT NOT NULL
  );

  CREATE TABLE audiobook_downloads (
    parent_id TEXT NOT NULL,
    book_code TEXT NOT NULL,
    local_file_uri TEXT,
    file_size_bytes INTEGER,
    downloaded_at TEXT,
    download_status TEXT NOT NULL DEFAULT 'failed'
      CHECK (download_status IN ('downloading', 'completed', 'failed')),
    PRIMARY KEY (parent_id, book_code)
  );

  CREATE TABLE audiobook_playback_positions (
    child_id TEXT NOT NULL,
    book_code TEXT NOT NULL,
    position_seconds INTEGER NOT NULL DEFAULT 0 CHECK (position_seconds >= 0),
    updated_at TEXT NOT NULL,
    sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('pending', 'synced')),
    PRIMARY KEY (child_id, book_code)
  );
  CREATE INDEX audiobook_playback_sync ON audiobook_playback_positions(sync_status, child_id);
  `,

  // 7. Verwijder de oude downloadtabellen met losse hoofdstukbestanden en audio-BLOBs.
  `
  DROP TABLE IF EXISTS audio_blob;
  DROP TABLE IF EXISTS luisterpositie;
  DROP TABLE IF EXISTS audiobestand;
  `,

  // 8. Durable, idempotent outbox for additive step and listening-time events.
  `
  CREATE TABLE pending_additive_events (
    event_id TEXT PRIMARY KEY NOT NULL,
    child_id TEXT NOT NULL,
    event_date TEXT NOT NULL,
    metric TEXT NOT NULL CHECK (metric IN ('steps', 'listeningSeconds')),
    delta INTEGER NOT NULL CHECK (delta > 0 AND delta <= 2147483647)
  );
  CREATE INDEX pending_additive_events_child_date
    ON pending_additive_events(child_id, event_date, metric);
  `,

  // 9. Audiobooks stored only on this device, plus a local-only selected book per child.
  `
  CREATE TABLE device_audiobooks (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    audio_uri TEXT NOT NULL,
    cover_uri TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
    created_at TEXT NOT NULL
  );

  CREATE TABLE device_audiobook_selections (
    child_id TEXT PRIMARY KEY NOT NULL,
    audiobook_id TEXT NOT NULL REFERENCES device_audiobooks(id) ON DELETE CASCADE
  );
  `,

  // 10. Audiobooks blocked for a child on this device; books without a row stay allowed.
  `
  CREATE TABLE device_child_audiobook_blocks (
    child_id TEXT NOT NULL,
    audiobook_id TEXT NOT NULL,
    PRIMARY KEY (child_id, audiobook_id)
  );
  `,
  // 9. An empty local cache is not a valid baseline for interpreting server-side deletions.
  `
  ALTER TABLE sync_cache
    ADD COLUMN remote_initialized INTEGER NOT NULL DEFAULT 1 CHECK (remote_initialized IN (0, 1));
  `,

];
