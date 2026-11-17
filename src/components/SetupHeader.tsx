import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useApp } from '@/state/AppState';
import { colors } from '@/theme';
import { Txt } from './ui';

/** Aantal stappen bij een nieuw account: account maken, kind toevoegen, pincode kiezen. */
export const SETUP_STEPS = 3;

/**
 * Kop van de schermen waarop een ingelogde ouder afmaakt wat nog ontbreekt (kind, pincode).
 * Bij een nieuw account staat erbij welke stap het is. Uitloggen kan altijd, voor wie in het verkeerde account zit.
 */
export function SetupHeader({ step }: { step: number }) {
  const { justRegistered, logout } = useApp();
  const [busy, setBusy] = useState(false);

  const leave = () => {
    setBusy(true);
    // De app gaat vanzelf terug naar Welkom zodra de ouder is uitgelogd (zie src/app/_layout.tsx).
    logout().catch(() => setBusy(false));
  };

  return (
    <View className="h-14 flex-row items-center justify-between">
      <Txt variant="small">{justRegistered ? `Stap ${step} van ${SETUP_STEPS}` : ''}</Txt>
      <Pressable accessibilityRole="button" disabled={busy} onPress={leave} className="h-12 justify-center pl-4 disabled:opacity-50">
        <Txt variant="label" color={colors.clay}>
          Uitloggen
        </Txt>
      </Pressable>
    </View>
  );
}
