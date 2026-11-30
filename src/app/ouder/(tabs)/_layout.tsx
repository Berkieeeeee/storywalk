import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ParentGate } from '@/components/ouder';
import { TabBar } from '@/components/TabBar';
import { useApp } from '@/state/AppState';
import { ParentChildContext } from '@/state/ChildId';
import { plank } from '@/theme';

// De ouderomgeving: eerst de pincode, daarna Vandaag, Verhalen, Locatie en het ouderoverzicht. Wie de
// ouderomgeving verlaat, moet de volgende keer opnieuw de pincode invullen (zie src/app/_layout.tsx).
export default function Ouderomgeving() {
  const { state, parentUnlocked } = useApp();
  const [childId, setChildId] = useState(state.children[0]?.id);

  if (!parentUnlocked) {
    return (
      <SafeAreaView className="flex-1 bg-plank-paper">
        <ParentGate onBack={() => router.back()} />
      </SafeAreaView>
    );
  }

  return (
    <ParentChildContext.Provider value={{ childId, setChildId }}>
      <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: plank.paper } }}>
        <Tabs.Screen name="index" options={{ title: 'Vandaag' }} />
        <Tabs.Screen name="verhalen" options={{ title: 'Verhalen' }} />
        <Tabs.Screen name="locatie" options={{ title: 'Locatie' }} />
        <Tabs.Screen name="overzicht" options={{ title: 'Ouders' }} />
        <Tabs.Screen name="upload" options={{ title: 'Upload' }} />
      </Tabs>
    </ParentChildContext.Provider>
  );
}
