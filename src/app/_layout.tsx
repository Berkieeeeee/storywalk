import '../../global.css';
import { Fredoka_600SemiBold, Fredoka_700Bold, useFonts } from '@expo-google-fonts/fredoka';
import { Nunito_500Medium, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black } from '@expo-google-fonts/nunito';
import { Asset } from 'expo-asset';
import { Stack, useSegments, useSitemap } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Loading } from '@/components/ui';
import { images, modelFiles } from '@/data/images';
import { maakLokaleKopieen } from '@/data/lokaleKopie';
import { LocalDatabase } from '@/db/LocalDatabase';
import { refreshAudiobookCatalog } from '@/state/audiobooks';
import { AppStateProvider, useApp } from '@/state/AppState';
import { colors } from '@/theme';

// Wie welk scherm mag zien. Elk scherm dat hier niet staat, vraagt om een ingelogde ouder met
// een pincode op dit toestel; ook schermen die later worden toegevoegd. Zonder toegang toont
// Expo Router het scherm niet, maar stuurt door naar het beginscherm (src/app/index.tsx), dat
// bepaalt waar je wel heen mag. Zo komt ook wie inlogt, uitlogt of wiens login verloopt
// vanzelf op de goede plek.

// Altijd bereikbaar: het beginscherm, en een onbekend adres (dat stuurt door naar het beginscherm).
const ALWAYS = ['index', '+not-found'];
// Alleen zonder account.
const PUBLIC = ['welkom', 'inloggen', 'registreren'];
// Ingelogd, ook als het kind of de pincode nog ontbreekt: daar maakt de ouder dat af.
const SETUP = ['eerste-kind', 'pincode'];
// De ouderomgeving. Zodra je die verlaat, gaat hij op slot.
const PARENT_AREA = ['ouder', 'pincode-vergeten'];

/** De naam van een scherm zoals Stack die kent, uit het pad van het bestand: './kind/[id]/(tabs)/_layout.tsx' wordt 'kind/[id]/(tabs)'. */
const routeName = (contextKey: string) =>
  contextKey
    .replace(/^\.\//, '')
    .replace(/\.[jt]sx?$/, '')
    .replace(/\/?_layout$/, '');

/**
 * Laadt de illustraties in voordat de app begint, zodat ze niet pas later verschijnen. Tijdens het
 * ontwikkelen maakt hij er ook een kopie van, zodat ze zonder verbinding met Metro te zien blijven
 * (src/data/lokaleKopie.ts). De iconen hoeven niet: die zitten in de code zelf (src/components/Glyph.tsx).
 *
 * Het 3D-model van de Schatten (2,6 MB) laadt op de achtergrond; op de telefoon staat het daarna
 * als bestand klaar, ook zonder verbinding.
 */
function useAfbeeldingen() {
  const [klaar, setKlaar] = useState(false);
  useEffect(() => {
    // Lukt het inladen niet, dan start de app toch; de afbeeldingen laden dan gewoon later.
    maakLokaleKopieen(Object.values(images))
      .catch(() => {})
      .finally(() => setKlaar(true));
    Asset.loadAsync(Object.values(modelFiles)).catch(() => {});
  }, []);
  return klaar;
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Fredoka_600SemiBold,
    Fredoka_700Bold,
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    Nunito_900Black,
  });
  const assetsReady = useAfbeeldingen();
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {/* Eerst de database op de telefoon met de audioboeken; de rest van de app gebruikt die. */}
      <LocalDatabase>
        <AppStateProvider>{fontsLoaded && assetsReady ? <Navigator /> : <Loading />}</AppStateProvider>
      </LocalDatabase>
    </SafeAreaProvider>
  );
}

function Navigator() {
  const { ready, loggedIn, hasPin, setParentUnlocked } = useApp();
  const segments = useSegments();
  const first: string | undefined = segments[0];
  const sitemap = useSitemap();
  const db = useSQLiteContext();

  // De catalogus blijft lokaal beschikbaar als het toestel offline gaat.
  useEffect(() => {
    if (!loggedIn) return;
    refreshAudiobookCatalog(db).catch((e: unknown) => console.warn('Audioboekcatalogus ophalen mislukt:', e));
  }, [db, loggedIn]);

  // Alle schermen die niet open zijn: die vragen om een ingelogde ouder met een pincode.
  const protectedRoutes = useMemo(() => {
    const listed = new Set([...ALWAYS, ...PUBLIC, ...SETUP]);
    const names = (sitemap?.children ?? []).map((c) => routeName(c.contextKey));
    return [...new Set(names)].filter((name) => !listed.has(name));
  }, [sitemap]);

  // Wie de ouderomgeving verlaat, bijvoorbeeld om een verhaal te starten of naar het kindportaal
  // te gaan, moet de volgende keer opnieuw de pincode invullen. Zo komt een kind met 'terug'
  // niet in de ouderomgeving.
  const inParentArea = first !== undefined && PARENT_AREA.includes(first);
  useEffect(() => {
    if (!inParentArea) setParentUnlocked(false);
  }, [inParentArea, setParentUnlocked]);

  // Zonder de lijst met schermen kan niet worden bepaald wat afgeschermd is; dan niets tonen.
  if (!ready || !sitemap) return <Loading />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.cream } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="+not-found" />
      <Stack.Protected guard={!loggedIn} redirectTo="/">
        {PUBLIC.map((name) => (
          <Stack.Screen key={name} name={name} />
        ))}
      </Stack.Protected>
      <Stack.Protected guard={loggedIn} redirectTo="/">
        {SETUP.map((name) => (
          <Stack.Screen key={name} name={name} />
        ))}
        <Stack.Protected guard={hasPin} redirectTo="/">
          {protectedRoutes.map((name) => (
            <Stack.Screen key={name} name={name} />
          ))}
        </Stack.Protected>
      </Stack.Protected>
    </Stack>
  );
}
