import { Pedometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { AndroidStepCounter } from '../../modules/storywalk-step-counter/src';
import { isCurrentStepSession, isNewStepEvent, nextStepCount } from './stepPlayback';

export type StepStatus = 'idle' | 'checking' | 'waiting' | 'active' | 'unavailable' | 'denied' | 'error';

export function useStepCounter(enabled: boolean, onSteps: (delta: number) => void, sessionId: string | null) {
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

  const shouldRun = enabled && (Platform.OS === 'android' || appIsActive);
  const trackingSessionId = Platform.OS === 'android' ? sessionId : null;

  useEffect(() => {
    if (!shouldRun || (Platform.OS === 'android' && !trackingSessionId)) {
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
    let failed = false;
    let startRequested = false;
    let highestCount = 0;
    let receivedSteps = false;

    (async () => {
      try {
        if (Platform.OS === 'android') {
          const nativeCounter = AndroidStepCounter;
          if (!nativeCounter) {
            throw new Error('De Android-achtergrondstappenteller ontbreekt in deze build.');
          }
          if (!trackingSessionId) return;

          const availableForBackground = await nativeCounter.isBackgroundAvailableAsync();
          if (cancelled) return;
          if (!availableForBackground) {
            const availableInForeground = await Pedometer.isAvailableAsync();
            if (cancelled) return;
            if (!availableInForeground) {
              setStatus('unavailable');
              return;
            }
          }

          const permission = await Pedometer.requestPermissionsAsync();
          if (cancelled) return;
          if (!permission.granted) {
            setStatus('denied');
            return;
          }

          let highestSequence = 0;
          subscription = nativeCounter.addListener('onStepEvent', (event) => {
            if (cancelled || !isCurrentStepSession(trackingSessionId, event.sessionId)) return;
            if (event.error) {
              failed = true;
              setError(event.error);
              setStatus('error');
              void nativeCounter.stopTracking(trackingSessionId).catch((cause: unknown) => {
                console.error('De Android-stappenteller kon niet worden gestopt na een fout.', cause);
              });
              return;
            }
            if (!isNewStepEvent(highestSequence, event.sequence)) return;
            highestSequence = event.sequence;
            if (!Number.isFinite(event.delta) || event.delta <= 0) return;
            receivedSteps = true;
            setStatus('active');
            callback.current(event.delta);
          });

          startRequested = true;
          await nativeCounter.startTracking(trackingSessionId);
          if (cancelled || failed) {
            await nativeCounter.stopTracking(trackingSessionId);
            return;
          }
          setStatus(receivedSteps ? 'active' : 'waiting');
          return;
        }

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
      if (Platform.OS === 'android' && startRequested && trackingSessionId && AndroidStepCounter) {
        void AndroidStepCounter.stopTracking(trackingSessionId).catch((cause: unknown) => {
          console.error('De Android-stappenteller kon niet worden gestopt.', cause);
        });
      }
    };
  }, [shouldRun, trackingSessionId]);

  return { status, error };
}
