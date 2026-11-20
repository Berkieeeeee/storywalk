import React, { useState } from 'react';
import { View } from 'react-native';
import { KAART_LAND, KaartProps, KaartRand, Punt } from './KaartOnderdelen';

export { VONDELPARK } from './KaartOnderdelen';
export type { Gebied, KaartProps, Punt } from './KaartOnderdelen';

// De kaart in de browser. react-native-maps werkt daar niet; in plaats daarvan staat hier de
// ingesloten kaart van OpenStreetMap. Die kan één speld tonen, dus `positie` (of anders `bestemming`)
// wel, maar de route niet.

export function Kaart({ gebied, plaats, positie, bestemming, className = '' }: KaartProps) {
  // Een nieuwe sleutel laadt de kaart opnieuw, terug naar het begin.
  const [versie, setVersie] = useState(0);
  const midden: Punt = positie ?? gebied;
  const speld = positie ?? bestemming;

  const { latitudeDelta: dLat, longitudeDelta: dLon } = gebied;
  const bbox = [midden.longitude - dLon / 2, midden.latitude - dLat / 2, midden.longitude + dLon / 2, midden.latitude + dLat / 2]
    .map((n) => n.toFixed(5))
    .join(',');
  const src =
    `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik` +
    (speld ? `&marker=${speld.latitude.toFixed(5)},${speld.longitude.toFixed(5)}` : '');

  return (
    <View className={`overflow-hidden rounded-3xl ${className}`} style={{ backgroundColor: KAART_LAND }}>
      <iframe key={versie} title={plaats ? `Kaart van ${plaats}` : 'Kaart'} src={src} style={{ border: 0, width: '100%', height: '100%' }} />
      <KaartRand plaats={plaats} knopLabel={positie ? 'Naar je eigen plek' : 'Kaart terugzetten'} onKnop={() => setVersie((v) => v + 1)} />
    </View>
  );
}
