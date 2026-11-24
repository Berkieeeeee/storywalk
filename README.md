# StoryWalk

StoryWalk is een app voor kinderen van 6 tot 8 jaar die opnieuw leren lopen of hun conditie opbouwen. Het kind luistert naar een verhaal over Pip de vos, en het verhaal gaat pas verder als het kind stapjes zet. Onderweg zitten kleine opdrachten, zoals op één been staan, en na elk verhaal krijgt het kind een sticker. Ouders maken een account, en beheren alles achter een pincode.

Gebouwd met Expo SDK 58, Expo Router en TypeScript.

## Starten

```bash
npm install
cp .env.example .env      # en vul de Supabase-gegevens in, zie Database
npx expo start
```

Open de app daarna in Expo Go of in een development build. In de browser (`w`) werkt alles behalve de stappenteller; daar kun je met de knop "+ 20 stapjes (test)" lopen nadoen.

De stappenteller (`Pedometer` uit `expo-sensors`) werkt op Android **niet in Expo Go**. Maak daarvoor een development build:

```bash
npx expo run:android      # lokaal, met Android Studio
# of in de cloud
npx eas-cli@latest build --profile development --platform android
```

Op iOS werkt de stappenteller in Expo Go op een echte iPhone (niet in de simulator). Zet de iPhone niet op stil, anders hoor je de voorleesstem niet.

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
- Zit achter de pincode, en gaat weer op slot zodra je haar verlaat (ook om een verhaal te starten) of zodra de app naar de achtergrond gaat.
- Na elke 5 foute pincodes volgt een wachttijd: 30 seconden, dan steeds twee keer zo lang, tot 15 minuten. Die wachttijd blijft staan als je het scherm verlaat of de app afsluit.
- Voor de oudercode wijzigen is de huidige oudercode nodig, voor het account verwijderen het wachtwoord.

**Op het toestel.** De login (de tokens van Supabase) en de pincode staan in de beveiligde opslag van de telefoon (`expo-secure-store`, zie `authStorage` in `src/state/storage.ts`). iOS bewaart die opslag ook als de app wordt verwijderd. Daarom wist de app bij de eerste start na installeren een achtergebleven login: wie de app verwijdert, is uitgelogd, en kan zo ook de wachttijd na foute pincodes niet omzeilen. In de browser bestaat de beveiligde opslag niet; daar staan ze in gewone opslag. De browser is alleen om te ontwikkelen (zie TestFlight).

**In de database.** Row Level Security staat aan op elke tabel. Het migratiescript laat op de tabellen van de app alleen zijn eigen regels staan; regels die met de hand zijn gemaakt worden verwijderd, omdat één ruime regel de rest zou tenietdoen. De app gebruikt alleen de publishable key.

## Database

