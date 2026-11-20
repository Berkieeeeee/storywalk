import React from 'react';
import { View } from 'react-native';
import { plank } from '@/theme';
import { Glyph } from './Glyph';
import { RoundButton, T } from './plank';

// Wat de kaart op de telefoon (Kaart.tsx) en in de browser (Kaart.web.tsx) gemeen hebben.

export type Punt = { latitude: number; longitude: number };

/** Een stuk kaart: het midden, en hoeveel graden breedte- en lengtegraad je ziet. */
export type Gebied = Punt & { latitudeDelta: number; longitudeDelta: number };

export type KaartProps = {
  /** Het stuk kaart dat je eerst ziet. Verandert het, dan schuift de kaart mee. */
  gebied: Gebied;
  /** Naam van de plek, in het balkje onderaan. Zonder naam geen balkje. */
  plaats?: string;
  /** Waar het kind nu is: een stip met 'Je bent hier'. De knop rechtsonder gaat hierheen. */
  positie?: Punt;
  /** Waar de wandeling heen gaat: een speld. */
  bestemming?: Punt;
  /** De wandelroute, punt voor punt. Komt er een nieuwe, dan zoomt de kaart zo dat hij er helemaal op past. */
  route?: Punt[];
  className?: string;
};

/** Waar de kaart begint zolang er nog geen eigen plek is, zoals in het ontwerp. */
export const VONDELPARK: Gebied = { latitude: 52.3584, longitude: 4.8683, latitudeDelta: 0.012, longitudeDelta: 0.012 };

/** Kleur van het land op de kaart, ook als achtergrond zolang de kaart laadt. */
export const KAART_LAND = '#EAF0DF';

/** De naam van de plek en de knop om de kaart terug te zetten, over de kaart heen. */
export function KaartRand({ plaats, knopLabel, onKnop }: { plaats?: string; knopLabel: string; onKnop: () => void }) {
  return (
    <View pointerEvents="box-none" className="absolute bottom-3.5 left-3.5 right-3.5 flex-row items-center justify-between gap-3">
      {plaats ? (
        <View className="h-[34px] flex-shrink flex-row items-center gap-2 rounded-full bg-plank-card px-3.5">
          <Glyph name="locate-fixed-16" />
          <T size={13} weight="extra" numberOfLines={1} className="flex-shrink">
            {plaats}
          </T>
        </View>
      ) : (
        <View />
      )}
      <RoundButton label={knopLabel} onPress={onKnop} size={42} bg={plank.card}>
        <Glyph name="locate-fixed-22" />
      </RoundButton>
    </View>
  );
}
