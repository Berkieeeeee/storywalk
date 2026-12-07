import React from 'react';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'speaker'
  | 'reader'
  | 'lock'
  | 'check'
  | 'back'
  | 'pause'
  | 'play'
  | 'skip'
  | 'heart'
  | 'bag'
  | 'delete'
  | 'download'
  | 'feet'
  | 'foot'
  | 'figure'
  | 'plus'
  | 'minus'
  | 'shield'
  | 'star';

type Props = { name: IconName; size?: number; color?: string };

export function Icon({ name, size = 24, color = '#3B2A20' }: Props) {
  const stroke = { stroke: color, strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  switch (name) {
    case 'speaker':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M11 5 6 9H3v6h3l5 4V5z" {...stroke} />
          <Path d="M15.5 8.5a5 5 0 0 1 0 7" {...stroke} />
          <Path d="M18.5 5.5a9 9 0 0 1 0 13" {...stroke} />
        </Svg>
      );
    case 'reader':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Circle cx={8} cy={5.5} r={2.5} {...stroke} />
          <Path d="M6 9v3.5l4 2.5 3-2M6 12.5l-2 2 2 2 4-1M8 17l-1 3M11 16.5l1 3.5M11 15c2-1.5 5-1.5 7 0v5c-2-1.5-5-1.5-7 0M18 15c1.5-1 2.5-1 4 0v5c-1.5-1-2.5-1-4 0M19 5a4 4 0 0 1 2 1.5M19 2.5A7 7 0 0 1 22.5 5" {...stroke} />
        </Svg>
      );
    case 'lock':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Rect x={5} y={11} width={14} height={10} rx={2} {...stroke} />
          <Path d="M8 11V8a4 4 0 0 1 8 0v3" {...stroke} />
        </Svg>
      );
    case 'check':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="m5 12 5 5 9-10" {...stroke} strokeWidth={3} />
        </Svg>
      );
    case 'back':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="m15 6-6 6 6 6" {...stroke} strokeWidth={2.4} />
        </Svg>
      );
    case 'pause':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Rect x={6} y={4} width={4} height={16} rx={1.5} fill={color} />
          <Rect x={14} y={4} width={4} height={16} rx={1.5} fill={color} />
        </Svg>
      );
    case 'play':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z" fill={color} />
        </Svg>
      );
    case 'skip':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="m5 4 10 8-10 8z" {...stroke} />
          <Path d="M19 5v14" {...stroke} />
        </Svg>
      );
    case 'heart':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z" {...stroke} strokeWidth={2} />
        </Svg>
      );
    case 'bag':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M4 9h16v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" {...stroke} strokeWidth={2} />
          <Path d="M8 9V6a4 4 0 0 1 8 0v3" {...stroke} strokeWidth={2} />
        </Svg>
      );
    case 'delete':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" {...stroke} strokeWidth={2} />
          <Path d="m16 9-5 6M11 9l5 6" {...stroke} strokeWidth={2} />
        </Svg>
      );
    case 'download':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M12 3v12m0 0 5-5m-5 5-5-5M5 18v3h14v-3" {...stroke} />
        </Svg>
      );
    case 'feet':
      return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <G fill={color}>
            <Ellipse cx={14} cy={22} rx={7} ry={10} />
            <Circle cx={10} cy={9} r={2.5} />
            <Circle cx={16} cy={8} r={2.5} />
            <Ellipse cx={28} cy={26} rx={6} ry={9} />
            <Circle cx={25} cy={14} r={2.2} />
            <Circle cx={31} cy={13} r={2.2} />
          </G>
        </Svg>
      );
    case 'foot':
      return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <G fill={color}>
            <Ellipse cx={20} cy={24} rx={9} ry={12} />
            <Circle cx={14} cy={8} r={3} />
            <Circle cx={21} cy={6} r={3} />
            <Circle cx={27} cy={9} r={3} />
          </G>
        </Svg>
      );
    case 'figure':
      return (
        <Svg width={size} height={size * 1.26} viewBox="0 0 60 80">
          <Circle cx={30} cy={10} r={7} stroke={color} strokeWidth={4} fill="none" />
          <Path
            d="M30 18 V46 M30 26 L14 36 M30 26 L46 36 M30 46 L30 74 M30 46 L44 56 L38 64"
            stroke={color}
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      );
    case 'plus':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M12 5v14M5 12h14" {...stroke} strokeWidth={2.6} />
        </Svg>
      );
    case 'minus':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M5 12h14" {...stroke} strokeWidth={2.6} />
        </Svg>
      );
    case 'shield':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" {...stroke} strokeWidth={2} />
        </Svg>
      );
    case 'star':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="m12 2.5 2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5L2.5 9.3l6.6-.8z" fill={color} stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
        </Svg>
      );
  }
}
