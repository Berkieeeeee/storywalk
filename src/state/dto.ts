/** Database/API DTOs. Timestamp fields use ISO-8601 strings across SQLite, Postgres and JSON. */
export type ParentDTO = {
  id: string;
  name: string;
  created_at: string;
};

export type ChildDTO = {
  id: string;
  parent_id: string;
  name: string;
  total_steps: number;
  created_at: string;
  avatar: string | null;
  daily_goal: number;
  balance_tasks: boolean;
  fast_tasks: boolean;
  active_audiobook_id: string | null;
};

export type AudiobookDTO = {
  id: string;
  title: string;
  description: string | null;
  cover_image_path: string | null;
  duration_seconds: number;
  file_size_bytes: number;
  created_at: string;
};

export type AudiobookProgressDTO = {
  child_id: string;
  audiobook_id: string;
  progress_seconds: number;
  completed: boolean;
  last_listened_at: string | null;
  updated_at: string;
  saved_steps: number;
  sticker_earned_at: string | null;
};

export type ChildDailyStepsDTO = {
  child_id: string;
  date: string;
  step_count: number;
};

export type ChildDailyListeningDTO = {
  child_id: string;
  date: string;
  seconds: number;
};

export type ChildAudiobookUnlockDTO = {
  child_id: string;
  audiobook_id: string;
  seen_at: string;
};

export type ChildAudiobookGoalDTO = {
  id: string;
  child_id: string;
  audiobook_id: string;
  target_total_steps: number;
  status: 'active' | 'achieved' | 'cancelled';
  created_at: string;
  achieved_at: string | null;
};

export type RewardDTO = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  reward_type: 'character' | 'cosmetic' | 'sticker';
  model_asset_key: string | null;
  sticker_asset_key: string | null;
  created_at: string;
};

export type ChildRewardDTO = {
  child_id: string;
  reward_id: string;
  unlocked_at: string;
};

export type DownloadedAudiobookDTO = {
  audiobook_id: string;
  parent_id: string;
  local_file_path: string;
  downloaded_at: string;
  download_status: 'downloading' | 'completed' | 'failed';
};

/** Account profile, settings, and per-child audiobook completion sent through the authenticated sync endpoint. */
export type AppStateDTO = {
  parentName: string | null;
  children: Array<{
    id: string;
    name: string;
    avatar: string;
    settings: {
      dailyGoal: number;
      balanceTasks: boolean;
      fastTasks: boolean;
    };
    /** UUID van het actieve audioboek; '' als er geen is (de backend weigert null). */
    activeStoryId: string;
    /** Additive totals may be returned by the API, but are never sent in account snapshots. */
    totalSteps?: number;
    days?: Record<string, number>;
    listened?: Record<string, number>;
    progress?: Record<string, { chapter: number; bank: number; done: boolean }>;
    stickers?: string[];
  }>;
};

export type AdditiveEventDTO = {
  eventId: string;
  childId: string;
  date: string;
  delta: number;
  metric: 'steps' | 'listeningSeconds';
};

export type SyncRequestDTO =
  | { action: 'ping' }
  | { action: 'load' }
  | { action: 'delete-account' }
  | { action: 'sync-playback'; childIds: string[]; positions: PlaybackPositionDTO[] }
  | { action: 'sync-additive-events'; events: AdditiveEventDTO[] }
  | { action: 'sync'; base: AppStateDTO; state: AppStateDTO };

export type PlaybackPositionDTO = {
  childId: string;
  audiobookId: string;
  positionSeconds: number;
  updatedAt: string;
};

export type SyncResponseDTO = {
  online: true;
  state?: AppStateDTO;
  positions?: PlaybackPositionDTO[];
  acceptedEventIds?: string[];
};

export type AudiobookCatalogDTO = {
  id: string;
  title: string;
  description: string | null;
  coverImagePath: string | null;
  durationSeconds: number;
  fileSizeBytes: number;
  localOnly?: boolean;
  localAudioUri?: string;
  localCoverUri?: string;
};

export type AudiobookMediaUrlDTO = {
  url: string;
  expiresAt: string;
};
