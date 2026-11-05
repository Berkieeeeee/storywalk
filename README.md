# StoryWalk

StoryWalk is een app voor kinderen van 6 tot 8 jaar die opnieuw leren lopen of hun conditie opbouwen. Het kind luistert naar een verhaal over Pip de vos, en het verhaal gaat pas verder als het kind stapjes zet. Onderweg zitten kleine opdrachten, zoals op één been staan, en na elk verhaal krijgt het kind een sticker. Ouders beheren alles achter een pincode.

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

## Wat zit erin

| Requirement | Waar |
| --- | --- |
| Accountsysteem | `src/app/ouder/account-maken.tsx`: ouder maakt een account met naam en pincode, en een eerste kindprofiel |
| Ouderlijk toezicht | `src/app/ouder/poort.tsx` (pincode) en `src/app/ouder/index.tsx` (dagdoel, opdrachten aan/uit, kinderen toevoegen en verwijderen) |
| Gebruiksvriendelijke interface | Kinderschermen met grote knoppen, voetjes in plaats van getallen en een voorleesknop op elk scherm |
| Audioboeken afspelen | `src/hooks/useReader.ts`: de hoofdstukken worden voorgelezen met `expo-speech` in het Nederlands |
| Voortgang bijhouden | `src/state/AppState.tsx`: hoofdstuk per verhaal, stapjes per dag en stickers, opgeslagen met AsyncStorage |
| Stappenteller | `src/hooks/useStepCounter.ts` met `Pedometer` uit `expo-sensors` |
| Audioboeken ontgrendelen | `unlockAt` per verhaal in `src/data/stories.ts`: nieuwe verhalen gaan open na een totaal aantal stapjes |

## Structuur

```
src/
  app/                 schermen (Expo Router)
    welkom.tsx
    kind/              kinderomgeving: kiezen, avonturenpad, loopmodus, opdracht, beloning
    ouder/             account maken, pincode, ouderomgeving
  components/          knoppen, iconen, pincode-toetsenbord
  data/                verhalen en illustraties
  hooks/               stappenteller en voorlezen
  state/               app-status en opslag
  theme.ts             kleuren en lettertypes
```

## Verhalen toevoegen

Verhalen staan in `src/data/stories.ts`. Elk hoofdstuk heeft een aantal stapjes dat het kind eerst moet lopen, een tekst die wordt voorgelezen en eventueel een opdracht (`balans` of `snel`). Wil je echte audioboeken in plaats van de voorleesstem, vervang dan `useReader` door afspelen met `expo-audio`.

## Illustraties

De afbeeldingen in `assets/images` zijn uitsneden uit een screenshot en daardoor niet heel scherp. Vervang ze door de originele illustraties uit Figma en houd dezelfde bestandsnamen aan.

## Privacy

Alles blijft op het toestel: naam, figuurtje, stapjes per dag en voortgang. De pincode staat in de beveiligde opslag van de telefoon (`expo-secure-store`). In de browser valt die terug op gewone opslag, alleen bedoeld om te testen. Er is nog geen server; inloggen op meerdere toestellen of een dashboard voor een fysiotherapeut vraagt om een backend.
