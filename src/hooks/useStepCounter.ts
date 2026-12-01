import { Pedometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { nextStepCount } from './stepPlayback';

export type StepStatus = 'idle' | 'checking' | 'waiting' | 'active' | 'unavailable' | 'denied' | 'error';

export function useStepCounter(enabled: boolean, onSteps: (delta: number) => void) {
  const [status, setStatus] = useState<StepStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [appIsActive, setAppIsActive] = useState(AppState.currentState === 'active');
  const callback = useRef(onSteps);
  callback.current = onSteps;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      setAppIsActive(nextState === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!enabled || !appIsActive) {
      setStatus('idle');
      setError(null);
      return;
    }

    setStatus('checking');
    setError(null);
    if (Platform.OS === 'web') {
      setStatus('unavailable');
      return;
    }

    let subscription: { remove: () => void } | null = null;
    let cancelled = false;
    let highestCount = 0;
    let receivedSteps = false;

    (async () => {
      try {
        const available = await Pedometer.isAvailableAsync();
        if (cancelled) return;
        if (!available) {
          setStatus('unavailable');
          return;
        }

        const permission = await Pedometer.requestPermissionsAsync();
        if (cancelled) return;
        if (!permission.granted) {
          setStatus('denied');
          return;
        }

        subscription = Pedometer.watchStepCount((result) => {
          if (cancelled) return;
          const next = nextStepCount(highestCount, result.steps);
          highestCount = next.highestCount;
          const { delta } = next;
          if (delta <= 0) return;
          receivedSteps = true;
          setStatus('active');
          callback.current(delta);
        });
        setStatus(receivedSteps ? 'active' : 'waiting');
      } catch (cause) {
        if (cancelled) return;
        console.error('De stappenteller kon niet worden gestart.', cause);
        setError(cause instanceof Error ? cause.message : String(cause));
        setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [appIsActive, enabled]);

  return { status, error };
}
