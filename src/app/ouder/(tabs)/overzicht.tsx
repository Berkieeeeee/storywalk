import { router } from 'expo-router';
import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ParentDashboard } from '@/components/ouder';
import { useApp } from '@/state/AppState';
import { useParentChild } from '@/state/ChildId';
import { plank } from '@/theme';

export default function Overzicht() {
  const { setParentUnlocked } = useApp();
  const { child, setChildId } = useParentChild();

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: plank.paper }}>
      <ParentDashboard
        child={child}
        onPickChild={setChildId}
        onLock={() => {
          setParentUnlocked(false);
          router.dismissTo('/kind');
        }}
      />
    </SafeAreaView>
  );
}
