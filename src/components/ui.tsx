import { Image } from 'expo-image';
import React from 'react';
import { Pressable, Text, TextProps, View } from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';
import { Circle } from 'react-native-svg';
import { avatars, AvatarKey } from '@/data/images';
import { colors } from '@/theme';
import { Icon, IconName } from './Icon';
import { Svg } from './NativeWindSvg';

type TxtProps = Omit<TextProps, 'style'> & {
  variant?: 'title' | 'h2' | 'h3' | 'body' | 'small' | 'label';
  color?: string;
  center?: boolean;
  className?: string;
};

const textClasses = {
  title: 'font-title text-[32px] leading-9 text-ink',
  h2: 'font-title text-[26px] leading-[30px] text-ink',
  h3: 'font-title-semi text-xl leading-6 text-ink',
  body: 'font-nunito-semi text-[17px] leading-6 text-ink',
  small: 'font-nunito-semi text-sm leading-[19px] text-muted',
  label: 'font-nunito-extra text-[15px] text-ink',
};

const textColors: Record<string, string> = {
  [colors.cream]: 'text-cream',
  [colors.card]: 'text-card',
  [colors.line]: 'text-line',
  [colors.sand]: 'text-sand',
  [colors.dash]: 'text-dash',
  [colors.ink]: 'text-ink',
  [colors.muted]: 'text-muted',
  [colors.clay]: 'text-clay',
  [colors.clayDark]: 'text-clayDark',
  [colors.claySoft]: 'text-claySoft',
  [colors.orange]: 'text-orange',
  [colors.green]: 'text-green',
  [colors.greenSoft]: 'text-greenSoft',
  [colors.greenDark]: 'text-greenDark',
  [colors.night]: 'text-night',
  [colors.night2]: 'text-night2',
  [colors.night3]: 'text-night3',
  [colors.nightText]: 'text-nightText',
  [colors.moon]: 'text-moon',
  [colors.gold]: 'text-gold',
  [colors.white]: 'text-white',
  '#B3261E': 'text-danger',
};

export function Txt({ variant = 'body', color, center, className = '', ...rest }: TxtProps) {
  const colorClass = color ? textColors[color] : undefined;
  return (
    <Text
      {...rest}
      className={`${textClasses[variant]} ${colorClass ?? ''} ${center ? 'text-center' : ''} ${className}`}
      style={color && !colorClass ? { color } : undefined}
    />
  );
}

export function Screen({
  children,
  dark,
  className = '',
  edges,
}: {
  children: React.ReactNode;
  dark?: boolean;
  className?: string;
  /** Zonder 'bottom' als er een tabbalk onder het scherm staat. */
  edges?: Edge[];
}) {
  return (
    <SafeAreaView edges={edges} className={`flex-1 ${dark ? 'bg-night' : 'bg-cream'}`}>
      <View className={`flex-1 gap-[18px] px-5 pt-3 pb-5 ${className}`}>{children}</View>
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
  const bg = variant === 'primary' ? 'bg-clay' : variant === 'moon' ? 'bg-moon' : 'border-2 border-line bg-card';
  const fg = variant === 'primary' ? 'text-white' : variant === 'moon' ? 'text-night' : 'text-ink';
  const h = size === 'lg' ? 'h-20' : 'h-[58px]';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      className={`flex-row items-center justify-center gap-3 rounded-full px-6 ${h} ${bg} active:opacity-[0.85] disabled:opacity-50`}
    >
      {icon ? <Icon name={icon} size={size === 'lg' ? 32 : 22} color={variant === 'primary' ? colors.white : variant === 'moon' ? colors.night : colors.ink} /> : null}
      <Text className={`font-title ${size === 'lg' ? 'text-[26px]' : 'text-[19px]'} ${fg}`}>{label}</Text>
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
      className={`items-center justify-center active:opacity-80 ${bg === colors.card ? 'border border-line' : ''}`}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg }}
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

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <View className={`rounded-[28px] border border-line bg-card p-4 ${className}`}>{children}</View>;
}

/** Ring die laat zien hoe ver het kind is (0 tot 1). */
export function ProgressRing({ size, progress, track, fill, children }: { size: number; progress: number; track: string; fill: string; children?: React.ReactNode }) {
  const stroke = size * 0.073;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  return (
    <View className="items-center justify-center" style={{ width: size, height: size }}>
      <Svg width={size} height={size} className="absolute inset-0">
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
    <View className="flex-row gap-1.5" accessibilityLabel={`${filled} van de ${total} voetjes`}>
      {Array.from({ length: total }).map((_, i) => (
        <Icon key={i} name="foot" size={32} color={i < filled ? colors.green : colors.sand} />
      ))}
    </View>
  );
}
