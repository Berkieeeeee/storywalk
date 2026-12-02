import { Pedometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { AndroidStepCounter } from '../../modules/storywalk-step-counter/src';
import { isNewStepEvent, nextStepCount } from './stepPlayback';

export type StepStatus = 'idle' | 'checking' | 'waiting' | 'active' | 'unavailable' | 'denied' | 'error';

/**
 * Telt stappen zolang `enabled` aan staat, ook met het scherm uit.
 *
 * - Android: via de eigen stappendienst in modules/storywalk-step-counter. Zit die niet in de build
 *   (een oude build), dan telt expo-sensors, maar alleen met het scherm aan.
 * - iPhone: expo-sensors stopt met tellen zodra de app op de achtergrond staat. Dan vraagt deze hook
 *   elke seconde zelf het aantal stappen op.
 */
export function useStepCounter(enabled: boolean, onSteps: (delta: number) => void) {
  const [status, setStatus] = useState<StepStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const callback = useRef(onSteps);
  callback.current = onSteps;

  useEffect(() => {
    if (!enabled) {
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

    let nativeCounter: typeof AndroidStepCounter = null;
    const sessionId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let subscription: { remove: () => void } | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let appStateSubscription: { remove: () => void } | null = null;
    let restartTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    let failed = false;
    let startRequested = false;
    let receivedSteps = false;
    let highestCount = 0;

    const report = (delta: number) => {
      if (cancelled || failed || !Number.isFinite(delta) || delta <= 0) return;
      receivedSteps = true;
      setStatus('active');
      callback.current(delta);
    };
    const reportCount = (steps: number) => {
      const next = nextStepCount(highestCount, steps);
      highestCount = next.highestCount;
      report(next.delta);
    };
    const stopNative = () => {
      if (!nativeCounter || !startRequested) return;
      startRequested = false;
      void nativeCounter.stopTracking(sessionId).catch((cause: unknown) => {
        console.error('De Android-stappenteller kon niet worden gestopt.', cause);
      });
    };

    (async () => {
      try {
        // Een oudere build heeft een stappendienst die alleen een sensor accepteert die de telefoon zelf wekt.
        // Heeft de telefoon die niet, dan telt expo-sensors: dan wel met het scherm aan, maar niet met het scherm uit.
        if (Platform.OS === 'android' && AndroidStepCounter && (await AndroidStepCounter.isBackgroundAvailableAsync().catch(() => false))) {
          nativeCounter = AndroidStepCounter;
        }
        if (cancelled) return;
        const available = nativeCounter !== null || (await Pedometer.isAvailableAsync());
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

        if (nativeCounter) {
          const counter = nativeCounter;
          let highestSequence = 0;
          subscription = counter.addListener('onStepEvent', (event) => {
            if (cancelled || event.sessionId !== sessionId) return;
            if (event.error) {
              failed = true;
              setError(event.error);
              setStatus('error');
              stopNative();
              return;
            }
            if (!isNewStepEvent(highestSequence, event.sequence)) return;
            highestSequence = event.sequence;
            report(event.delta);
          });
          startRequested = true;
          await counter.startTracking(sessionId);
        } else {
          // Het live abonnement en het opvragen hieronder tellen allebei vanaf `since`, zodat hun aantallen
          // op elkaar aansluiten.
          let since = new Date();
          const watch = () => {
            subscription?.remove();
            since = new Date();
            highestCount = 0;
            subscription = Pedometer.watchStepCount((result) => reportCount(result.steps));
          };
          watch();
          if (Platform.OS === 'ios') {
            // expo-sensors stopt de live stappen zodra de app naar de achtergrond gaat. Dan komen de stappen
            // alleen nog via het opvragen, en die gegevens lopen achter: het boek pauzeert steeds. Een nieuw
            // abonnement zet de live stappen weer aan, ook op de achtergrond (het geluid houdt de app wakker).
            // Eerst even wachten, zodat expo-sensors al gestopt is en het nieuwe abonnement niet meteen stopt.
            appStateSubscription = AppState.addEventListener('change', (state) => {
              if (restartTimer) clearTimeout(restartTimer);
              restartTimer = null;
              if (state !== 'background') return;
              restartTimer = setTimeout(() => {
                if (!cancelled && AppState.currentState === 'background') watch();
              }, 1000);
            });
            // Reserve, voor als de live stappen op de achtergrond toch niet komen.
            let busy = false;
            poll = setInterval(() => {
              if (busy || AppState.currentState === 'active') return;
              busy = true;
              const from = since;
              Pedometer.getStepCountAsync(from, new Date())
                .then((result) => {
                  if (from === since) reportCount(result.steps);
                })
                .catch((cause: unknown) => console.warn('Stappen ophalen met het scherm uit mislukt.', cause))
                .finally(() => {
                  busy = false;
                });
            }, 1000);
          }
        }
        if (!cancelled && !failed) setStatus(receivedSteps ? 'active' : 'waiting');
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
      appStateSubscription?.remove();
      if (poll) clearInterval(poll);
      if (restartTimer) clearTimeout(restartTimer);
      stopNative();
    };
  }, [enabled]);

  return { status, error };
}
