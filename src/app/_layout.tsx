import '../../global.css';
import { Fredoka_600SemiBold, Fredoka_700Bold, useFonts } from '@expo-google-fonts/fredoka';
import { Nunito_500Medium, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black } from '@expo-google-fonts/nunito';
import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Loading } from '@/components/ui';
import { AppStateProvider, useApp } from '@/state/AppState';
import { colors } from '@/theme';

// Schermen die je zonder account mag zien. De rest vraagt om een ingelogde ouder.
const OPEN = ['welkom', 'inloggen', 'registreren'];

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
  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <StatusBar style="dark" />
        {fontsLoaded ? <Navigator /> : <Loading />}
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
