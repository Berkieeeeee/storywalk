import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { afstandInMeters, KAART_LAND, KaartProps, KaartRand, Punt, rondom } from './KaartOnderdelen';

export { VONDELPARK } from './KaartOnderdelen';
export type { Gebied, KaartProps, Punt } from './KaartOnderdelen';

// De kaart in de browser. react-native-maps werkt daar niet; in plaats daarvan staat hier de
// ingesloten kaart van OpenStreetMap. Die kan één speld tonen, dus `positie` (of anders `bestemming`)
// wel, maar de route en de cirkel van de nauwkeurigheid niet.

/** Pas zo ver van de speld af laadt de kaart opnieuw, op de nieuwe plek. Elke keer laden knippert. */
const OPNIEUW_NA = 25;

export function Kaart({ gebied, plaats, positie, bestemming, className = '' }: KaartProps) {
  // Een nieuwe sleutel laadt de kaart opnieuw, terug naar het begin.
  const [versie, setVersie] = useState(0);
  // De positie waar de kaart nu omheen staat.
  const [getoond, setGetoond] = useState<Punt | undefined>(positie);

  const pLat = positie?.latitude;
  const pLon = positie?.longitude;
  useEffect(() => {
    if (pLat === undefined || pLon === undefined) {
      setGetoond(undefined);
      return;
    }
    const nu = { latitude: pLat, longitude: pLon };
    setGetoond((g) => (!g || afstandInMeters(g, nu) > OPNIEUW_NA ? nu : g));
  }, [pLat, pLon]);

  const stuk = getoond ? rondom(getoond) : gebied;
  const speld = getoond ?? bestemming;
  const { latitudeDelta: dLat, longitudeDelta: dLon } = stuk;
  const bbox = [stuk.longitude - dLon / 2, stuk.latitude - dLat / 2, stuk.longitude + dLon / 2, stuk.latitude + dLat / 2]
    .map((n) => n.toFixed(5))
    .join(',');
  const src =
    `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik` +
    (speld ? `&marker=${speld.latitude.toFixed(5)},${speld.longitude.toFixed(5)}` : '');

  const terug = () => {
    if (positie) setGetoond({ latitude: positie.latitude, longitude: positie.longitude });
    setVersie((v) => v + 1);
  };

  return (
    <View className={`overflow-hidden rounded-3xl ${className}`} style={{ backgroundColor: KAART_LAND }}>
      <iframe key={versie} title={plaats ? `Kaart van ${plaats}` : 'Kaart'} src={src} style={{ border: 0, width: '100%', height: '100%' }} />
      <KaartRand plaats={plaats} knopLabel={positie ? 'Naar je eigen plek' : 'Kaart terugzetten'} onKnop={terug} />
    </View>
  );
}
