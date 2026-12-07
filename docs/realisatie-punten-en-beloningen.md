# Realisatie: punten en beloningen

## Doel

Een kind krijgt 5 punten als het eigen dagdoel is bereikt. Een puntentoekenning kan per kind en datum maar één keer voorkomen. Een ouder kan de prijs van een beloning aanpassen via `rewards.reward_cost`. De aankoop moet het saldo controleren en de beloning atomisch ontgrendelen.

## Aansluiting op het bestaande UUID-schema

De live database gebruikt `parents`, `children`, `child_step_days`, `rewards` en `child_rewards`. De migraties die `public.account` verwachten zijn legacy en horen niet bij deze database.

De nieuwe migratie `supabase/migrations/20261204150000_punten_en_beloningen_uuid.sql`:

- vult lege `rewards.reward_cost`-waarden met `0` en maakt prijzen niet-negatief;
- voegt `child_point_transactions` toe voor verdiende en uitgegeven punten;
- boekt 5 punten zodra `child_step_days.step_count` het `children.daily_goal` bereikt;
- maakt de purchase-RPC die het kind bij de ouder controleert, saldo en prijs leest, punten afschrijft en `child_rewards` bijwerkt in één transactie;
- voegt `audiobooks.story_code` toe zodat lokale verhaalcodes aan Supabase-UUID’s gekoppeld kunnen worden.

De backend gebruikt de service-role-key alleen server-side. De app verstuurt geen puntensaldo of prijs als vertrouwde waarde bij een aankoop.
De nieuwe UUID-migratie wijzigt geen bestaande RLS-policies. De legacy-migraties kunnen wel tabellen en policies van het oude schema aanmaken of aanpassen; voer ze daarom niet uit op de live database.

## App en backend

- De frontend gebruikt Supabase Auth voor aanmelden en stuurt account- en beloningsverzoeken met het access token naar de StoryWalk-backend.
- Accountstatus, instellingen, verhaalvoortgang, toevoegen/verwijderen van kinderen en accountverwijdering gebruiken de bestaande `/api/sync`-integratie.
- Stap- en luistertijdevents worden met vaste UUID’s in een SQLite-outbox opgeslagen. Een event wordt pas uit die outbox verwijderd als de backend het heeft bevestigd; retries tellen daardoor geen stapjes dubbel. Oude, nog niet bevestigde events uit de vorige outbox worden bij het opstarten overgezet.
- Verhaalcodes worden bij sync omgezet naar audiobook-UUID’s en bij het ophalen weer naar lokale codes.
- De beloningscatalogus, kindbalans, ontgrendelde beloningen en aankoop lopen via de backend; de aankoop wordt in de database-RPC atomisch afgehandeld.

## Uitvoervolgorde

1. Maak een testproject of testdatabase en controleer de bestaande `audiobooks`-titels en `rewards.reward_cost`-waarden.
2. Koppel `audiobooks.story_code` aan `grote-bos`, `maanbos` en `kleine-rivier`. De migratie vult codes automatisch alleen in als de bekende titel uniek voorkomt; controleer afwijkende titels handmatig.
3. Voer de nieuwe UUID-migratie uit in de testomgeving. Voer de legacy-migraties `20261113120000_koppeling_app.sql` en `20261203120000_punten_en_beloningen.sql` niet uit.
4. Deploy `storywalk-backend` met `SUPABASE_URL` en `SUPABASE_SERVICE_ROLE_KEY` als servergeheimen.
5. Configureer in de frontend `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` en `EXPO_PUBLIC_BACKEND_URL`.
6. Test aanmelden, kind toevoegen/verwijderen, offline stappen en luistertijd synchroniseren, verhaalvoortgang, dagdoelpunten, aankoop met onvoldoende saldo, aankoop, herhaalde aankoop en synchronisatie na een netwerkonderbreking.
7. Pas na geslaagde test- en backupcontrole dezelfde migratie toe op productie.

## Controle en resterende operationele stappen

De migratie is als bestand voorbereid, maar niet uitgevoerd op Supabase. Ook is de backend niet vanaf deze werkplek naar een server gedeployed. De productieomgeving is dus niet gewijzigd. Een prijs van `0` betekent gratis; controleer de beloningsprijzen voordat je de functie voor gebruikers vrijgeeft.
