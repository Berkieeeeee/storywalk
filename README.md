# StoryWalk

StoryWalk is een app voor kinderen van 6 tot 8 jaar die opnieuw leren lopen of hun conditie opbouwen. Het kind luistert naar een verhaal over Pip de vos, en het verhaal gaat pas verder als het kind stapjes zet. Onderweg zitten kleine opdrachten, zoals op één been staan, en na elk verhaal krijgt het kind een sticker. Ouders maken een account, en beheren alles achter een pincode.

Gebouwd met Expo SDK 58, Expo Router en TypeScript.

## Starten

```bash
npm install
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

Ouders maken een account met naam, e-mailadres en wachtwoord (`src/app/registreren.tsx`) en loggen in met `src/app/inloggen.tsx`. Na het inloggen kiest de ouder een pincode voor de ouderomgeving (`src/app/pincode.tsx`). Uitloggen en het account verwijderen staan onder Ouderlijk toezicht.

Accounts en gegevens staan voorlopig alleen op het toestel: een account werkt alleen op de telefoon waarop het is gemaakt. Het wachtwoord wordt niet zelf bewaard, alleen een SHA-256-hash met een willekeurige salt.

Om later een database te koppelen, vervang je de functies in `src/state/accounts.ts` (registreren, inloggen, uitloggen, verwijderen) en `loadState` en `saveState` in `src/state/storage.ts`. De schermen hoeven daarvoor niet te veranderen.

## Styling

De schermen gebruiken NativeWind 4 met Tailwind CSS 3. Gebruik `className`-utilities voor layout, kleuren en typografie. Alleen runtime-waarden die tijdens het gebruik worden berekend, zoals voortgangspercentages en gemeten posities, blijven als React Native `style`-waarden staan.

- De kleuren staan zowel in `src/theme.ts` als in `tailwind.config.js`. Houd ze gelijk.
- Klassen die in code worden samengesteld, zoals `text-[${size}px]`, werken alleen als ze in de `safelist` van `tailwind.config.js` staan.
- Geef een afbeelding (`expo-image`) óf `className` óf `style`, niet allebei. In de browser valt de afbeelding anders weg.
- Twee klassen voor dezelfde eigenschap, zoals `text-sm` en `text-[13px]` of `text-ink` en `text-danger`, winnen op volgorde in de CSS, niet op volgorde in `className`. `Txt` houdt daar zelf rekening mee: een eigen kleur, lettertype, grootte of regelhoogte vervangt die van de variant.

## Wat zit erin

| Requirement | Waar |
| --- | --- |
| Accountsysteem | `src/app/registreren.tsx` en `src/app/inloggen.tsx`: ouder registreert met naam, e-mailadres en wachtwoord en maakt een eerste kindprofiel, en logt daarna in en uit. Accounts staan voorlopig op het toestel (`src/state/accounts.ts`, zie Accounts) |
| Ouderlijk toezicht | 'Voor ouders' en de pincode openen de ouderomgeving (`src/app/ouder/(tabs)/`): Vandaag, Verhalen en het ouderoverzicht met stapjes, luistertijd en dagdoel. Daaronder `src/app/ouder/kind.tsx` (profiel, opdrachten, kinderen toevoegen en verwijderen) en `src/app/ouder/toezicht.tsx` (oudercode wijzigen, luistertijd, privacy) |
| Gebruiksvriendelijke interface | Een eigen kindportaal (`src/app/kind/[id]/(tabs)/`) met grote plaatjes: het avonturenpad en een stickerboek, en een tabbalk met plaatjes in plaats van woorden. Voetjes in plaats van getallen en voorleesknoppen voor kinderen die nog niet lezen |
| Audioboeken afspelen | `src/app/kind/[id]/luisteren.tsx`: luisterboekspeler met pauze, 15 seconden terug of vooruit en een hoofdstukkenlijst. Voorlezen gaat met `expo-speech` in het Nederlands (`src/hooks/useReader.ts`) |
| Voortgang bijhouden | `src/state/AppState.tsx`: hoofdstuk per verhaal, stapjes en luistertijd per dag en stickers, per account opgeslagen met AsyncStorage |
| Stappenteller | `src/hooks/useStepCounter.ts` met `Pedometer` uit `expo-sensors` |
| Audioboeken ontgrendelen | `unlockAt` per verhaal in `src/data/stories.ts`: nieuwe verhalen gaan open na een totaal aantal stapjes, en het kind ziet dan 'Hoera, een nieuw verhaal!' (`src/app/kind/[id]/nieuw-verhaal.tsx`) |

## Navigatie

```
Welkom ── Account maken (naam, kind, pincode, e-mail en wachtwoord) ──> Wie gaat er lopen?
       ── Inloggen ──> pincode kiezen ──> Wie gaat er lopen?

