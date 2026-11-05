import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Icon } from '@/components/Icon';
import { PIN_LENGTH, PinDots, PinPad } from '@/components/PinPad';
import { CircleButton, Screen, Txt } from '@/components/ui';
import { useApp } from '@/state/AppState';
import { colors } from '@/theme';

export default function Ouderpoort() {
  const { verifyPin } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [tries, setTries] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);

  const locked = Date.now() < lockedUntil;

  const onChange = async (v: string) => {
    if (locked) return;
    setError(false);
    setPin(v);
    if (v.length < PIN_LENGTH) return;
    if (await verifyPin(v)) {
      router.replace('/ouder');
      return;
    }
    setError(true);
    const next = tries + 1;
    setTries(next);
    if (next >= 5) {
      setLockedUntil(Date.now() + 30_000);
      setTries(0);
    }
    setTimeout(() => setPin(''), 600);
  };

  return (
    <Screen style={{ paddingHorizontal: 28, gap: 22 }}>
      <CircleButton icon="back" label="Terug" onPress={() => router.back()} />
      <View style={{ alignItems: 'center', gap: 12 }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: colors.claySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="lock" size={40} color={colors.clayDark} />
        </View>
        <Txt variant="h2">Ouderomgeving</Txt>
        <Txt variant="small" style={{ fontSize: 16 }} color={error ? '#B3261E' : colors.muted}>
          {locked ? 'Te vaak geprobeerd. Wacht 30 seconden.' : error ? 'Die pincode klopt niet' : 'Vul je pincode in'}
        </Txt>
      </View>
      <PinDots length={pin.length} error={error} />
      <View style={{ marginTop: 'auto' }}>
        <PinPad value={pin} onChange={onChange} />
      </View>
    </Screen>
  );
}
