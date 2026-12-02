export const STEPS_TO_START = 3;
export const STEP_IDLE_TIMEOUT_MS = 2_000;

/** De iPhone meldt stappen in groepjes om de paar seconden, dus daar wacht de app vanaf het begin langer. */
export const IOS_STEP_IDLE_TIMEOUT_MS = 5_000;

/** Langer wacht de app nooit, anders speelt het boek te lang door als het kind echt stilstaat. */
export const MAX_STEP_IDLE_TIMEOUT_MS = 10_000;

const REMEMBERED_STEP_GAPS = 4;

/**
 * Hoe lang het boek doorspeelt zonder nieuwe stappen. Telefoons melden stappen niet per stap maar in
 * groepjes: de ene om de seconde, de andere om de paar seconden. Daarom wacht de app minstens twee keer
 * zo lang als het grootste gat tussen de laatste meldingen, anders pauzeert het boek tussen twee
 * meldingen door terwijl het kind gewoon loopt.
 */
export function stepIdleTimeoutMs(platform: string, recentGaps: readonly number[] = []) {
  const floor = platform === 'ios' ? IOS_STEP_IDLE_TIMEOUT_MS : STEP_IDLE_TIMEOUT_MS;
  const longestGap = recentGaps.length > 0 ? Math.max(...recentGaps) : 0;
  return Math.min(MAX_STEP_IDLE_TIMEOUT_MS, Math.max(floor, longestGap * 2));
}

/** Onthoudt de laatste gaten tussen stapmeldingen. Een langere stilte telt niet mee: dan stond het kind echt stil. */
export function rememberStepGap(recentGaps: readonly number[], gapMs: number) {
  if (!Number.isFinite(gapMs) || gapMs <= 0 || gapMs > MAX_STEP_IDLE_TIMEOUT_MS) return [...recentGaps];
  return [...recentGaps, gapMs].slice(-REMEMBERED_STEP_GAPS);
}

export type WalkPlaybackPhase = 'idle' | 'waiting' | 'playing' | 'autoPaused' | 'manualPaused';

export function nextStepCount(highestCount: number, reportedCount: number) {
  if (!Number.isFinite(reportedCount) || reportedCount <= highestCount) {
    return { highestCount, delta: 0 };
  }
  return { highestCount: reportedCount, delta: reportedCount - highestCount };
}

export function isNewStepEvent(previousSequence: number, sequence: number) {
  return Number.isInteger(sequence) && sequence > previousSequence;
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

/** Zo veel schommelt de versnelling van de telefoon minstens als een kind loopt (in g). Stilstaan geeft hooguit een paar honderdsten. */
export const MOVEMENT_THRESHOLD_G = 0.06;

/** Zo lang na de laatste loopbeweging telt het kind nog als lopend. */
export const MOVEMENT_GRACE_MS = 2_000;

/** Langer speelt het boek nooit door op alleen beweging, zonder één stap. Dan schudt de telefoon, maar loopt het kind niet. */
export const MAX_PLAY_WITHOUT_STEPS_MS = 30_000;

/** Hoe snel het filter meegaat met nieuwe metingen. Bij 10 metingen per seconde volgt het zo ongeveer de laatste halve seconde. */
const MOVEMENT_SMOOTHING = 0.15;

export type MovementFilter = { mean: number; variance: number } | null;

/**
 * Bepaalt uit een meting van de versnellingsmeter of de telefoon beweegt zoals bij lopen. Het kijkt naar
 * hoe sterk de totale versnelling schommelt: die blijft hetzelfde als je de telefoon alleen draait, maar
 * gaat bij elke stap op en neer.
 */
export function nextMovement(filter: MovementFilter, x: number, y: number, z: number) {
  const magnitude = Math.sqrt(x * x + y * y + z * z);
  if (!Number.isFinite(magnitude)) return { filter, moving: false };
  if (!filter) return { filter: { mean: magnitude, variance: 0 }, moving: false };
  const mean = filter.mean + MOVEMENT_SMOOTHING * (magnitude - filter.mean);
  const variance = filter.variance + MOVEMENT_SMOOTHING * ((magnitude - mean) ** 2 - filter.variance);
  return { filter: { mean, variance }, moving: Math.sqrt(variance) >= MOVEMENT_THRESHOLD_G };
}

/**
 * Of het boek nu automatisch moet pauzeren: er kwamen al even geen stappen binnen, en de telefoon bewoog
 * ook niet meer zoals bij lopen. De iPhone meldt stappen soms pas na tien seconden of meer; zolang de
 * telefoon dan nog beweegt, loopt het kind gewoon door.
 */
export function shouldAutoPause(
  phase: WalkPlaybackPhase,
  lastStepAt: number | null,
  now: number,
  timeoutMs = STEP_IDLE_TIMEOUT_MS,
  lastMovementAt: number | null = null,
) {
  if (phase !== 'playing' || lastStepAt === null || now - lastStepAt < timeoutMs) return false;
  if (now - lastStepAt >= MAX_PLAY_WITHOUT_STEPS_MS) return true;
  return lastMovementAt === null || now - lastMovementAt >= MOVEMENT_GRACE_MS;
}

/** Wat de speler nu moet doen: alleen in de fase 'playing' speelt het boek, in elke andere fase pauzeert het. */
export function playerCommand(phase: WalkPlaybackPhase, canPlay: boolean, isPlaying: boolean) {
  const shouldPlay = phase === 'playing' && canPlay;
  if (shouldPlay && !isPlaying) return 'play' as const;
  if (!shouldPlay && isPlaying) return 'pause' as const;
  return null;
}

/**
 * De speler begon of stopte. Kwam dat niet door de app zelf, dan tikte iemand op het vergrendelscherm
 * of de koptelefoon. Wat de app zelf vroeg telt niet: anders wordt een eigen pauze, die pas binnenkomt
 * als het kind alweer loopt, gezien als een tik op pauze.
 */
export function phaseAfterPlayerChange(phase: WalkPlaybackPhase, isPlaying: boolean, requestedPlaying: boolean) {
  if (isPlaying === requestedPlaying) return phase;
  if (phase === 'playing' && !isPlaying) return 'manualPaused' as const;
  if ((phase === 'manualPaused' || phase === 'autoPaused') && isPlaying) return 'playing' as const;
  return phase;
}
