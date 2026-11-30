import { Pedometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

export type StepStatus = 'checking' | 'active' | 'unavailable' | 'denied';

export function useStepCounter(enabled: boolean, onSteps: (delta: number) => void) {
  const [status, setStatus] = useState<StepStatus>('checking');
  const callback = useRef(onSteps);
  callback.current = onSteps;

  useEffect(() => {
    if (!enabled) return;
    if (Platform.OS === 'web') {
      setStatus('unavailable');
      return;
    }

    let subscription: { remove: () => void } | null = null;
    let cancelled = false;
    let last = 0;

    (async () => {
      const available = await Pedometer.isAvailableAsync().catch(() => false);
      if (!available) {
        if (!cancelled) setStatus('unavailable');
        return;
      }
      const permission = await Pedometer.requestPermissionsAsync().catch(() => null);
      if (!permission?.granted) {
        if (!cancelled) setStatus('denied');
        return;
      }
      if (cancelled) return;
      setStatus('active');
      subscription = Pedometer.watchStepCount((result) => {
        const delta = result.steps - last;
        last = result.steps;
        if (delta > 0) callback.current(delta);
      });
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [enabled]);

  return status;
}
