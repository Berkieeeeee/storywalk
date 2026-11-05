import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import React, { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ParentGate } from '@/components/ouder';
import { TabBar } from '@/components/TabBar';
import { useApp } from '@/state/AppState';
import { ParentChildContext } from '@/state/ChildId';
import { plank } from '@/theme';

// De ouderomgeving: eerst de pincode, daarna Vandaag, Verhalen en het ouderoverzicht.
export default function Ouderomgeving() {
  const { state, parentUnlocked, setParentUnlocked } = useApp();
  const [childId, setChildId] = useState(state.children[0]?.id);

  // Wie de ouderomgeving verlaat, moet de volgende keer opnieuw de pincode invullen.
  useEffect(() => () => setParentUnlocked(false), [setParentUnlocked]);

  if (!parentUnlocked) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: plank.paper }}>
        <ParentGate onBack={() => router.back()} />
      </SafeAreaView>
    );
  }

  return (
    <ParentChildContext.Provider value={{ childId, setChildId }}>
      <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: plank.paper } }}>
        <Tabs.Screen name="index" options={{ title: 'Vandaag' }} />
        <Tabs.Screen name="verhalen" options={{ title: 'Verhalen' }} />
        <Tabs.Screen name="overzicht" options={{ title: 'Ouders' }} />
      </Tabs>
    </ParentChildContext.Provider>
  );
}
