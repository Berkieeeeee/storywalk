import { Pedometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { WalkingDetection, type WalkingCapabilities, type WalkingUpdate } from '@/platform/walking/WalkingDetection';

export type WalkingDetectionStatus = 'idle' | 'checking' | 'active' | 'unavailable' | 'denied' | 'error';

export function useWalkingDetection(enabled: boolean, onUpdate: (update: WalkingUpdate) => void) {
  const [status, setStatus] = useState<WalkingDetectionStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<WalkingCapabilities | null>(null);
  const callback = useRef(onUpdate);
  callback.current = onUpdate;

  useEffect(() => {
    if (!enabled) {
      setStatus('idle');
      setError(null);
      setCapabilities(null);
      return;
    }

    setStatus('checking');
    setError(null);
    if (Platform.OS === 'web' || !WalkingDetection) {
      setStatus('unavailable');
      return;
    }

    const module = WalkingDetection;
    const sessionId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let subscription: { remove: () => void } | null = null;
    let appStateSubscription: { remove: () => void } | null = null;
    let cancelled = false;
    let startRequested = false;
    let failed = false;
    let lastSteps = 0;

    const report = (update: WalkingUpdate) => {
      if (cancelled || failed) return;
      if (update.error) {
        failed = true;
        setError(update.error);
        setStatus('error');
        return;
      }
      if (
        !Number.isFinite(update.steps) ||
        update.steps < 0 ||
        !Number.isFinite(update.timestamp) ||
        !['walking', 'still', 'unknown'].includes(update.state)
      ) {
        console.error('De native stappenteller stuurde een ongeldige update.', update);
        return;
      }
      lastSteps = Math.max(lastSteps, update.steps);
      setStatus('active');
      callback.current({ ...update, steps: lastSteps });
    };

    const refresh = () => {
      void module.refreshAsync().then(report).catch((cause: unknown) => {
        if (cancelled) return;
        console.warn('De loopstatus kon na terugkeer naar de app niet worden bijgewerkt.', cause);
      });
    };

    (async () => {
      try {
        const capabilities = await module.isAvailableAsync();
        if (cancelled) return;
        setCapabilities(capabilities);
        if (!capabilities.stepCounter && !capabilities.activityRecognition) {
          setStatus('unavailable');
          return;
        }

        const permission = await Pedometer.requestPermissionsAsync();
        if (cancelled) return;
        if (!permission.granted) {
          setStatus('denied');
          return;
        }

        subscription = module.addListener('onWalkingUpdate', (update) => {
          if (update.sessionId !== sessionId) return;
          report(update);
        });
        startRequested = true;
        await module.startTracking(sessionId);
        if (cancelled) return;
        appStateSubscription = AppState.addEventListener('change', (state) => {
          if (state === 'active') refresh();
        });
        refresh();
        setStatus('active');
      } catch (cause) {
        if (cancelled) return;
        console.error('De native loopdetectie kon niet worden gestart.', cause);
        setError(cause instanceof Error ? cause.message : String(cause));
        setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
      appStateSubscription?.remove();
      if (startRequested) {
        void module.stopTracking(sessionId).catch((cause: unknown) => {
          console.error('De native loopdetectie kon niet worden gestopt.', cause);
        });
      }
    };
  }, [enabled]);

  return { status, error, capabilities };
}
