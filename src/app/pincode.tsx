import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { PIN_LENGTH, PinDots, PinPad } from '@/components/PinPad';
import { Screen, Txt } from '@/components/ui';
import { useApp } from '@/state/AppState';
import { colors } from '@/theme';

// Na het inloggen op een nieuwe telefoon: de pincode voor de ouderomgeving hoort bij het toestel.
export default function Pincode() {
  const { changePin } = useApp();
  const [first, setFirst] = useState('');
  const [value, setValue] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [mismatch, setMismatch] = useState(false);

  const onChange = async (v: string) => {
    setValue(v);
    setMismatch(false);
    if (v.length < PIN_LENGTH) return;
    if (!repeat) {
      setFirst(v);
      setTimeout(() => {
        setValue('');
        setRepeat(true);
      }, 150);
      return;
    }
    if (v === first) {
      await changePin(v);
      router.replace('/kind');
      return;
    }
    setMismatch(true);
    setTimeout(() => {
      setValue('');
      setFirst('');
      setRepeat(false);
    }, 700);
  };

  return (
    <Screen>
      <View className="mt-5 gap-2">
        <Txt variant="title">{repeat ? 'Herhaal je pincode' : 'Kies een pincode'}</Txt>
        <Txt color={mismatch ? '#B3261E' : colors.muted}>
          {mismatch
            ? 'De pincodes zijn niet hetzelfde. Probeer het opnieuw.'
            : 'Met deze vier cijfers kom je op deze telefoon in de ouderomgeving. Kies iets wat je kind niet weet.'}
        </Txt>
      </View>
      <View className="mt-2">
        <PinDots length={value.length} error={mismatch} />
      </View>
      <View className="mt-auto">
        <PinPad value={value} onChange={onChange} />
      </View>
    </Screen>
  );
}
