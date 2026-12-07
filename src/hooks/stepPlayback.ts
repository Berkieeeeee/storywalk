import type { WalkingState } from '../../modules/storywalk-step-counter/src';

export type WalkPlaybackPhase = 'idle' | 'waiting' | 'playing' | 'autoPaused' | 'manualPaused';

export function phaseAfterControlTap(phase: WalkPlaybackPhase) {
  return phase === 'idle' ? 'waiting' : 'idle';
}

export function phaseAfterWalkingUpdate(phase: WalkPlaybackPhase, state: WalkingState, manualPaused?: boolean) {
  if (manualPaused) return 'manualPaused' as const;
  if (manualPaused === false && phase === 'manualPaused' && state === 'still') return 'autoPaused' as const;
  if (phase === 'idle' || phase === 'manualPaused') return phase;
  if (state === 'walking' && (phase === 'waiting' || phase === 'autoPaused')) return 'playing' as const;
  if (state === 'still' && phase === 'playing') return 'autoPaused' as const;
  return phase;
}

/** Alleen in de fase 'playing' speelt het boek; elke andere fase pauzeert het. */
export function playerCommand(phase: WalkPlaybackPhase, canPlay: boolean, isPlaying: boolean) {
  const shouldPlay = phase === 'playing' && canPlay;
  if (shouldPlay && !isPlaying) return 'play' as const;
  if (!shouldPlay && isPlaying) return 'pause' as const;
  return null;
}

/** Onderscheidt een handmatige bediening op het vergrendelscherm van een commando van de app zelf. */
export function phaseAfterPlayerChange(
  phase: WalkPlaybackPhase,
  isPlaying: boolean,
  requestedPlaying: boolean,
  walkingState: WalkingState = 'unknown',
) {
  if (isPlaying === requestedPlaying) return phase;
  if (phase === 'playing' && !isPlaying) return walkingState === 'still' ? 'autoPaused' as const : 'manualPaused' as const;
  if (phase === 'manualPaused' && isPlaying) return 'playing' as const;
  return phase;
}
