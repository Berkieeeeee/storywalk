import '../../global.css';
import { Fredoka_600SemiBold, Fredoka_700Bold, useFonts } from '@expo-google-fonts/fredoka';
import { Nunito_500Medium, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black } from '@expo-google-fonts/nunito';
import { useAssets } from 'expo-asset';
import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { glyphSources } from '@/components/Glyph';
import { Loading } from '@/components/ui';
import { images } from '@/data/images';
import { AppStateProvider, useApp } from '@/state/AppState';
import { colors } from '@/theme';

// Schermen die je zonder account mag zien. De rest vraagt om een ingelogde ouder.
const OPEN = ['welkom', 'inloggen', 'registreren'];

// Iconen en illustraties die vooraf ingeladen worden, zodat ze niet pas later verschijnen.
const PRELOAD = [...glyphSources, ...Object.values(images)];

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
  const [assets, assetsError] = useAssets(PRELOAD);
  // Lukt het inladen niet, dan start de app toch; de afbeeldingen laden dan gewoon later.
  const assetsReady = assets !== undefined || assetsError !== undefined;
  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <StatusBar style="dark" />
        {fontsLoaded && assetsReady ? <Navigator /> : <Loading />}
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

function Navigator() {
  const { ready, loggedIn } = useApp();
  const segments = useSegments();
  const first: string | undefined = segments[0];

  // Uitgelogd, of de sessie is verlopen: terug naar het begin.
  useEffect(() => {
    if (!ready || loggedIn || first === undefined || OPEN.includes(first)) return;
    if (router.canDismiss()) router.dismissAll();
    router.replace('/welkom');
  }, [ready, loggedIn, first]);

  if (!ready) return <Loading />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.cream } }} />;
}
