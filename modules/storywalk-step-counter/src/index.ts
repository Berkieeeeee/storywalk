import { requireOptionalNativeModule, type EventSubscription } from 'expo';

export type WalkingState = 'walking' | 'still' | 'unknown';

export type WalkingUpdate = {
  state: WalkingState;
  steps: number;
  timestamp: number;
  sessionId?: string;
  manualPaused?: boolean;
  error?: string;
};

export type WalkingCapabilities = {
  stepCounter: boolean;
  activityRecognition: boolean;
};

type WalkingDetectionModule = {
  addListener(eventName: 'onWalkingUpdate', listener: (update: WalkingUpdate) => void): EventSubscription;
  isAvailableAsync(): Promise<WalkingCapabilities>;
  startTracking(sessionId: string): Promise<void>;
  stopTracking(sessionId: string): Promise<void>;
  getCurrentState(): Promise<WalkingState>;
  getCurrentSteps(): Promise<number>;
  refreshAsync(): Promise<WalkingUpdate>;
  setManualPaused(paused: boolean): Promise<void>;
  setAudioControlsActive(active: boolean): Promise<void>;
};

export const WalkingDetection = requireOptionalNativeModule<WalkingDetectionModule>('StoryWalkWalkingDetection');