Wie gaat er lopen? ── kind ──> KINDPORTAAL   tabbalk: Avontuur | Stickers
                   ── Voor ouders ──> pincode ──> OUDEROMGEVING   tabbalk: Vandaag | Verhalen | Ouders

Kindportaal
  Avontuur   verhaal kiezen op het pad, Ga lopen ──> Loopmodus ──> Opdracht ──> Goed gedaan! (sticker)
  Stickers   volgende sticker, voetjes van vandaag en het stickerboek
  figuurtje linksboven ──> Wie gaat er lopen?
  genoeg stapjes voor een nieuw verhaal ──> Hoera, een nieuw verhaal!

Ouderomgeving
  Vandaag    stapjes en luisterverhaal van het gekozen kind, Luister verder ──> Luisterboek
  Verhalen   Luisteren ──> Luisterboek
  Ouders     overzicht ──> Kindaccount beheren / Ouderlijk toezicht (uitloggen, account verwijderen)
  figuurtje rechtsboven ──> ander kind bekijken
  slotje ──> vergrendelen, terug naar Wie gaat er lopen?
```

Wie de ouderomgeving verlaat, moet de volgende keer opnieuw de pincode invullen. Zonder ingelogde ouder stuurt de app elk scherm terug naar Welkom.

## Structuur

```
src/
  app/                 schermen (Expo Router)
    welkom.tsx, registreren.tsx, inloggen.tsx, pincode.tsx
    kind/              kind kiezen
      [id]/(tabs)/     kindportaal: avonturenpad en stickerboek
      [id]/            loopmodus, opdracht, beloning, nieuw verhaal, luisterboek
    ouder/(tabs)/      ouderomgeving: Vandaag, Verhalen, ouderoverzicht
    ouder/             kindaccount, ouderlijk toezicht
  components/          knoppen, invulvelden, iconen, tabbalk, pincode en ouderonderdelen
  data/                verhalen, illustraties en datums
  hooks/               stappenteller en voorlezen
  state/               app-status, accounts en opslag op het toestel
  theme.ts             kleuren en lettertypes
```

## Verhalen toevoegen

Verhalen staan in `src/data/stories.ts`. Elk hoofdstuk heeft een aantal stapjes dat het kind eerst moet lopen, een tekst die wordt voorgelezen en eventueel een opdracht (`balans` of `snel`). De speelduur in de speler is een schatting op basis van het aantal woorden, omdat de voorleesstem geen vaste lengte heeft. Wil je echte audioboeken in plaats van de voorleesstem, vervang dan `useReader` door afspelen met `expo-audio`.

## Illustraties

De afbeeldingen in `assets/images` en de iconen in `assets/icons` komen uit het Figma-ontwerp. Wil je er een vervangen, houd dan dezelfde bestandsnaam aan.

## Privacy

Alles blijft op het toestel: van een kind de naam, het figuurtje, de stapjes per dag, de luistertijd en de voortgang, en van de ouder de naam, het e-mailadres en een hash van het wachtwoord. Er gaat niets naar een server. Een ouder kan het account met alle gegevens zelf verwijderen onder Ouderlijk toezicht.

De pincode staat alleen op het toestel, in de beveiligde opslag van de telefoon (`expo-secure-store`). In de browser valt die terug op gewone opslag, alleen bedoeld om te testen.
