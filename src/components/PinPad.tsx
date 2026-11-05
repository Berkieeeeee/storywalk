import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@/theme';
import { Icon } from './Icon';

export const PIN_LENGTH = 4;

export function PinDots({ length, error }: { length: number; error?: boolean }) {
  return (
    <View style={styles.dots} accessibilityLabel={`${length} van de ${PIN_LENGTH} cijfers ingevuld`}>
      {Array.from({ length: PIN_LENGTH }).map((_, i) => (
        <View
          key={i}
          style={[styles.dot, i < length ? { backgroundColor: error ? '#B3261E' : colors.clay } : { borderWidth: 2, borderColor: '#CDBFA8' }]}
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
    <View style={{ gap: 14, paddingHorizontal: 8 }}>
      {rows.map((r) => (
        <View key={r.join('')} style={styles.row}>
          {r.map((d) => (
            <Key key={d} label={d} onPress={() => press(d)} />
          ))}
        </View>
      ))}
      <View style={styles.row}>
        <View style={{ flex: 1 }} />
        <Key label="0" onPress={() => press('0')} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Wis laatste cijfer"
          onPress={() => onChange(value.slice(0, -1))}
          style={[styles.key, { backgroundColor: 'transparent', borderWidth: 0 }]}
        >
          <Icon name="delete" size={30} />
        </Pressable>
      </View>
    </View>
  );
}

function Key({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.key, pressed && { backgroundColor: colors.claySoft }]}>
      <Text style={styles.keyText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 18 },
  dot: { width: 18, height: 18, borderRadius: 9 },
  row: { flexDirection: 'row', gap: 14 },
  key: { flex: 1, height: 68, borderRadius: 34, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  keyText: { fontFamily: fonts.titleSemi, fontSize: 28, color: colors.ink },
});
