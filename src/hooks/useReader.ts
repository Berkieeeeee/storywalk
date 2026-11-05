import * as Speech from 'expo-speech';
import { useCallback, useEffect, useState } from 'react';

/** Leest tekst voor in het Nederlands met de voorleesstem van het toestel. */
export function useReader() {
  const [speaking, setSpeaking] = useState(false);

  const read = useCallback((text: string, onDone?: () => void) => {
    Speech.stop();
    setSpeaking(true);
    Speech.speak(text, {
      language: 'nl-NL',
      rate: 0.9,
      onDone: () => {
        setSpeaking(false);
        onDone?.();
      },
      onStopped: () => setSpeaking(false),
      onError: () => {
        setSpeaking(false);
        onDone?.();
      },
    });
  }, []);

  const stop = useCallback(() => {
    Speech.stop();
    setSpeaking(false);
  }, []);

  useEffect(() => () => {
    Speech.stop();
  }, []);

  return { read, stop, speaking };
}
