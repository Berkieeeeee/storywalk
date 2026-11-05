import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon } from './Icon';

export const PIN_LENGTH = 4;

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
