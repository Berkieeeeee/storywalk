export const STEPS_TO_START = 3;
export const STEP_IDLE_TIMEOUT_MS = 2_000;

export type WalkPlaybackPhase = 'idle' | 'waiting' | 'playing' | 'autoPaused' | 'manualPaused';

export function nextStepCount(highestCount: number, reportedCount: number) {
  if (!Number.isFinite(reportedCount) || reportedCount <= highestCount) {
    return { highestCount, delta: 0 };
  }
  return { highestCount: reportedCount, delta: reportedCount - highestCount };
}

export function phaseAfterControlTap(phase: WalkPlaybackPhase) {
  return phase === 'idle' ? 'waiting' : 'idle';
}

export function phaseAfterSteps(phase: WalkPlaybackPhase, pendingSteps: number, delta: number) {
  if (phase === 'waiting' && delta > 0) {
    const total = pendingSteps + delta;
    return { phase: total >= STEPS_TO_START ? 'playing' as const : 'waiting' as const, pendingSteps: total };
  }
  if (phase === 'autoPaused' && delta > 0) return { phase: 'playing' as const, pendingSteps };
  return { phase, pendingSteps };
}

export function shouldAutoPause(phase: WalkPlaybackPhase, lastStepAt: number | null, now: number) {
  return phase === 'playing' && lastStepAt !== null && now - lastStepAt >= STEP_IDLE_TIMEOUT_MS;
}
