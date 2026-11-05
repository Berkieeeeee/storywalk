import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ParentDashboard, ParentGate } from '@/components/ouder';
import { useApp } from '@/state/AppState';
import { useChildId } from '@/state/ChildId';
import { plank } from '@/theme';

export default function Ouders() {
  const id = useChildId();
  const { parentUnlocked, setParentUnlocked } = useApp();

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: plank.paper }}>
      {parentUnlocked ? <ParentDashboard initialChildId={id} onLock={() => setParentUnlocked(false)} /> : <ParentGate />}
    </SafeAreaView>
  );
}
