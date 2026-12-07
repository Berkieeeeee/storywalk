export const AUDIOBOOK_COMPLETION_THRESHOLD = 0.95;

export function hasReachedAudiobookCompletionThreshold(currentSeconds: number, durationSeconds: number) {
  return (
    Number.isFinite(currentSeconds) &&
    Number.isFinite(durationSeconds) &&
    durationSeconds > 0 &&
    currentSeconds >= durationSeconds * AUDIOBOOK_COMPLETION_THRESHOLD
  );
}
