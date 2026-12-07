import { Redirect, useLocalSearchParams } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import React from 'react';
import { KidTabBar } from '@/components/TabBar';
import { useApp } from '@/state/AppState';
import { ChildIdContext } from '@/state/ChildId';
import { colors } from '@/theme';

// Het kindportaal: het avonturenpad, stickers, schatten en beloningen.
export default function Kindportaal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getChild } = useApp();

  if (!getChild(id)) return <Redirect href="/kind" />;

  return (
    <ChildIdContext.Provider value={id}>
      <Tabs tabBar={(props) => <KidTabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.cream } }}>
        <Tabs.Screen name="index" options={{ title: 'Avontuur' }} />
        <Tabs.Screen name="stickers" options={{ title: 'Stickers' }} />
        <Tabs.Screen name="schatten" options={{ title: 'Schatten' }} />
        <Tabs.Screen name="beloningen" options={{ title: 'Beloningen' }} />
      </Tabs>
    </ChildIdContext.Provider>
  );
}
