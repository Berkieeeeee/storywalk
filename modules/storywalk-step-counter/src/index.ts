import { requireOptionalNativeModule, type EventSubscription } from 'expo';

export type AndroidStepEvent = {
  sessionId: string;
  sequence: number;
  delta: number;
  error?: string;
};

type StepCounterModule = {
  addListener(eventName: 'onStepEvent', listener: (event: AndroidStepEvent) => void): EventSubscription;
  isBackgroundAvailableAsync(): Promise<boolean>;
  startTracking(sessionId: string): Promise<void>;
  stopTracking(sessionId: string): Promise<void>;
};

export const AndroidStepCounter = requireOptionalNativeModule<StepCounterModule>('StoryWalkStepCounter');
