import { router } from 'expo-router';
import React, { useEffect } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ParentDashboard, ParentGate } from '@/components/ouder';
import { useApp } from '@/state/AppState';
import { plank } from '@/theme';

// De ouderomgeving via 'Voor ouders' op het scherm 'Wie gaat er lopen?'.
export default function Ouderomgeving() {
  const { parentUnlocked, setParentUnlocked } = useApp();

  useEffect(() => () => setParentUnlocked(false), [setParentUnlocked]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: plank.paper }}>
      {parentUnlocked ? (
        <ParentDashboard
          onLock={() => {
            setParentUnlocked(false);
            router.back();
          }}
        />
      ) : (
        <ParentGate onBack={() => router.back()} />
      )}
    </SafeAreaView>
  );
}
