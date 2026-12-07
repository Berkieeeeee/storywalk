import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors } from '@/theme';
import { Icon } from './Icon';
import { Txt } from './ui';

export const PIN_LENGTH = 4;

/** Hoeveel seconden er nog gewacht moet worden tot `until` (Date.now()); telt elke seconde af. */
export function useWaitSeconds(until: number) {
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((until - Date.now()) / 1000)));
  useEffect(() => {
    const left = () => Math.max(0, Math.ceil((until - Date.now()) / 1000));
    setSeconds(left());
    if (left() === 0) return;
    const timer = setInterval(() => {
      const s = left();
      setSeconds(s);
      if (s === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return seconds;
}

/** Melding tijdens de wachttijd na te veel foute pincodes. */
export function waitMessage(seconds: number) {
  if (seconds > 60) {
    const minutes = Math.ceil(seconds / 60);
    return `Te vaak geprobeerd. Probeer het over ${minutes} ${minutes === 1 ? 'minuut' : 'minuten'} opnieuw.`;
  }
  return `Te vaak geprobeerd. Probeer het over ${seconds} ${seconds === 1 ? 'seconde' : 'seconden'} opnieuw.`;
}

/**
 * Een nieuwe pincode kiezen en herhalen. Roept `onDone` aan zodra beide keren hetzelfde is ingevuld.
 * Vult het scherm: de cijfertoetsen staan onderaan.
 */
export function ChoosePin({ onDone }: { onDone: (pin: string) => void | Promise<void> }) {
  const [first, setFirst] = useState('');
  const [value, setValue] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const repeat = first !== '';

  const restart = () => {
    setValue('');
    setFirst('');
  };

  const onChange = (v: string) => {
    setValue(v);
    setMismatch(false);
    if (v.length < PIN_LENGTH) return;
    if (!repeat) {
      setTimeout(() => {
        setFirst(v);
        setValue('');
      }, 150);
      return;
    }
    if (v === first) {
      void onDone(v);
      return;
    }
    setMismatch(true);
    setTimeout(restart, 700);
  };

  return (
    <>
      <View className="gap-2">
        <Txt variant="title">{repeat ? 'Herhaal je pincode' : 'Kies een pincode'}</Txt>
        <Txt color={mismatch ? '#B3261E' : colors.muted}>
          {mismatch
            ? 'De pincodes zijn niet hetzelfde. Probeer het opnieuw.'
            : repeat
              ? 'Vul dezelfde vier cijfers nog een keer in.'
              : 'Met deze vier cijfers kom je op deze telefoon in de ouderomgeving. Kies iets wat je kind niet weet.'}
        </Txt>
      </View>
      <View className="mt-2 gap-3">
        <PinDots length={value.length} error={mismatch} />
        {repeat && !mismatch && (
          <Pressable accessibilityRole="button" onPress={restart} className="h-10 items-center justify-center self-center px-4">
            <Txt variant="label" color={colors.clay}>
              Herhaal je pincode
            </Txt>
          </Pressable>
        )}
      </View>
      <View className="mt-auto">
        <PinPad value={value} onChange={onChange} />
      </View>
    </>
  );
}

export function PinDots({ length, error }: { length: number; error?: boolean }) {
  return (
    <View className="flex-row justify-center gap-[18px]" accessibilityLabel={`${length} van de ${PIN_LENGTH} cijfers ingevuld`}>
      {Array.from({ length: PIN_LENGTH }).map((_, i) => (
        <View
          key={i}
          className={`h-[18px] w-[18px] rounded-full ${i < length ? (error ? 'bg-danger' : 'bg-clay') : 'border-2 border-[#CDBFA8]'}`}
        />
      ))}
    </View>
  );
}

export function PinPad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const press = (d: string) => {
    if (value.length < PIN_LENGTH) onChange(value + d);
  };
  const rows = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
  ];
  return (
    <View className="gap-3.5 px-2">
      {rows.map((r) => (
        <View key={r.join('')} className="flex-row gap-3.5">
          {r.map((d) => (
            <Key key={d} label={d} onPress={() => press(d)} />
          ))}
        </View>
      ))}
      <View className="flex-row gap-3.5">
        <View className="flex-1" />
        <Key label="0" onPress={() => press('0')} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Wis laatste cijfer"
          onPress={() => onChange(value.slice(0, -1))}
          className="h-[68px] flex-1 items-center justify-center rounded-[34px]"
        >
          <Icon name="delete" size={30} />
        </Pressable>
      </View>
    </View>
  );
}

function Key({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className="h-[68px] flex-1 items-center justify-center rounded-[34px] border border-line bg-card active:bg-claySoft">
      <Text className="font-title-semi text-[28px] text-ink">{label}</Text>
    </Pressable>
  );
}
