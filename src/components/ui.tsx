import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, TextProps, View, ViewStyle } from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { avatars, AvatarKey } from '@/data/images';
import { colors, fonts } from '@/theme';
import { Icon, IconName } from './Icon';

type TxtProps = TextProps & {
  variant?: 'title' | 'h2' | 'h3' | 'body' | 'small' | 'label';
  color?: string;
  center?: boolean;
};

export function Txt({ variant = 'body', color, center, style, ...rest }: TxtProps) {
  return <Text {...rest} style={[styles[variant], color ? { color } : null, center ? { textAlign: 'center' } : null, style]} />;
}

export function Screen({
  children,
  dark,
  style,
  edges,
}: {
  children: React.ReactNode;
  dark?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Zonder 'bottom' als er een tabbalk onder het scherm staat. */
  edges?: Edge[];
}) {
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: dark ? colors.night : colors.cream }}>
      <View style={[{ flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, gap: 18 }, style]}>{children}</View>
    </SafeAreaView>
  );
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'moon';
  size?: 'md' | 'lg';
  disabled?: boolean;
};

export function Button({ label, onPress, icon, variant = 'primary', size = 'md', disabled }: ButtonProps) {
  const bg = variant === 'primary' ? colors.clay : variant === 'moon' ? colors.moon : colors.card;
  const fg = variant === 'primary' ? colors.white : variant === 'moon' ? colors.night : colors.ink;
  const h = size === 'lg' ? 80 : 58;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { height: h, borderRadius: h / 2, backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        variant === 'secondary' && { borderWidth: 2, borderColor: colors.line },
      ]}
    >
      {icon ? <Icon name={icon} size={size === 'lg' ? 32 : 22} color={fg} /> : null}
      <Text style={[styles.buttonText, { color: fg, fontSize: size === 'lg' ? 26 : 19 }]}>{label}</Text>
    </Pressable>
  );
}

export function CircleButton({
  icon,
  label,
  onPress,
  size = 56,
  bg = colors.card,
  color = colors.ink,
}: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  size?: number;
  bg?: string;
  color?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 },
        bg === colors.card && { borderWidth: 1, borderColor: colors.line },
      ]}
    >
      <Icon name={icon} size={size * 0.46} color={color} />
    </Pressable>
  );
}

export function Avatar({ avatar, size = 56, border }: { avatar: AvatarKey; size?: number; border?: string }) {
  return (
    <Image
      source={avatars[avatar].image}
      accessibilityLabel={avatars[avatar].label}
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: border ? 3 : 0, borderColor: border }}
      contentFit="cover"
    />
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Ring die laat zien hoe ver het kind is (0 tot 1). */
export function ProgressRing({ size, progress, track, fill, children }: { size: number; progress: number; track: string; fill: string; children?: React.ReactNode }) {
  const stroke = size * 0.073;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={fill}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * p} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

/** Rij voetjes: hoeveel stukjes van het dagdoel al gelopen zijn. Voor kinderen die nog niet lezen. */
export function Footprints({ filled, total = 5 }: { filled: number; total?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`${filled} van de ${total} voetjes`}>
      {Array.from({ length: total }).map((_, i) => (
        <Icon key={i} name="foot" size={32} color={i < filled ? colors.green : colors.sand} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.title, fontSize: 32, lineHeight: 36, color: colors.ink },
  h2: { fontFamily: fonts.title, fontSize: 26, lineHeight: 30, color: colors.ink },
  h3: { fontFamily: fonts.titleSemi, fontSize: 20, lineHeight: 24, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 17, lineHeight: 24, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.muted },
  label: { fontFamily: fonts.bodyExtra, fontSize: 15, color: colors.ink },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
  buttonText: { fontFamily: fonts.title },
  card: { backgroundColor: colors.card, borderRadius: 28, padding: 16, borderWidth: 1, borderColor: colors.line },
});
