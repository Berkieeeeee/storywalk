import { Pedometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

export type StepStatus = 'checking' | 'active' | 'unavailable' | 'denied';

/**
 * Telt stapjes zolang `enabled` waar is en geeft telkens het aantal nieuwe stapjes door.
 * Let op: de stappenteller werkt alleen terwijl de app open is (niet op de achtergrond),
 * en op Android niet in Expo Go: gebruik daar een development build.
 */
export function useStepCounter(enabled: boolean, onSteps: (delta: number) => void) {
  const [status, setStatus] = useState<StepStatus>('checking');
  const cb = useRef(onSteps);
  cb.current = onSteps;

  useEffect(() => {
    if (!enabled) return;
    if (Platform.OS === 'web') {
      setStatus('unavailable');
      return;
    }
    let sub: { remove: () => void } | null = null;
    let cancelled = false;
    let last = 0;

    (async () => {
      const available = await Pedometer.isAvailableAsync().catch(() => false);
      if (!available) {
        if (!cancelled) setStatus('unavailable');
        return;
      }
      const perm = await Pedometer.requestPermissionsAsync().catch(() => null);
      if (!perm?.granted) {
        if (!cancelled) setStatus('denied');
        return;
      }
      if (cancelled) return;
      setStatus('active');
      sub = Pedometer.watchStepCount((result) => {
        const delta = result.steps - last;
        last = result.steps;
        if (delta > 0) cb.current(delta);
      });
    })();

    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [enabled]);

  return status;
}
