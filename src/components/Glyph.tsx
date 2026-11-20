import { Image } from 'expo-image';
import React from 'react';

// Iconen uit het Figma-ontwerp. Het getal is de grootte waarop ze in het ontwerp staan.
const glyphs = {
  pip: { src: require('../../assets/icons/pip.svg'), size: 36 },
  'play-24': { src: require('../../assets/icons/play-24.svg'), size: 24 },
  'play-18': { src: require('../../assets/icons/play-18.svg'), size: 18 },
  'pause-36': { src: require('../../assets/icons/pause-36.svg'), size: 36 },
  'footprints-17': { src: require('../../assets/icons/footprints-17.svg'), size: 17 },
  'footprints-21': { src: require('../../assets/icons/footprints-21.svg'), size: 21 },
  'footprints-25': { src: require('../../assets/icons/footprints-25.svg'), size: 25 },
  'footprints-28': { src: require('../../assets/icons/footprints-28.svg'), size: 28 },
  'headphones-15': { src: require('../../assets/icons/headphones-15.svg'), size: 15 },
  'headphones-17': { src: require('../../assets/icons/headphones-17.svg'), size: 17 },
  'headphones-20': { src: require('../../assets/icons/headphones-20.svg'), size: 20 },
  'lock-15': { src: require('../../assets/icons/lock-15.svg'), size: 15 },
  'lock-20': { src: require('../../assets/icons/lock-20.svg'), size: 20 },
  'lock-22': { src: require('../../assets/icons/lock-22.svg'), size: 22 },
  'chevron-right-20': { src: require('../../assets/icons/chevron-right-20.svg'), size: 20 },
  'chevron-down-20': { src: require('../../assets/icons/chevron-down-20.svg'), size: 20 },
  'chevron-down-24': { src: require('../../assets/icons/chevron-down-24.svg'), size: 24 },
  'house-22': { src: require('../../assets/icons/house-22.svg'), size: 22 },
  'book-open-22': { src: require('../../assets/icons/book-open-22.svg'), size: 22 },
  'map-pin-22': { src: require('../../assets/icons/map-pin-22.svg'), size: 22 },
  'locate-fixed-16': { src: require('../../assets/icons/locate-fixed-16.svg'), size: 16 },
  'locate-fixed-22': { src: require('../../assets/icons/locate-fixed-22.svg'), size: 22 },
  'volume-24': { src: require('../../assets/icons/volume-24.svg'), size: 24 },
  'rotate-ccw-30': { src: require('../../assets/icons/rotate-ccw-30.svg'), size: 30 },
  'rotate-cw-30': { src: require('../../assets/icons/rotate-cw-30.svg'), size: 30 },
  'list-music-22': { src: require('../../assets/icons/list-music-22.svg'), size: 22 },
  'minus-17': { src: require('../../assets/icons/minus-17.svg'), size: 17 },
  'plus-17': { src: require('../../assets/icons/plus-17.svg'), size: 17 },
  'user-round-21': { src: require('../../assets/icons/user-round-21.svg'), size: 21 },
  'shield-check-21': { src: require('../../assets/icons/shield-check-21.svg'), size: 21 },
} as const;

export type GlyphName = keyof typeof glyphs;

// Alle icoonbestanden, zodat de app ze bij het opstarten al kan inladen.
export const glyphSources = Object.values(glyphs).map((g) => g.src);

export function Glyph({ name, size }: { name: GlyphName; size?: number }) {
  const g = glyphs[name];
  const s = size ?? g.size;
  return <Image source={g.src} style={{ width: s, height: s }} contentFit="contain" accessible={false} />;
}
