# StoryWalk

StoryWalk is een app waarin kinderen complete luisterboeken uit een live catalogus kunnen kiezen en afspelen. Ouders beheren het account en kunnen audioboeken uploaden. De luisterpositie wordt lokaal bewaard en met het account gesynchroniseerd.

Gebouwd met Expo SDK 58, Expo Router en TypeScript.

## Starten

```bash
npm install
cp .env.example .env      # en vul de Supabase-gegevens in, zie Database
npx expo start
```

Open de app daarna in Expo Go, een development build of de browser (`w`). Afspelen en uploaden vereisen een bereikbare backend.

```bash
npx expo run:android      # lokaal, met Android Studio
# of in de cloud
npx eas-cli@latest build --profile development --platform android
```

Na het wijzigen van `babel.config.js`, `metro.config.js` of `tailwind.config.js` start je Metro opnieuw met `npx expo start -c`.

## Accounts

Ouders maken een account met naam, e-mailadres en wachtwoord (`src/app/registreren.tsx`) of loggen in (`src/app/inloggen.tsx`). Daarna kijkt het beginscherm (`src/app/index.tsx`) wat er nog ontbreekt en stuurt de ouder daarheen: een eerste kind (`src/app/eerste-kind.tsx`) en een pincode voor de ouderomgeving (`src/app/pincode.tsx`). Stopt de ouder halverwege, dan gaat de app de volgende keer verder waar die was.

Verwijderen gaat via de tab Ouders:
- **Kind:** bij Kindaccount beheren.
- **Account:** bij Ouderlijk toezicht, met het wachtwoord. Het account gaat samen met alle kinderen weg.

Accounts lopen via Supabase Auth (`src/state/accounts.ts`), dus een ouder kan op elke telefoon inloggen. Het wachtwoord bewaart Supabase alleen als hash. Bestaat het e-mailadres al, dan kan de ouder vanaf het registratiescherm door naar inloggen; klopt het wachtwoord, dan gaat de app gewoon verder met dat account.

De pincode hoort bij de ouder op dat toestel en gaat niet naar de database. Op een nieuwe telefoon kiest de ouder er na het inloggen een, en bij uitloggen wordt hij gewist. Wie de pincode vergeet, kiest een nieuwe met het wachtwoord van het account (`src/app/pincode-vergeten.tsx`).

## Beveiliging

**Afgeschermde schermen** (`src/app/_layout.tsx`). Met `Stack.Protected` van Expo Router mag je alleen een scherm zien als je daar toegang toe hebt. Anders toont de app het scherm niet en stuurt hij door naar het beginscherm, dat bepaalt waar je wel heen mag.

| Scherm | Wie |
| --- | --- |
| `welkom`, `inloggen`, `registreren` | alleen zonder account |
| `eerste-kind`, `pincode` | ingelogd, ook als het kind of de pincode nog ontbreekt |
| alle andere schermen | ingelogd, met een pincode op dit toestel |

De derde groep wordt niet met de hand bijgehouden: elk scherm dat niet in de eerste twee lijsten staat, valt eronder. Een nieuw scherm is dus vanzelf afgeschermd. Wil je een scherm open maken, zet het dan in `PUBLIC` of `SETUP`.

**Opnieuw beginnen bij in- en uitloggen.** Inloggen, uitloggen, een verlopen login en een onbekend adres komen allemaal uit op het beginscherm (`src/app/index.tsx`). Dat wist de navigatiegeschiedenis, zodat 'terug' nooit naar een scherm van daarvoor gaat. Kindschermen (`/kind/[id]/...`) controleren daarnaast of het kind bij het ingelogde account hoort.

**Ouderomgeving.**
- Zit achter de pincode, en gaat weer op slot zodra je haar verlaat of zodra de app naar de achtergrond gaat.
- Uitzondering: een systeemvenster dat de app zelf opent, zoals de vraag om de locatie (`allowSystemDialog` in `src/state/AppState.tsx`). Op Android telt zo'n venster als 'naar de achtergrond', en anders zou de ouderomgeving midden in de vraag op slot gaan. Is de app tijdens zo'n venster langer dan een minuut weg, dan gaat ze bij terugkomst alsnog op slot.
- Na elke 5 foute pincodes volgt een wachttijd: 30 seconden, dan steeds twee keer zo lang, tot 15 minuten. Die wachttijd blijft staan als je het scherm verlaat of de app afsluit.
- Voor de oudercode wijzigen is de huidige oudercode nodig, voor het account verwijderen het wachtwoord.

**Op het toestel.** De login (de tokens van Supabase) en de pincode staan in de beveiligde opslag van de telefoon (`expo-secure-store`, zie `authStorage` in `src/state/storage.ts`). iOS bewaart die opslag ook als de app wordt verwijderd. Daarom wist de app bij de eerste start na installeren een achtergebleven login: wie de app verwijdert, is uitgelogd, en kan zo ook de wachttijd na foute pincodes niet omzeilen. In de browser bestaat de beveiligde opslag niet; daar staan ze in gewone opslag. De browser is alleen om te ontwikkelen (zie TestFlight).

