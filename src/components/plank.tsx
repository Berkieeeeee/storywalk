import React from 'react';
import { Pressable, Text, TextProps, View } from 'react-native';
import { plank } from '@/theme';
import { Glyph, GlyphName } from './Glyph';

// Bouwstenen voor de schermen uit het tweede ontwerp: Nunito, oranje koppen en witte kaarten.

const weights = {
  medium: 'font-nunito-medium',
  semi: 'font-nunito-semi',
  bold: 'font-nunito-bold',
  extra: 'font-nunito-extra',
  black: 'font-nunito-black',
};

const colors: Record<string, string> = {
  [plank.paper]: 'text-plank-paper',
  [plank.card]: 'text-plank-card',
  [plank.cardSoft]: 'text-plank-cardSoft',
  [plank.line]: 'text-plank-line',
  [plank.peach]: 'text-plank-peach',
  [plank.title]: 'text-plank-title',
  [plank.accent]: 'text-plank-accent',
  [plank.text]: 'text-plank-text',
  [plank.textSoft]: 'text-plank-textSoft',
  '#FFFFFF': 'text-white',
  '#B3261E': 'text-danger',
};

type TProps = Omit<TextProps, 'style'> & {
  size?: number;
  weight?: keyof typeof weights;
  color?: string;
  center?: boolean;
  className?: string;
  /** Regelhoogte als factor van de lettergrootte. */
  leading?: number;
};

export function T({ size = 16, weight = 'medium', color = plank.text, center, leading = 1.3, className = '', ...rest }: TProps) {
  const colorClass = colors[color];
  return (
    <Text
      {...rest}
      className={`${weights[weight]} text-[${size}px] leading-[${Math.round(size * leading)}px] ${colorClass ?? ''} ${center ? 'text-center' : ''} ${className}`}
      style={colorClass ? undefined : { color }}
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
  className = '',
  disabled,
}: {
  label: string;
  onPress: () => void;
  icon?: GlyphName;
  /** `danger`: rood, voor iets wat niet ongedaan kan worden gemaakt, zoals verwijderen. */
  variant?: 'primary' | 'secondary' | 'danger';
  height?: number;
  size?: number;
  className?: string;
  disabled?: boolean;
}) {
  const bg = { primary: 'bg-plank-accent', secondary: 'bg-plank-card', danger: 'bg-danger' }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      className={`h-[${height}px] flex-row items-center justify-center rounded-full px-[18px] ${icon && height < 50 ? 'gap-2' : 'gap-2.5'} ${bg} active:opacity-[0.85] disabled:opacity-50 ${className}`}
    >
      {icon ? <Glyph name={icon} /> : null}
      <T size={size} weight="extra" color={variant === 'secondary' ? plank.accent : '#FFFFFF'} leading={1.2}>
        {label}
      </T>
    </Pressable>
  );
}

export function ProgressBar({ value, height }: { value: number; height: number }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <View className={`h-[${height}px] overflow-hidden rounded-full bg-plank-line`}>
      <View className="h-full rounded-full bg-plank-accent" style={{ width: `${v * 100}%` }} />
    </View>
  );
}

/** Ronde knop met een icoon, zoals de terugknop en het slotje rechtsboven. */
export function RoundButton({
  label,
  onPress,
  size = 44,
  bg = plank.cardSoft,
  disabled,
  children,
}: {
  label: string;
  onPress: () => void;
  size?: number;
  bg?: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      className="items-center justify-center active:opacity-80 disabled:opacity-50"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg }}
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
      className="flex-row items-center gap-[11px] py-[11px] active:opacity-70"
    >
      <Glyph name={icon} />
      <View className="flex-1 gap-0.5">
        <T size={15} weight="extra" color={plank.title}>
          {title}
        </T>
        <T size={12}>{hint}</T>
      </View>
      <Glyph name="chevron-right-20" size={19} />
    </Pressable>
  );
}
