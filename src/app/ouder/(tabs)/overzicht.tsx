import { router } from 'expo-router';
import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ParentDashboard } from '@/components/ouder';
import { useApp } from '@/state/AppState';
import { useParentChild } from '@/state/ChildId';

export default function Overzicht() {
  const { setParentUnlocked } = useApp();
  const { child, setChildId } = useParentChild();

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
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
