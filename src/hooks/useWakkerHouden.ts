import { useAudioPlayer } from 'expo-audio';
import { useEffect } from 'react';
import { Platform } from 'react-native';

const STILTE = require('../../assets/audio/stilte.wav');

/**
 * Houdt de app op de iPhone wakker met het scherm uit, door stilte af te spelen.
 *
 * iOS legt een app een paar seconden nadat het geluid stopt helemaal stil. Dan komen er geen stappen
 * meer binnen en kan het luisterboek niet vanzelf verder als het kind weer loopt. Deze hook speelt
 * stilte zolang de app op stappen wacht, zodat hij wakker blijft.
 *
 * Let op: Apple kan een app afkeuren die stilte afspeelt om wakker te blijven (App Store-richtlijn 2.5.4).
 * Leg bij de review uit dat het bij de luisterloop hoort. Op Android houdt de stappendienst de app wakker.
 */
export function useWakkerHouden(actief: boolean) {
  // keepAudioSessionActive: anders zet expo-audio het geluid van de app uit als de stilte stopt en het boek
  // nog niet speelt. Met het scherm uit mag de app het daarna niet meer aanzetten, en dan blijft het boek stil.
  const speler = useAudioPlayer(Platform.OS === 'ios' ? STILTE : null, { keepAudioSessionActive: true });

  useEffect(() => {
    if (Platform.OS !== 'ios' || !actief) return;
    speler.loop = true;
    speler.play();
    return () => speler.pause();
  }, [actief, speler]);
}