**In de database.** Row Level Security staat aan op de tabellen met accountgegevens. De app gebruikt alleen de Supabase publishable key voor Supabase Auth. Accountgegevens gaan via de NestJS-backend met het Supabase access token; de app schrijft ze niet rechtstreeks naar Supabase en bevat nooit een service-role key of Azure-sleutel.

## Database

De app gebruikt [Supabase](https://supabase.com). Eenmalig instellen:

1. Zet in `.env` de project-URL en de **publishable key** (Supabase → Project Settings → API Keys), plus `EXPO_PUBLIC_BACKEND_URL` met de basis-URL van de NestJS-backend. API-paden bevatten zelf al `/api`. Gebruik nooit een secret/service-role key in de app. `.env` staat niet in git; deel de waarden zelf met je team.
2. Voer in Supabase SQL Editor de migraties in volgorde uit: `20261113120000_koppeling_app.sql`, `20261125120000_backend_sync.sql`, `20261126093000_playback_position_backend_sync.sql` en `20261127000000_use_audiobook_uuids.sql`. Ze zetten de login en het UUID-datamodel op, plus de beveiligde synchronisatie van app- en luisterpositiegegevens.
3. Start Expo opnieuw (`npx expo start -c`), zodat de waarden uit `.env` worden ingelezen.

| Tabel | Wat erin staat |
| --- | --- |
| `parents` | ouderprofiel gekoppeld aan dezelfde UUID als Supabase Auth; de PIN blijft op het toestel en wordt niet als platte tekst gesynchroniseerd |
| `children` | UUID-profielen met ouder en naam; sommige oudere gameplaykolommen blijven voor databasecompatibiliteit |
| `audiobooks` | live catalogusmetadata met een servergegenereerde UUID |
| `audiobook_progress` | playbackpositie per kind en boek |
| `child_listening_days` | dagelijkse luistertijd |
| `child_step_days`, `child_audiobook_goals`, `rewards`, `child_rewards` | legacy-tabellen die voor compatibiliteit behouden blijven |
| `parents.app_state` | versie-gecontroleerde app-snapshot voor velden die niet in het oorspronkelijke schema stonden |

De legacy-tabellen `account`, `ouderlijk_toezicht` en de overige tabellen blijven staan voor compatibiliteit met bestaande deployments; de nieuwe app gebruikt ze niet meer voor synchronisatie.

Appgegevens en luisterposities synchroniseren via de NestJS API (`POST /api/sync`); de app-client roept geen Supabase-tabellen rechtstreeks aan. Stuur bij iedere API-aanvraag het Supabase access token als `Authorization: Bearer <token>`. De API gebruikt beveiligde databasefuncties om gegevens op te halen, samen te voegen of op te slaan. De app-toestand gebruikt een revisie-gecontroleerde merge; luisterposities worden per kind en boek op tijdstempel samengevoegd. Op het toestel bewaart SQLite de offline kopie. Bij verbindingsfouten blijven wijzigingen lokaal bewaard en worden ze bij een volgende poging verstuurd; markeer wijzigingen pas als gesynchroniseerd nadat de API de merge heeft bevestigd. Accountverwijdering loopt ook via `POST /api/sync` (`action: "delete-account"`). Inloggen zelf blijft via Supabase Auth lopen.
De productieomgeving gebruikt het UUID-schema met `parents`, `children`, `child_step_days`, `child_audiobook_goals`, `child_audiobook_unlocks`, `child_listening_days`, `rewards` en `child_rewards`. De frontend meldt zich aan bij Supabase Auth, maar haalt accountgegevens en beloningen via de NestJS-backend op. De service-role-key blijft uitsluitend op de server.

**Belangrijk:** `20261113120000_koppeling_app.sql` en `20261203120000_punten_en_beloningen.sql` zijn legacy-migraties voor het oude `account`-schema. Voer die niet uit op de huidige database. De eerdere fout `relation "public.account" does not exist` komt doordat die migratie niet bij het live schema hoort. Gebruik alleen de nieuwe UUID-migratie nadat die eerst in een testproject is gecontroleerd:

1. Configureer in de app `.env` met `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` (publishable key) en `EXPO_PUBLIC_STORYWALK_API_URL` (basis-URL van de gedeployde backend).
2. Controleer en voer `supabase/migrations/20261204150000_punten_en_beloningen_uuid.sql` uit in een testdatabase. De migratie gebruikt `rewards.reward_cost`, vult lege prijzen met `0`, voegt de transactietabel en dagelijkse puntentoekenning toe, en maakt de aankoopfunctie voor de server.
3. Controleer daarna `audiobooks.story_code`. De migratie koppelt de huidige lokale verhaalcodes aan de unieke titels `Pip en het grote bos`, `Het maanbos` en `De kleine rivier`. Als een titel afwijkt, koppel de betreffende rij handmatig met de juiste code (`grote-bos`, `maanbos` of `kleine-rivier`) voordat de app wordt getest.
4. Deploy de backend uit `storywalk-backend` en configureer daar `SUPABASE_URL` en `SUPABASE_SERVICE_ROLE_KEY`. Zet de service-role-key nooit in Expo of `.env` van de frontend.
5. Test registratie/inloggen, kind toevoegen/verwijderen, offline stappen synchroniseren, verhaalvoortgang en beloningaankopen in de testomgeving. Voer pas na die controle de migratie uit op productie.
6. Start Expo opnieuw (`npx expo start -c`) zodat de nieuwe API-URL wordt ingelezen.

Punten worden server-side toegekend: 5 punten wanneer de opgeslagen stapjes op de datum van een kind het door de ouder ingestelde dagdoel bereiken, maximaal één keer per kind per datum. Aankopen controleren eigenaarschap en saldo en boeken de uitgave plus ontgrendeling atomisch. Prijzen staan in `rewards.reward_cost`; een lege prijs wordt door de migratie `0` (gratis).

**Synchronisatie en offline gebruik.** Profiel- en voortgangswijzigingen gaan via `POST /api/sync`. Kinderen toevoegen/verwijderen en lopen/luisteren kunnen offline; de wijzigingen worden lokaal bewaard en later gesynchroniseerd. Stap- en luistertijdevents worden in SQLite in een outbox opgeslagen met een stabiele UUID; pas na bevestiging door de backend worden ze lokaal als verwerkt gemarkeerd. Hierdoor kan de app na een netwerkfout veilig opnieuw proberen zonder stappen dubbel te tellen. Beloningen kopen en aanmelden vereisen internet. De backend gebruikt de bestaande `sync_storywalk_*` RPC's met service-role-rechten.

`audiobooks.story_code` koppelt de UUID’s van de backendcatalogus aan de verhaalcodes uit `src/db/audioboeken.ts`. De verhaalinhoud blijft lokaal in SQLite; alleen voortgang, ontgrendelingen en metadata worden gesynchroniseerd.

Zie [de realisatie en uitvoervolgorde](./docs/realisatie-punten-en-beloningen.md) voor de technische onderdelen en teststappen.

## TestFlight

StoryWalk wordt alleen via TestFlight uitgebracht, voor iPhone. De browser en Expo Go zijn alleen om te ontwikkelen.

Bouw je de app met EAS Build, dan gaat `.env` niet mee, omdat dat bestand niet in git staat. Zet daarom `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` en `EXPO_PUBLIC_STORYWALK_API_URL` op expo.dev bij het project onder Environment variables:
- environment `production`;
- zichtbaarheid Plain text of Sensitive, niet Secret: een geheime variabele kan niet in de app terechtkomen.

Geef het buildprofiel in `eas.json` `"environment": "production"`. Bouw je zelf met Xcode, dan leest Metro `.env` gewoon in. Stel ook `EXPO_PUBLIC_BACKEND_URL` in voor de NestJS API.

## Styling

De schermen gebruiken NativeWind 4 met Tailwind CSS 3. Gebruik `className`-utilities voor layout, kleuren en typografie. Alleen runtime-waarden die tijdens het gebruik worden berekend, zoals voortgangspercentages en gemeten posities, blijven als React Native `style`-waarden staan.

- De kleuren staan zowel in `src/theme.ts` als in `tailwind.config.js`. Houd ze gelijk.
- Klassen die in code worden samengesteld, zoals `text-[${size}px]`, werken alleen als ze in de `safelist` van `tailwind.config.js` staan.
- Geef een afbeelding (`Image` uit `src/components/NativeWindImage.tsx`) óf `className` óf `style`, niet allebei. In de browser valt de afbeelding anders weg.
- Twee klassen voor dezelfde eigenschap, zoals `text-sm` en `text-[13px]` of `text-ink` en `text-danger`, winnen op volgorde in de CSS, niet op volgorde in `className`. `Txt` houdt daar zelf rekening mee: een eigen kleur, lettertype, grootte of regelhoogte vervangt die van de variant.

## Wat zit erin

| Requirement | Waar |
| --- | --- |
| Accountsysteem | `src/app/registreren.tsx` en `src/app/inloggen.tsx`: ouder registreert met naam, e-mailadres en wachtwoord, maakt daarna een eerste kindprofiel (`src/app/eerste-kind.tsx`) en kiest een pincode (`src/app/pincode.tsx`), en logt daarna in en uit. Accounts lopen via Supabase Auth (`src/state/accounts.ts`, zie Database) |
| Ouderlijk toezicht | De ouderomgeving (`src/app/ouder/(tabs)/`) bevat Vandaag, de live luisterboekcatalogus, Locatie en accountinstellingen. Ouders beheren profielen via `src/app/ouder/kind.tsx` en hun account via `src/app/ouder/toezicht.tsx`. |
| Kindportaal | `src/app/kind/[id]/(tabs)/` toont de live luisterboeken en 3D-schatten. |
| Audioboeken afspelen | `src/app/kind/[id]/luisteren.tsx` speelt één compleet audiobestand af, ondersteunt pauzeren, 15 seconden terug/vooruit en offline downloaden. De luisterpositie wordt in seconden via de NestJS API gesynchroniseerd. |
| Audioboeken uploaden | `src/app/ouder/(tabs)/upload.tsx` stuurt titel, beschrijving, één compleet audiobestand en omslag naar `POST /api/audiobooks/upload`. De backend maakt de UUID en bepaalt speelduur en bestandsgrootte. Zie `BACKEND_AUDIOBOOK_UPLOAD_HANDOFF.md`. |
| Live catalogus | De app haalt metadata op via `GET /api/audiobooks` en bewaart de laatste catalogus in SQLite voor offline weergave. Er worden geen audioboeken of verhaalteksten in de app meegeleverd. |
| Ouderlijk toezicht | 'Voor ouders' en de pincode openen de ouderomgeving (`src/app/ouder/(tabs)/`): Vandaag, Verhalen, Locatie (een kaart, zie Locatie) en het ouderoverzicht met stapjes, luistertijd en dagdoel. Daaronder `src/app/ouder/kind.tsx` (profiel, opdrachten, kinderen toevoegen en verwijderen) en `src/app/ouder/toezicht.tsx` (oudercode wijzigen, luistertijd, privacy, uitloggen en account verwijderen). Afgeschermde schermen en de beveiliging van de ouderomgeving: zie Beveiliging |
| Gebruiksvriendelijke interface | Een eigen kindportaal (`src/app/kind/[id]/(tabs)/`) met grote plaatjes: het avonturenpad, een stickerboek en de beloningen (3D-modellen/stickers), en een tabbalk met plaatjes in plaats van woorden. Voetjes in plaats van getallen en voorleesknoppen voor kinderen die nog niet lezen |
| Audioboeken afspelen | `src/app/kind/[id]/luisteren.tsx`: luisterboekspeler met pauze, 15 seconden terug of vooruit en een hoofdstukkenlijst. Voorlezen gaat met `expo-speech` in het Nederlands (`src/hooks/useReader.ts`) |
| Voortgang bijhouden | `src/state/AppState.tsx`: hoofdstuk per verhaal, stapjes en luistertijd per dag en stickers, per account opgeslagen in Supabase (`src/state/database.ts`) met een kopie op het toestel |
| Stappenteller | `src/hooks/useStepCounter.ts` met `Pedometer` uit `expo-sensors` |
| Punten en beloningen | Een kind verdient 5 punten wanneer het zijn eigen, ouder-instelbare dagdoel haalt (maximaal eenmaal per dag). De punten en beloningen worden per kind bijgehouden; aankopen worden online en atomisch verwerkt via Supabase |
| Audioboeken ontgrendelen | `open_bij_stappen` per boek in `src/db/audioboeken.ts`: nieuwe verhalen gaan open na een totaal aantal stapjes, en het kind ziet dan 'Hoera, een nieuw verhaal!' (`src/app/kind/[id]/nieuw-verhaal.tsx`) |

## Navigatie

```
Welkom ── Account maken (naam, e-mailadres en wachtwoord) ──┐
       ── Inloggen ─────────────────────────────────────────┴──> wat ontbreekt er nog?
                                                                   geen kind ──> eerste kind toevoegen
                                                                   geen pincode op dit toestel ──> pincode kiezen
                                                                   niets ──> Wie gaat er lopen?

Wie gaat er luisteren? ── kind ──> KINDPORTAAL   tabbalk: Luisterboeken | Schatten
Wie gaat er lopen? ── kind ──> KINDPORTAAL   tabbalk: Avontuur | Stickers | Beloningen
                   ── Voor ouders ──> pincode ──> OUDEROMGEVING   tabbalk: Vandaag | Verhalen | Locatie | Ouders
                                      pincode vergeten ──> wachtwoord van het account ──> nieuwe pincode

Kindportaal
  Avontuur     verhaal kiezen op het pad, Ga lopen ──> Loopmodus ──> Opdracht ──> Goed gedaan! (sticker)
  Stickers     volgende sticker, voetjes van vandaag en het stickerboek
  Beloningen   modellen en stickers ontgrendelen met punten
  figuurtje linksboven ──> Wie gaat er lopen?
  genoeg stapjes voor een nieuw verhaal ──> Hoera, een nieuw verhaal!
  Luisterboeken   live catalogus ──> compleet audioboek luisteren / offline bewaren
  Schatten        3D-modellen om rond te draaien
  figuurtje linksboven ──> kind kiezen

Ouderomgeving
  Vandaag    luistertijd en geselecteerd luisterboek
  Verhalen   live catalogus bekijken, uploaden en afspelen
  Locatie    kaart met waar je nu bent, het adres en hoe precies (de route komt nog)
  Ouders     overzicht ──> Kindaccount beheren (ook kind verwijderen) / Ouderlijk toezicht (uitloggen, account verwijderen)
  figuurtje rechtsboven ──> ander kind bekijken
  slotje ──> vergrendelen, terug naar Wie gaat er lopen?
```

Wie de ouderomgeving verlaat, moet de volgende keer opnieuw de pincode invullen. Welke schermen wie mag zien, staat onder Beveiliging.

## Structuur

```
src/
  app/                 schermen (Expo Router)
    _layout.tsx        wie welk scherm mag zien (zie Beveiliging)
    index.tsx          beginscherm: stuurt door naar wat er nog ontbreekt
    +not-found.tsx     onbekend adres: naar het beginscherm
    welkom.tsx, registreren.tsx, inloggen.tsx
    eerste-kind.tsx, pincode.tsx, pincode-vergeten.tsx
    kind/              kind kiezen
      [id]/(tabs)/     kindportaal: avonturenpad, stickerboek en beloningen
      [id]/            loopmodus, opdracht, beloning, nieuw verhaal, luisterboek
      [id]/(tabs)/     live luisterboeken en schatten
      [id]/            complete-audioboekspeler
    ouder/(tabs)/      ouderomgeving: Vandaag, Verhalen, Locatie, ouderoverzicht
    ouder/             kindaccount, ouderlijk toezicht
  components/          knoppen, invulvelden, iconen, tabbalk, pincode, kaart en ouderonderdelen
  data/                illustraties, datums en tijdsformattering
  db/                  SQLite-cache, catalogusmetadata, downloadstatus en luisterposities
  hooks/               voorlezen en locatie
  state/               app-status, DTO's, accounts, NestJS API, synchronisatie en opslag op het toestel
  theme.ts             kleuren en lettertypes
modules/storywalk-step-counter/
                      Expo-module voor native loopstatus en sessiestappen
plugins/               native manifestconfiguratie voor de Android-loopservice
supabase/migrations/   tabellen, functies en beveiliging van de database
supabase/functions/    bestaande Edge Functions (de app gebruikt voor API-verkeer de NestJS-backend)
```

## Audioboekcatalogus

De backend is de bron van waarheid voor audioboeken. Na inloggen haalt de app de live catalogus op via `GET /api/audiobooks`; SQLite bewaart de laatst opgehaalde metadata zodat de lijst offline zichtbaar blijft. De app bevat geen hard-coded boeken, hoofdstukken of verhaalteksten. Oude gebundelde verhaalrijen worden bij het opstarten uit de legacy-SQLite-tabellen verwijderd. Bij een succesvolle catalogusrefresh worden verwijderde boeken, downloads en luisterposities ook van het toestel verwijderd.

| Bestand | Wat erin staat |
| --- | --- |
| `src/db/migrations.ts` | de opbouw van de database (tabellen) |
| `src/db/local.ts` | lokale SQLite-migraties en schemaherstel |
| `src/db/audiobookStore.ts` | metadata-cache, downloadstatus, lokale bestands-URI en luisterpositie (geen SAS-URL of audiobytes) |
| `src/state/audiobooks.ts` | catalogus verversen, audio streamen en offline downloaden |

**Een boek toevoegen** doe je via de ouderomgeving → Verhalen → Audioboek uploaden. De backend slaat de metadata en bestanden op; bij de volgende catalogusrefresh verschijnt het boek op de apparaten. Verwijderde boeken en hun lokale downloads/luisterposities worden bij een succesvolle refresh opgeruimd.

### Loopdetectie en audio op het vergrendelscherm

Tik op afspelen om de loopdetectie te starten. Het bestaande Expo Audio-luisterboek start zodra lopen wordt gedetecteerd. Wanneer het toestel vijf seconden achtereen stil wordt gemeld, pauzeert het boek; bij een nieuwe loopmelding hervat het op de bestaande positie. De native `CMPedometer`/`TYPE_STEP_COUNTER` sessietelling wordt opgeteld bij de dagstappen. Een handmatige pauze blijft behouden en wordt niet door loopdetectie ongedaan gemaakt.

- **Android:** `modules/storywalk-step-counter` gebruikt Google Play Services Activity Recognition-transities (`WALKING`/`STILL`) voor de loopstatus en Android `Sensor.TYPE_STEP_COUNTER` voor de sessiestappen. Als de stappenteller ontbreekt maar Activity Recognition beschikbaar is, kan de audio nog wel op lopen reageren, maar worden er geen stappen opgeteld. Een foreground service verwerkt die gebeurtenissen en toont de blijvende melding “StoryWalk telt stappen”. De dienst koppelt aan de bestaande Expo Audio MediaSession om afspelen/pauzeren ook te kunnen aansturen als JavaScript niet actief is. Voor Activity Recognition moet de gebruiker fysieke activiteit toestaan; Android kan de melding apart verbergen als meldingen zijn geweigerd. Android-fabrikanten kunnen achtergrondservices alsnog beperken, dus controleer dit op fysieke toestellen en laat batterijgebruik voor StoryWalk op onbeperkt staan als een toestel de dienst agressief stopt.
- **iPhone:** `CMPedometer` levert stappen en pauze-/hervatevenementen van de gebruiker. De app ververst de sessiestappen bij terugkeer naar de voorgrond. iOS kan de app tijdens achtergrond-audio opschorten en garandeert niet dat Core Motion live callbacks blijven leveren of dat loopstatus op tijd wordt verwerkt terwijl de app is opgeschort. Achtergrond-audio is geen algemene achtergrond-executiegarantie; automatische pauze en hervatting met een vergrendeld scherm zijn daarom best-effort op iOS. Er wordt geen stille audio of andere keep-alive-truc gebruikt.

`expo-audio` is geconfigureerd met `enableBackgroundPlayback: true` en gebruikt de bestaande speler voor lock-screen controls. De native loopmodule, Android-service/receiver en iOS Core Motion-code zijn onderdeel van de app-binary. Na wijzigingen daaraan is een nieuwe EAS development build nodig (en voor een lokale native build opnieuw prebuild/run); een Metro-herstart of reload is niet voldoende. Alleen JavaScript-wijzigingen kunnen via Metro worden geladen. Test Android en iOS afzonderlijk op echte toestellen: de simulator kan achtergrondgedrag en sensoren niet betrouwbaar valideren.
| `src/db/local.ts` | wat de app bij het opstarten doet |
| `src/db/stappen.ts` | de stapjes per kind per dag en de retry-veilige outbox voordat ze naar de backend gaan (zie Database) |
| `src/db/audiobestanden.ts` | welke audiobestanden gedownload zijn, en de luisterpositie (wordt nog niet gebruikt) |

**Een boek toevoegen of een tekst aanpassen** doe je in `src/db/audioboeken.ts`. Elk hoofdstuk heeft:
- een aantal stapjes dat het kind eerst moet lopen;
- een tekst die wordt voorgelezen;
- eventueel een opdracht (`balans` of `snel`).

Bij het opstarten ziet de app dat de lijst is veranderd en vervangt hij de oude in de database; een migratie is niet nodig. Zet voor een nieuw boek ook `audiobooks.story_code` in Supabase op dezelfde code. Zonder die koppeling kan de backend de lokale verhaalvoortgang niet aan de catalogus koppelen.

Klopt er iets niet in de lijst, dan meldt de app dat bij het opstarten. Voorbeelden:
- een omslag die niet in `src/data/images.ts` staat;
- een opdracht zonder uitleg;
- een SQL-fout, zoals een `'` in een tekst die niet verdubbeld is tot `''`.

De vorige inhoud blijft dan staan.

**De opbouw veranderen** (een tabel of kolom erbij) doe je met een nieuwe migratie onderaan `src/db/migrations.ts`. Pas een migratie die al in git staat niet meer aan en verwijder er geen: een telefoon die hem al heeft uitgevoerd, doet dat niet opnieuw. Draaien twee mensen tegelijk een nieuwe migratie met hetzelfde nummer, verwijder dan de app (of in de browser de sitegegevens) en start opnieuw.

**In de browser** draait SQLite als WebAssembly en bewaart het de database in de opslag van de browser. Die kan maar in één tabblad tegelijk open zijn; in een tweede tabblad meldt de app dat. Na het ophalen van deze wijziging start je Expo opnieuw met `npx expo start -c`, omdat `metro.config.js` is aangepast.

## Audiobestanden in Azure

Elk audioboek is één compleet audiobestand, zoals een film. De bestanden staan in de private Azure-container `luisterboeken`. De app krijgt nooit een Azure-sleutel. Voor online streamen of een download vraagt de app met het Supabase access token een tijdelijke, alleen-lezen SAS-URL aan bij de NestJS API; daarna streamt of downloadt de app het complete bestand rechtstreeks uit Azure.

```
app ──POST /api/audiobooks/{id}/download-url──▶ NestJS API ──▶ SAS-URL, 15 minuten geldig
app ◀──────────────────────────────────────────── Azure Blob Storage ──▶ één compleet audiobestand
```

**Indeling in Azure.** `audiobooks.storage_path` bevat de volledige blobnaam inclusief extensie, bijvoorbeeld `<uuid>.mp3`. `GET /api/audiobooks` en `GET /api/audiobooks/{id}` geven live catalogusmetadata terug; de app gebruikt de UUID uit `id` voor downloads en playback.

`POST /api/audiobooks/{id}/download-url` controleert de ingelogde ouder en zoekt het boek op in Supabase. De URL is 15 minuten geldig: bewaar hem niet en vraag voor latere playback een verse URL aan. Bewaar bij offline gebruik het audiobestand in de bestandsopslag van de app en alleen de lokale URI, metadata en downloadstatus in SQLite. Bewaar nooit de SAS-URL of Azure-credentials in SQLite. De luisterpositie is in seconden vanaf het begin van het volledige audioboek en wordt met de audiobook-UUID gesynchroniseerd.

Eenmalig instellen:
1. Maak in Azure de private container `luisterboeken`. Uploads via de app slaan één compleet audiobestand per boek op; `storage_path` bevat de volledige blobnaam en extensie.
2. Stel de Azure-credentials alleen in op de serveromgeving van de backend. Zet ze nooit in de Expo-app of in SQLite.
3. Pas de Supabase-migraties voor accountstatus, luisterposities en accountverwijdering toe voordat je de bijbehorende API-routes gebruikt. De backend gebruikt beveiligde RPC-functies; vanwege het legacy-databaseschema schrijft playback-sync intern `0` in de oude hoofdstukindexkolom.

Voor state-sync gebruikt `POST /api/sync` de acties `ping`, `load`, `sync`, `sync-playback` en `delete-account`. Bij `sync` stuurt de app de gecachte remote snapshot als `base` mee; bij netwerkfouten wordt dezelfde `base` en `state` opnieuw verstuurd. Sync playback-posities met `childIds` en `positions` met `childId`, `audiobookId` (UUID), `positionSeconds` en `updatedAt`; de nieuwste tijdstempel wint per kind en audioboek. Audioboekverwijzingen in de accounttoestand gebruiken ook UUID's. Na een geslaagde accountverwijdering wist de app de lokale accountcache.
De backend kan voor een audioboek een tijdelijke read-only SAS-link maken via `POST /api/audiobooks/:id/download-url`. De Azure-connection-string en service-role-key blijven uitsluitend op de server. Het pad naar een volledig audiobestand staat in `audiobooks.storage_path`; de container is standaard `luisterboeken` en mag niet openbaar zijn.

Het downloaden zelf (`expo-file-system`, bijhouden in de SQLite-tabel `audiobestand`) en het afspelen van de bestanden (`expo-audio`) zijn nog niet gebouwd. Tot dan leest de voorleesstem de teksten voor. De oude Supabase Edge Function `audiobestand-sas-url` hoort bij het legacy-schema en wordt niet door de huidige frontend gebruikt.

## Locatie

Het Locatie-scherm in de ouderomgeving (`src/app/ouder/(tabs)/locatie.tsx`) laat een kaart zien voor een wandeling samen met het kind. De kaart verschilt per platform, maar doet overal hetzelfde:
- **iPhone** (`src/components/Kaart.tsx`): Apple Maps, met `react-native-maps`.
- **Android** (`src/components/Kaart.android.tsx`): een kaart van [OpenFreeMap](https://openfreemap.org) met MapLibre, in een WebView (`react-native-webview`), in de kleuren van het ontwerp. De webpagina zelf staat in `src/components/kaartHtml.ts`. OpenFreeMap is gratis, zonder account of sleutel; Google Maps heeft op Android een API key met betaalaccount nodig.
- **Browser** (`src/components/Kaart.web.tsx`): een ingesloten kaart van OpenStreetMap.

**Waar je bent.** `useLocatie` (`src/hooks/useLocatie.ts`) vraagt toestemming en volgt de plek van de telefoon met `expo-location`, zo precies als de telefoon kan (GPS, een nieuwe plek bij elke meter). Dat gebeurt alleen zolang het Locatie-scherm open is. De kaart zoomt in op de plek, tekent een cirkel voor hoe precies die is, en schuift mee als je loopt. Schuif je de kaart zelf weg, dan stopt het meeschuiven; de knop rechtsonder zoomt weer in en zet het weer aan. Onder de kaart staan het adres (via de kaartdienst van de telefoon, `useAdres`), de coördinaten, hoe precies de plek is en hoe vers, en een link om de plek in Kaarten te openen.

Gaat er iets mis, dan staat er onder de kaart wat er aan de hand is, met een knop die het oplost:
- geen toestemming: opnieuw vragen, of naar de instellingen als de telefoon niet meer mag vragen;
- locatie staat uit: op Android een venster om hem aan te zetten. Zet je hem aan, dan gaat de kaart vanzelf verder;
- alleen een geschatte plek ('Exacte locatie' staat uit): een melding met een link naar de instellingen.

Wie naar de instellingen gaat, verlaat de app; daarna vraagt de ouderomgeving opnieuw de pincode. De uitleg bij de vragen om toestemming staat bij de plugin `expo-location` in `app.json`.

**De stip op de iPhone** is die van Apple Maps zelf (`showsUserLocation`), in het oranje van de app. Een marker met eigen inhoud blijft op de iPhone niet op zijn plek: react-native-maps zet bij elke nieuwe grootte de onderkant op de plek, en Apple Maps bij zoomen het midden. Uitgezoomd verspringt zo'n marker dan kilometers. Op Android staat de stip met 'Je bent hier' wel goed, en tekent de app zelf de cirkel. Tik je op de iPhone op de stip, dan zie je 'Je bent hier'.

**Nog niet gebouwd: de route.** De kaart tekent hem al zodra het scherm hem meegeeft:

| Prop | Wat de kaart ermee doet |
| --- | --- |
| `gebied` | het stuk kaart dat je ziet zolang er nog geen positie is. Verandert het, dan schuift de kaart mee. Nu staat hier `VONDELPARK` |
| `plaats` | de naam in het balkje onderaan: de straat en plaats van de positie |
| `positie` | een stip met 'Je bent hier' (op de iPhone de stip van Apple Maps). De kaart zoomt erop in en schuift mee. De knop rechtsonder gaat hierheen (zonder positie: terug naar `gebied`) |
| `nauwkeurigheid` | een cirkel rond de stip, met deze straal in meters (op de iPhone tekent Apple Maps die zelf) |
| `bestemming` | een oranje speld. Let op: een eigen marker kan op de iPhone bij zoomen verspringen (zie hierboven); test dat als je hem gaat gebruiken |
| `route` | een oranje lijn langs de punten. Bij een nieuwe route zoomt de kaart zo dat hij er helemaal op past, en stopt het meeschuiven |

Een punt is `{ latitude, longitude }`. Het blok "Waar wil je naartoe?" uit het ontwerp kan in de plaats komen van het blok onder de kaart in `locatie.tsx`. De kaart wordt dan vanzelf kleiner.

**Expo Go en eigen builds.** De kaart heeft geen sleutels of instellingen nodig, in Expo Go en in een eigen build. Een Android-build van voor de WebView-kaart mist `react-native-webview`; die toont een melding in plaats van de kaart, tot je een nieuwe build maakt. Laadt de kaart op Android niet (geen internet), dan staat dat op de kaart, en laadt de knop rechtsonder hem opnieuw. De bronvermelding (OpenFreeMap, OpenMapTiles, OpenStreetMap) staat rechtsboven en klapt na 5 seconden in tot een (i). Laat hem staan: die vragen ze in ruil voor de gratis kaart.

**In de browser** toont de kaart één speld (`positie`, of anders `bestemming`), geen route en geen cirkel. De ingesloten kaart laadt bij elke nieuwe plek opnieuw, dus hij schuift pas mee als je 25 meter verder bent. Een adres is er in de browser niet, en de plek is op een computer vaak minder precies (via wifi).

**Testen.** In de iOS-simulator kies je een plek onder Features › Location, in de Android-emulator onder Extended controls › Location. Exacte locatie werkt het best buiten, op een echte telefoon.

Het scherm bewaart en verstuurt geen locaties naar Supabase. Gaat de app dat wel doen, vul dan ook Privacy aan.

## Illustraties

De afbeeldingen in `assets/images` en de iconen in `assets/icons` komen uit het Figma-ontwerp. Wil je er een vervangen, houd dan dezelfde bestandsnaam aan.

**Iconen** zitten als SVG in de code zelf (`src/components/glyphs.ts`), zodat ze er altijd meteen zijn, ook zonder internet. Dat bestand wordt gemaakt uit `assets/icons`. Heb je een icoon vervangen of toegevoegd, draai dan:

```bash
npm run iconen
```

Een nieuw icoon heet dan zoals het bestand (`map-pin-22.svg` wordt `<Glyph name="map-pin-22" />`). Het SVG-bestand moet een `width` en een `viewBox` hebben, zoals de export uit Figma.

**Zonder internet.** In een build voor TestFlight zitten alle afbeeldingen, iconen, lettertypes en het 3D-model in de app zelf; die werken altijd zonder internet. Tijdens het ontwikkelen komen de afbeeldingen en het 3D-model van Metro, en die stuurt `Cache-Control: no-store` mee: de browser bewaart ze dus niet. Daarom maakt de app bij het opstarten van elke afbeelding een kopie die geen verbinding nodig heeft (`src/data/lokaleKopie.ts`): op de telefoon een bestand, in de browser een kopie in het geheugen. Het 3D-model staat op de telefoon daarna ook als bestand klaar.

Toon een afbeelding daarom altijd met `Image` uit `src/components/NativeWindImage.tsx`, niet met die van `expo-image` zelf; alleen die gebruikt de kopie. Een nieuwe afbeelding zet je in `src/data/images.ts`, dan krijgt hij vanzelf een kopie.

Start of herlaad je de app zonder verbinding met Metro, dan lukt dat niet: dan ontbreekt de hele app, niet alleen de afbeeldingen. De kaart zelf heeft wel internet nodig; zonder verbinding zie je alleen stukken die al eerder geladen waren.

## Privacy

StoryWalk bewaart van een kind de naam, het figuurtje, de luistertijd en luisterposities, en van de ouder de naam, het e-mailadres en een hash van het wachtwoord. Die gegevens staan in Supabase, afgeschermd met Row Level Security, en als kopie op het toestel. Een ouder kan het account met alle gegevens zelf verwijderen onder Ouderlijk toezicht; dan verdwijnen ook de kinderen en de login uit de database. Bij uitloggen wordt de kopie op het toestel gewist zodra alles is verstuurd.

De pincode en de login staan op het toestel in de beveiligde opslag van de telefoon (`expo-secure-store`). Wie de app verwijdert, is uitgelogd.

De locatie gebruikt de app alleen zolang het Locatie-scherm open is, en ze wordt niet bewaard of naar Supabase gestuurd. Voor het adres gaan de coördinaten naar de kaartdienst van de telefoon (Apple of Google). De kaart haalt de stukken kaart rond de plek op: op de iPhone bij Apple, op Android bij OpenFreeMap, in de browser bij OpenStreetMap.
