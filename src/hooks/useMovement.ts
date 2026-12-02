import { Accelerometer } from 'expo-sensors';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { type MovementFilter, nextMovement } from './stepPlayback';

/** Tien metingen per seconde: genoeg om stappen (twee per seconde) te zien. */
const SAMPLE_INTERVAL_MS = 100;

/**
 * Roept `onMoving` aan zolang de telefoon beweegt zoals bij lopen. Alleen op de iPhone.
 *
 * De stappenteller van de iPhone meldt stappen in groepjes, soms pas na tien seconden of meer. Dan pauzeert
 * het boek terwijl het kind gewoon loopt. De versnellingsmeter meldt elke beweging meteen, ook met het
 * scherm uit, dus daarmee ziet de app dat het kind nog loopt. Op Android meldt de stappendienst de stappen
 * zelf snel genoeg, en stopt expo-sensors de versnellingsmeter met het scherm uit.
 */
export function useMovement(enabled: boolean, onMoving: () => void) {
  const callback = useRef(onMoving);
  callback.current = onMoving;

  useEffect(() => {
    if (!enabled || Platform.OS !== 'ios') return;
    let cancelled = false;
    let subscription: { remove: () => void } | null = null;
    let filter: MovementFilter = null;

    Accelerometer.isAvailableAsync()
      .then((available) => {
        if (cancelled || !available) return;
        Accelerometer.setUpdateInterval(SAMPLE_INTERVAL_MS);
        subscription = Accelerometer.addListener(({ x, y, z }) => {
          const next = nextMovement(filter, x, y, z);
          filter = next.filter;
          if (next.moving) callback.current();
        });
      })
      .catch((cause: unknown) => console.warn('De bewegingssensor kon niet worden gestart.', cause));

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [enabled]);
}
