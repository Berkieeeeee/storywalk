import { Image as ExpoImage, ImageProps } from 'expo-image';
import { cssInterop } from 'nativewind';
import React from 'react';
import { lokaleBron } from '@/data/lokaleKopie';

cssInterop(ExpoImage, { className: 'style' });

/**
 * De afbeelding van expo-image, met `className` van NativeWind. Heeft de app een kopie van de
 * afbeelding op het toestel (src/data/lokaleKopie.ts), dan toont hij die, zodat hij ook zonder
 * verbinding te zien blijft. Gebruik daarom deze en niet die van expo-image zelf.
 */
export function Image({ source, ...props }: ImageProps) {
  return <ExpoImage source={lokaleBron(source)} {...props} />;
}
