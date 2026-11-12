import { Redirect, useLocalSearchParams } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import React, { useEffect } from 'react';
import { TabBar } from '@/components/TabBar';
import { useApp } from '@/state/AppState';
import { ChildIdContext } from '@/state/ChildId';
import { plank } from '@/theme';

export default function KindTabs() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getChild, setParentUnlocked } = useApp();

  // De ouderomgeving gaat weer op slot zodra het kind deze schermen verlaat.
  useEffect(() => () => setParentUnlocked(false), [setParentUnlocked]);

  if (!getChild(id)) return <Redirect href="/kind" />;

  return (
    <ChildIdContext.Provider value={id}>
      <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: plank.paper } }}>
        <Tabs.Screen name="index" options={{ title: 'Vandaag' }} />
        <Tabs.Screen name="verhalen" options={{ title: 'Verhalen' }} />
        <Tabs.Screen name="schatten" options={{ title: 'Schatten' }} />
        <Tabs.Screen name="ouders" options={{ title: 'Ouders' }} />
      </Tabs>
    </ChildIdContext.Provider>
  );
}
