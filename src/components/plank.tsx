import React from 'react';
import { Pressable, StyleProp, Text, TextProps, View, ViewStyle } from 'react-native';
import { fonts, plank } from '@/theme';
import { Glyph, GlyphName } from './Glyph';

// Bouwstenen voor de schermen uit het tweede ontwerp: Nunito, oranje koppen en witte kaarten.

const weights = {
  medium: fonts.medium,
  semi: fonts.body,
  bold: fonts.bodyBold,
  extra: fonts.bodyExtra,
  black: fonts.black,
};

type TProps = TextProps & {
  size?: number;
  weight?: keyof typeof weights;
  color?: string;
  center?: boolean;
  /** Regelhoogte als factor van de lettergrootte. */
  leading?: number;
};

export function T({ size = 16, weight = 'medium', color = plank.text, center, leading = 1.3, style, ...rest }: TProps) {
  return (
    <Text
      {...rest}
      style={[
        { fontFamily: weights[weight], fontSize: size, lineHeight: Math.round(size * leading), color },
        center ? { textAlign: 'center' } : null,
        style,
      ]}
    />
  );
}

export function PillButton({
  label,
  onPress,
  icon,
  variant = 'primary',
  height = 58,
  size = 18,
  style,
  disabled,
}: {
  label: string;
  onPress: () => void;
  icon?: GlyphName;
  variant?: 'primary' | 'secondary';
  height?: number;
  size?: number;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        {
          height,
          borderRadius: 100,
          paddingHorizontal: 18,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: icon && height < 50 ? 8 : 10,
          backgroundColor: primary ? plank.accent : plank.card,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {icon ? <Glyph name={icon} /> : null}
      <T size={size} weight="extra" color={primary ? '#FFFFFF' : plank.accent} leading={1.2}>
        {label}
      </T>
    </Pressable>
  );
}

export function ProgressBar({ value, height }: { value: number; height: number }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ height, borderRadius: 100, backgroundColor: plank.line, overflow: 'hidden' }}>
      <View style={{ height, width: `${v * 100}%`, borderRadius: 100, backgroundColor: plank.accent }} />
    </View>
  );
}

/** Ronde knop met een icoon, zoals de terugknop en het slotje rechtsboven. */
export function RoundButton({
  label,
  onPress,
  size = 44,
  bg = plank.cardSoft,
  children,
}: {
  label: string;
  onPress: () => void;
  size?: number;
  bg?: string;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.8 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}

/** Rij in een instellingenkaart: icoon, titel, uitleg en een pijltje. */
export function SettingLink({
  icon,
  title,
  hint,
  onPress,
}: {
  icon: GlyphName;
  title: string;
  hint: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 11, opacity: pressed ? 0.7 : 1 })}
    >
      <Glyph name={icon} />
      <View style={{ flex: 1, gap: 2 }}>
        <T size={15} weight="extra" color={plank.title}>
          {title}
        </T>
        <T size={12}>{hint}</T>
      </View>
      <Glyph name="chevron-right-20" size={19} />
    </Pressable>
  );
}
