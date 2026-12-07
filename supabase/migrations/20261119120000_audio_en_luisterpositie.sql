-- StoryWalk: mp3's per hoofdstuk en de luisterpositie, voor de sync met de database op de telefoon
-- (src/database/syncSupabase.ts).
--
-- Draai dit één keer in Supabase: SQL Editor → New query → dit bestand plakken → Run.
-- Nog een keer draaien kan geen kwaad.
--
-- Hoe het in elkaar zit:
--   audioboek.audiobestand_url  de map waarin de mp3's van dit boek staan, bijvoorbeeld
--                               'https://<opslag>.blob.core.windows.net/boeken/grote-bos/'.
--   hoofdstuk_audio             per hoofdstuk de bestandsnaam van de mp3 in die map. De volledige
--                               url is audiobestand_url + bestandsnaam.
--   voortgang.positie_*         waar het kind in het verhaal gebleven is (hoofdstuk en seconden),
--                               zodat het op een ander toestel verder kan luisteren.
--
-- De mp3's zelf staan nooit in Supabase: de telefoon downloadt ze en bewaart ze alleen lokaal.

-- 1. Bestandsnaam per hoofdstuk -------------------------------------------------------------

create table if not exists public.hoofdstuk_audio (
  boek_id integer not null references public.audioboek (boek_id) on delete cascade,
  -- Zelfde nummer als in src/db/audioboeken.ts: 0, 1, 2, ... in de volgorde van voorlezen.
  nummer integer not null check (nummer >= 0),
  bestandsnaam text not null check (bestandsnaam <> ''),
  duur_seconden integer check (duur_seconden is null or duur_seconden >= 0),
  primary key (boek_id, nummer)
);

-- Iedereen mag lezen, net als audioboek. Schrijven kan alleen via het Supabase-dashboard (of
-- later het admin dashboard met de service-sleutel), niet vanuit de app.
alter table public.hoofdstuk_audio enable row level security;
grant select on public.hoofdstuk_audio to anon, authenticated;
revoke insert, update, delete on public.hoofdstuk_audio from anon, authenticated;

drop policy if exists "iedereen leest hoofdstuk_audio" on public.hoofdstuk_audio;
create policy "iedereen leest hoofdstuk_audio" on public.hoofdstuk_audio
  for select to anon, authenticated using (true);

-- 2. Luisterpositie in voortgang --------------------------------------------------------------
-- Los van voortgang.hoofdstuk: dat is het hoofdstuk dat als volgende wordt voorgelezen en wordt
-- door de app zelf bijgehouden (src/state/database.ts). Deze kolommen zijn alleen voor de speler.

alter table public.voortgang add column if not exists positie_hoofdstuk integer check (positie_hoofdstuk is null or positie_hoofdstuk >= 0);
alter table public.voortgang add column if not exists positie_seconden integer not null default 0 check (positie_seconden >= 0);
-- Wanneer de positie voor het laatst veranderde. Bij de sync wint de nieuwste: telefoon of Supabase.
alter table public.voortgang add column if not exists positie_bijgewerkt_op timestamptz;
