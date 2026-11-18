import { SQLiteProvider } from 'expo-sqlite';
import React, { Suspense, useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { Loading } from '@/components/ui';
import { prepareLocalDatabase } from './local';

/**
 * Opent de database op de telefoon (SQLite) met de audioboeken, en toont de rest van de app pas als
 * die klaar is (zie local.ts).
 */
export function LocalDatabase({ children }: { children: React.ReactNode }) {
  const lock = useBrowserLock();
  if (lock === 'waiting') return <Loading />;
  if (lock === 'other-tab') return <OtherTab />;
  return (
    <Suspense fallback={<Loading />}>
      <SQLiteProvider databaseName="storywalk.db" onInit={prepareLocalDatabase} useSuspense>
        {children}
      </SQLiteProvider>
    </Suspense>
  );
}

// Alleen in de browser. SQLite bewaart het databasebestand daar in de opslag van de browser, en dat
// bestand kan maar door één pagina tegelijk open zijn. Daarom houdt de app een web lock vast zolang
// hij open is:
// - Chrome houdt een pagina met een web lock niet bevroren in het geheugen (de back/forward cache)
//   als je een ander adres intikt. Anders bleef het bestand bezet en bleef de nieuwe pagina leeg.
// - Staat de app al open in een ander tabblad, dan zegt hij dat. Sluit je dat tabblad, dan gaat hij
//   vanzelf verder.
// Op de telefoon is er maar één app tegelijk; daar is dit niet nodig.
type LockState = 'ready' | 'waiting' | 'other-tab';

const hasLocks = Platform.OS === 'web' && typeof navigator !== 'undefined' && 'locks' in navigator;

// Eén lock per pagina, ook als dit bestand bij het ontwikkelen opnieuw wordt geladen (Fast Refresh).
const shared = globalThis as typeof globalThis & { __storywalkDatabaseLock?: Promise<void> };
const holdLock = () =>
  (shared.__storywalkDatabaseLock ??= new Promise<void>((granted) => {
    navigator.locks.request('storywalk-database', () => {
      granted();
      // Niet loslaten: de browser geeft de lock vrij als de pagina sluit.
      return new Promise<void>(() => {});
    });
  }));

function useBrowserLock(): LockState {
  const [state, setState] = useState<LockState>(hasLocks ? 'waiting' : 'ready');
  useEffect(() => {
    if (!hasLocks) return;
    let mounted = true;
    // Bij herladen laat de vorige pagina de lock heel even later los; pas daarna is het een ander tabblad.
    const slow = setTimeout(() => mounted && setState('other-tab'), 2000);
    holdLock().then(() => {
      clearTimeout(slow);
      if (mounted) setState('ready');
    });
    return () => {
      mounted = false;
      clearTimeout(slow);
    };
  }, []);
  return state;
}

function OtherTab() {
  return (
    <View className="flex-1 items-center justify-center gap-2 bg-cream px-8">
      <Text accessibilityRole="header" className="text-center font-nunito-extra text-[22px] text-ink">
        StoryWalk is al open in een ander tabblad
      </Text>
      <Text className="text-center font-nunito-medium text-[16px] text-muted">Sluit dat tabblad; dan gaat de app hier vanzelf verder.</Text>
    </View>
  );
}
