export const STEPS_TO_START = 3;
export const STEP_IDLE_TIMEOUT_MS = 2_000;

export type WalkPlaybackPhase = 'idle' | 'waiting' | 'playing' | 'autoPaused' | 'manualPaused';

export function nextStepCount(highestCount: number, reportedCount: number) {
  if (!Number.isFinite(reportedCount) || reportedCount <= highestCount) {
    return { highestCount, delta: 0 };
  }
  return { highestCount: reportedCount, delta: reportedCount - highestCount };
}

export function nextRawStepCount(previousCount: number | null, reportedCount: number) {
  if (!Number.isFinite(reportedCount) || reportedCount < 0) {
    return { lastCount: previousCount, delta: 0 };
  }
  if (previousCount === null || reportedCount < previousCount) {
    return { lastCount: reportedCount, delta: 0 };
  }
  return { lastCount: reportedCount, delta: reportedCount - previousCount };
}

export function isCurrentStepSession(activeSessionId: string | null, eventSessionId: string) {
  return activeSessionId !== null && activeSessionId === eventSessionId;
}

export function isNewStepEvent(previousSequence: number, sequence: number) {
  return Number.isInteger(sequence) && sequence > previousSequence;
}

export function shouldEndLoopOnAppState(platform: string, appState: string) {
  return platform !== 'android' && appState !== 'active';
}

export function phaseAfterControlTap(phase: WalkPlaybackPhase) {
  if (phase === 'idle') return 'waiting';
  if (phase === 'playing') return 'manualPaused';
  if (phase === 'manualPaused') return 'playing';
  return 'idle';
}

export function phaseAfterSteps(phase: WalkPlaybackPhase, pendingSteps: number, delta: number) {
  if (phase === 'waiting' && delta > 0) {
    const total = pendingSteps + delta;
    return { phase: total >= STEPS_TO_START ? 'playing' as const : 'waiting' as const, pendingSteps: total };
  }
  if (phase === 'autoPaused' && delta > 0) return { phase: 'playing' as const, pendingSteps };
  if (phase === 'manualPaused') return { phase, pendingSteps };
  return { phase, pendingSteps };
}

export function shouldAutoPause(phase: WalkPlaybackPhase, lastStepAt: number | null, now: number) {
  return phase === 'playing' && lastStepAt !== null && now - lastStepAt >= STEP_IDLE_TIMEOUT_MS;
}
