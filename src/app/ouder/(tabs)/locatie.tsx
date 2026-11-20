import React from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Kaart, VONDELPARK } from '@/components/Kaart';
import { ChildHeader } from '@/components/ouder';

/**
 * Op pad: de kaart voor een wandeling samen met het kind.
 *
 * Nog te doen: de locatie en de route (zie README, Locatie). Geef de kaart dan mee:
 *   - `positie`: waar het kind nu is, bijvoorbeeld met expo-location;
 *   - `gebied` en `plaats`: het stuk kaart rond die plek en de naam ervan;
 *   - `bestemming` en `route`: waar de wandeling heen gaat en de weg erheen.
 * De kaart "Waar wil je naartoe?" uit het ontwerp komt onder de kaart. Die krimpt dan vanzelf mee.
 */
export default function Locatie() {
  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <View className="flex-1 gap-[18px] px-6 pt-3.5 pb-5">
        <ChildHeader title="Op pad" subtitle="Samen een nieuw avontuur tegemoet" size={28} />
        <Kaart gebied={VONDELPARK} plaats="Vondelpark, Amsterdam" className="flex-1" />
      </View>
    </SafeAreaView>
  );
}