De app gebruikt [Supabase](https://supabase.com). Eenmalig instellen:

1. Zet in `.env` de project-URL en de **publishable key** (Supabase → Project Settings → API Keys). Gebruik nooit de secret key in de app. `.env` staat niet in git; deel de waarden zelf met je team.
2. Open in Supabase de SQL Editor, plak `supabase/migrations/20261113120000_koppeling_app.sql` en klik Run. Het script houdt de bestaande tabellen en gegevens, voegt toe wat ontbreekt en zet de beveiliging (Row Level Security) aan (zie Beveiliging). Wie zich al had geregistreerd, krijgt alsnog een ouderaccount. Nog een keer draaien kan geen kwaad, en is nodig als het script is aangepast. Zonder dit script kan niemand inloggen; de app meldt dan 'De database van StoryWalk is nog niet ingericht'.
3. Start Expo opnieuw (`npx expo start -c`), zodat de waarden uit `.env` worden ingelezen.

| Tabel | Wat erin staat |
| --- | --- |
| `account` | ouders en kinderen (`rol` is `ouder` of `kind`). Een ouder hoort via `auth_id` bij een Supabase-gebruiker, een kind heeft geen login |
| `ouderlijk_toezicht` | welke ouder bij welk kind hoort, met het dagdoel en de soorten opdrachten |
| `stappen` | stapjes per kind per dag |
| `luistertijd` | seconden voorgelezen per kind per dag |
| `audioboek` | welke verhalen er zijn; `code` is de code uit `src/db/audioboeken.ts`. De verhalen zelf staan in de database op de telefoon (zie Audioboeken) |
| `hoofdstuk_audio` | per boek en hoofdstuk de Azure-blobnaam en optionele speelduur |
| `ontgrendeling` | verhalen waarvoor het kind 'Hoera, een nieuw verhaal!' heeft gezien |
| `voortgang` | per kind en verhaal het hoofdstuk, de gespaarde stapjes en wanneer de sticker is verdiend |

Een ouder ziet en wijzigt alleen het eigen account en de gegevens van de eigen kinderen; zonder login is alleen de lijst met audioboeken te zien. Een ouderaccount wordt bij het registreren door de database zelf aangemaakt. Kinderen toevoegen en verwijderen, en een account verwijderen, gaat via de functies `voeg_kind_toe`, `verwijder_kind` en `verwijder_mijn_account`.

## Audioboek-backend

De pagina Verhalen haalt audioboeken op via GET-requests en bewaart gedownloade bestanden als SQLite-BLOBs op het toestel. De backend-URL komt uit `BACKEND_URL` in `.env`. De GET-endpoints, lokale database en backend-afspraken staan in [AUDIOBOOK_BACKEND.md](./AUDIOBOOK_BACKEND.md).

**Hoe de app synchroniseert** (`src/state/sync.ts` en `src/state/database.ts`): de app werkt met een kopie op het toestel, zodat lopen en luisteren ook zonder internet doorgaan. Wijzigingen worden een paar seconden verzameld en dan verstuurd; lukt dat niet, dan probeert de app het na een halve minuut opnieuw, en ook als de app naar de achtergrond gaat. Terug op de voorgrond haalt de app de nieuwste gegevens op. Voor een kind toevoegen of verwijderen en voor inloggen is wel internet nodig. Lopen met hetzelfde kind op twee telefoons tegelijk telt niet op: de telefoon die als laatste verstuurt, bepaalt het aantal stapjes van die dag.

**De stapjes** gaan via de database op de telefoon: de stappenteller schrijft ze in de SQLite-tabel `stappen` (`src/db/stappen.ts`), en van daaruit gaan ze naar de tabel `stappen` in Supabase. Per dag onthoudt de telefoon hoeveel stapjes er al in Supabase staan, dus alleen wat nog ontbreekt wordt verstuurd. Stapjes van een ander toestel komen bij het ophalen in dezelfde tabel. De rest (voortgang, instellingen, luistertijd) staat als kopie in AsyncStorage (`src/state/storage.ts`).

## TestFlight

StoryWalk wordt alleen via TestFlight uitgebracht, voor iPhone. De browser en Expo Go zijn alleen om te ontwikkelen.

Bouw je de app met EAS Build, dan gaat `.env` niet mee, omdat dat bestand niet in git staat. De app start dan niet. Zet daarom `EXPO_PUBLIC_SUPABASE_URL` en `EXPO_PUBLIC_SUPABASE_KEY` op expo.dev bij het project onder Environment variables:
- environment `production`;
- zichtbaarheid Plain text of Sensitive, niet Secret: een geheime variabele kan niet in de app terechtkomen.

Geef het buildprofiel in `eas.json` `"environment": "production"`. Bouw je zelf met Xcode, dan leest Metro `.env` gewoon in.

## Styling

De schermen gebruiken NativeWind 4 met Tailwind CSS 3. Gebruik `className`-utilities voor layout, kleuren en typografie. Alleen runtime-waarden die tijdens het gebruik worden berekend, zoals voortgangspercentages en gemeten posities, blijven als React Native `style`-waarden staan.

- De kleuren staan zowel in `src/theme.ts` als in `tailwind.config.js`. Houd ze gelijk.
- Klassen die in code worden samengesteld, zoals `text-[${size}px]`, werken alleen als ze in de `safelist` van `tailwind.config.js` staan.
- Geef een afbeelding (`expo-image`) óf `className` óf `style`, niet allebei. In de browser valt de afbeelding anders weg.
- Twee klassen voor dezelfde eigenschap, zoals `text-sm` en `text-[13px]` of `text-ink` en `text-danger`, winnen op volgorde in de CSS, niet op volgorde in `className`. `Txt` houdt daar zelf rekening mee: een eigen kleur, lettertype, grootte of regelhoogte vervangt die van de variant.

## Wat zit erin

| Requirement | Waar |
| --- | --- |
| Accountsysteem | `src/app/registreren.tsx` en `src/app/inloggen.tsx`: ouder registreert met naam, e-mailadres en wachtwoord, maakt daarna een eerste kindprofiel (`src/app/eerste-kind.tsx`) en kiest een pincode (`src/app/pincode.tsx`), en logt daarna in en uit. Accounts lopen via Supabase Auth (`src/state/accounts.ts`, zie Database) |
| Ouderlijk toezicht | 'Voor ouders' en de pincode openen de ouderomgeving (`src/app/ouder/(tabs)/`): Vandaag, Verhalen en het ouderoverzicht met stapjes, luistertijd en dagdoel. Daaronder `src/app/ouder/kind.tsx` (profiel, opdrachten, kinderen toevoegen en verwijderen) en `src/app/ouder/toezicht.tsx` (oudercode wijzigen, luistertijd, privacy, uitloggen en account verwijderen). Afgeschermde schermen en de beveiliging van de ouderomgeving: zie Beveiliging |
| Gebruiksvriendelijke interface | Een eigen kindportaal (`src/app/kind/[id]/(tabs)/`) met grote plaatjes: het avonturenpad, een stickerboek en de schatten (3D-modellen), en een tabbalk met plaatjes in plaats van woorden. Voetjes in plaats van getallen en voorleesknoppen voor kinderen die nog niet lezen |
| Audioboeken afspelen | `src/app/kind/[id]/luisteren.tsx`: luisterboekspeler met pauze, 15 seconden terug of vooruit en een hoofdstukkenlijst. Voorlezen gaat met `expo-speech` in het Nederlands (`src/hooks/useReader.ts`) |
| Voortgang bijhouden | `src/state/AppState.tsx`: hoofdstuk per verhaal, stapjes en luistertijd per dag en stickers, per account opgeslagen in Supabase (`src/state/database.ts`) met een kopie op het toestel |
| Stappenteller | `src/hooks/useStepCounter.ts` met `Pedometer` uit `expo-sensors` |
| Audioboeken ontgrendelen | `open_bij_stappen` per boek in `src/db/audioboeken.ts`: nieuwe verhalen gaan open na een totaal aantal stapjes, en het kind ziet dan 'Hoera, een nieuw verhaal!' (`src/app/kind/[id]/nieuw-verhaal.tsx`) |

## Navigatie

```
Welkom ── Account maken (naam, e-mailadres en wachtwoord) ──┐
       ── Inloggen ─────────────────────────────────────────┴──> wat ontbreekt er nog?
                                                                   geen kind ──> eerste kind toevoegen
                                                                   geen pincode op dit toestel ──> pincode kiezen
                                                                   niets ──> Wie gaat er lopen?

Wie gaat er lopen? ── kind ──> KINDPORTAAL   tabbalk: Avontuur | Stickers | Schatten
                   ── Voor ouders ──> pincode ──> OUDEROMGEVING   tabbalk: Vandaag | Verhalen | Ouders
                                      pincode vergeten ──> wachtwoord van het account ──> nieuwe pincode

Kindportaal
  Avontuur   verhaal kiezen op het pad, Ga lopen ──> Loopmodus ──> Opdracht ──> Goed gedaan! (sticker)
  Stickers   volgende sticker, voetjes van vandaag en het stickerboek
  Schatten   3D-modellen om rond te draaien
  figuurtje linksboven ──> Wie gaat er lopen?
  genoeg stapjes voor een nieuw verhaal ──> Hoera, een nieuw verhaal!

Ouderomgeving
  Vandaag    stapjes en luisterverhaal van het gekozen kind, Luister verder ──> Luisterboek
  Verhalen   Luisteren ──> Luisterboek
  Ouders     overzicht ──> Kindaccount beheren (ook kind verwijderen) / Ouderlijk toezicht (uitloggen, account verwijderen)
  figuurtje rechtsboven ──> ander kind bekijken
  slotje ──> vergrendelen, terug naar Wie gaat er lopen?
```

Wie de ouderomgeving verlaat, moet de volgende keer opnieuw de pincode invullen. Een verhaal dat een ouder vanuit de ouderomgeving start, eindigt daarom in het kindportaal. Welke schermen wie mag zien, staat onder Beveiliging.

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
      [id]/(tabs)/     kindportaal: avonturenpad, stickerboek en schatten
      [id]/            loopmodus, opdracht, beloning, nieuw verhaal, luisterboek
    ouder/(tabs)/      ouderomgeving: Vandaag, Verhalen, ouderoverzicht
    ouder/             kindaccount, ouderlijk toezicht
  components/          knoppen, invulvelden, iconen, tabbalk, pincode en ouderonderdelen
  data/                verhalen (vorm en hulpfuncties), illustraties en datums
  db/                  database op de telefoon (SQLite): audioboeken, stapjes en opbouw (zie Audioboeken)
  hooks/               stappenteller en voorlezen
  state/               app-status, accounts, database, synchronisatie en opslag op het toestel
  theme.ts             kleuren en lettertypes
supabase/migrations/   tabellen, functies en beveiliging van de database
supabase/functions/    Edge Functions: tijdelijke links naar de audiobestanden in Azure (zie Audiobestanden in Azure)
```

## Audioboeken

De audioboeken staan in een SQLite-database op de telefoon (`expo-sqlite`), niet in Supabase. Elk toestel heeft een eigen kopie. De inhoud staat in de repo, zodat iedereen boeken kan toevoegen en teksten kan verbeteren via een pull request.

| Bestand | Wat erin staat |
| --- | --- |
| `src/db/audioboeken.ts` | de boeken en hun hoofdstukken, als SQL. Hier pas je de inhoud aan |
| `src/db/migrations.ts` | de opbouw van de database (tabellen) |
| `src/db/local.ts` | wat de app bij het opstarten doet |
| `src/db/stappen.ts` | de stapjes per kind per dag, voordat ze naar Supabase gaan (zie Database) |
| `src/db/audiobestanden.ts` | gedownloade audio als BLOB in SQLite, de downloadstatus en de luisterpositie |

**Een boek toevoegen of een tekst aanpassen** doe je in `src/db/audioboeken.ts`. Elk hoofdstuk heeft:
- een aantal stapjes dat het kind eerst moet lopen;
- een tekst die wordt voorgelezen;
- eventueel een opdracht (`balans` of `snel`).

Bij het opstarten ziet de app dat de lijst is veranderd en vervangt hij de oude in de database; een migratie is niet nodig. Zet een nieuw boek ook in de tabel `audioboek` in Supabase, met dezelfde `code`. Daar staat alleen de code en de titel, maar zonder die rij wordt de voortgang van het boek niet bewaard (de app meldt dat in de console).

Klopt er iets niet in de lijst, dan meldt de app dat bij het opstarten. Voorbeelden:
- een omslag die niet in `src/data/images.ts` staat;
- een opdracht zonder uitleg;
- een SQL-fout, zoals een `'` in een tekst die niet verdubbeld is tot `''`.

De vorige inhoud blijft dan staan.

**De opbouw veranderen** (een tabel of kolom erbij) doe je met een nieuwe migratie onderaan `src/db/migrations.ts`. Pas een migratie die al in git staat niet meer aan en verwijder er geen: een telefoon die hem al heeft uitgevoerd, doet dat niet opnieuw. Draaien twee mensen tegelijk een nieuwe migratie met hetzelfde nummer, verwijder dan de app (of in de browser de sitegegevens) en start opnieuw.

**In de browser** draait SQLite als WebAssembly en bewaart het de database in de opslag van de browser. Die kan maar in één tabblad tegelijk open zijn; in een tweede tabblad meldt de app dat. Na het ophalen van deze wijziging start je Expo opnieuw met `npx expo start -c`, omdat `metro.config.js` is aangepast.

De speelduur in de speler is nu een schatting op basis van het aantal woorden, omdat de voorleesstem geen vaste lengte heeft.

## Audiobestanden in Azure

De audiobestanden van de luisterboeken komen in Azure Blob Storage. De app krijgt nooit de sleutel van Azure, want alles in de app is uit te lezen. In plaats daarvan vraagt de app aan Supabase een tijdelijke link naar één bestand (een SAS-URL), en downloadt het bestand daarmee rechtstreeks uit Azure.

```
app ──download request──▶ Supabase (Edge Function audiobestand-sas-url) ──▶ SAS-URL, 15 minuten geldig
app ◀──────────────────── Azure Blob Storage (container luisterboeken)  ──▶ bestand op de telefoon (SQLite houdt bij welke)
```

**Indeling in Azure.** Eén container, standaard `luisterboeken`, zonder openbare toegang. Per hoofdstuk één bestand: `<code van het boek>/<nummer van het hoofdstuk>.mp3`, dus `grote-bos/0.mp3`, `grote-bos/1.mp3`, ... De code en de nummers zijn die uit `src/db/audioboeken.ts`.

**Downloaden.** In de ouderomgeving staat bij elk ontgrendeld verhaal een downloadknop. De app haalt de bestandsnamen en hoofdstuknummers uit `hoofdstuk_audio`, vraagt per bestand een verse SAS-link op en slaat de MP3-bytes als BLOB op in de SQLite-database op het toestel. De tijdelijke link wordt niet bewaard.

De Edge Function `audiobestand-sas-url` controleert de login van de ouder en haalt de bestandsnaam uit `hoofdstuk_audio`. Daarna roept hij de Supabase-functie `get-sas-token` aan. De sleutel daarvoor staat als secret `GET_SAS_TOKEN_AUTHORIZATION` bij `audiobestand-sas-url`; gebruik hiervoor een nieuwe sleutel, niet een sleutel die eerder is gedeeld. De sleutel komt nooit in de app.

De SQL-migratie maakt `hoofdstuk_audio` aan en geeft alleen ingelogde gebruikers leesrechten. Draai `supabase/migrations/20261113120000_koppeling_app.sql` opnieuw in de SQL Editor om de tabel en rechten toe te passen. Deploy daarna `audiobestand-sas-url` met `--no-verify-jwt`; de functie controleert de ouderlogin zelf.

Eenmalig instellen:
1. Maak in Azure een opslagaccount met de container `audiobooks` (access level Private). De bestandsnamen in `hoofdstuk_audio.bestandsnaam` moeten overeenkomen met de paden in die container.
2. Stel de secrets voor `get-sas-token` in: `AZURE_STORAGE_ACCOUNT_NAME` en `AZURE_STORAGE_ACCOUNT_KEY`.
3. Stel bij `audiobestand-sas-url` de secret `GET_SAS_TOKEN_AUTHORIZATION` in met de nieuwe Supabase secret key. Gebruik die sleutel uitsluitend server-side; zet hem nooit in de app.
4. Deploy `audiobestand-sas-url`: `npx supabase functions deploy audiobestand-sas-url --no-verify-jwt --project-ref <project-id>`. `--no-verify-jwt` is nodig omdat de functie de ouderlogin zelf controleert.

Het downloaden naar SQLite is gebouwd. Het afspelen van de MP3-BLOBs in plaats van de huidige voorleesstem is nog niet gebouwd.

## Illustraties

De afbeeldingen in `assets/images` en de iconen in `assets/icons` komen uit het Figma-ontwerp. Wil je er een vervangen, houd dan dezelfde bestandsnaam aan.

## Privacy

StoryWalk bewaart van een kind de naam, het figuurtje, de stapjes per dag, de luistertijd en de voortgang, en van de ouder de naam, het e-mailadres en een hash van het wachtwoord. Die gegevens staan in Supabase, afgeschermd met Row Level Security, en als kopie op het toestel. Een ouder kan het account met alle gegevens zelf verwijderen onder Ouderlijk toezicht; dan verdwijnen ook de kinderen en de login uit de database. Bij uitloggen wordt de kopie op het toestel gewist zodra alles is verstuurd.

De pincode en de login staan op het toestel in de beveiligde opslag van de telefoon (`expo-secure-store`). Wie de app verwijdert, is uitgelogd.
