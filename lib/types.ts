export type VideoStatus = 'tracking' | 'rejected' | 'alerted';
export type OwnerVote = 'like' | 'dislike' | 'made' | null;
export type ChannelStatus = 'candidate' | 'watched' | 'favorite' | 'blocked';
export type KeywordOrigin = 'seed' | 'algorithm' | 'llm';
export type IdeaStage = 'saved' | 'researching' | 'scripting' | 'published';
export type JobType = 'ingest_url' | 'run_cycle';
export type JobStatus = 'pending' | 'running' | 'done' | 'failed';
export type FeedbackAction = 'like' | 'dislike' | 'made' | 'fav_ch' | 'blk_ch';

export interface FilterCheck {
  rule: string;
  passed: boolean;
  detail?: string | null;
}

export interface ScoreDetails {
  views_per_hour?: number | null;
  views_to_subs_ratio?: number | null;
  age_hours?: number | null;
  score?: number | null;
  near_miss?: boolean | null;
  reupload_suspect?: boolean | null;
}

export interface VideoDoc {
  _id?: string;
  video_id: string;
  title: string | null;
  description: string | null;
  channel_id: string | null;
  channel_title: string | null;
  published_at: string | null;
  first_seen_at: string;
  status: VideoStatus;
  reason: string | null;
  finding_keyword: string | null;
  niche: string | null;
  source: string | null;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  made_for_kids: boolean | null;
  view_count: number | null;
  like_count: number | null;
  comment_count: number | null;
  api_stats_source?: string | null;
  api_stats_fetched_at?: string | null;
  api_stats_expires_at?: string | null;
  topic?: string | null;
  filter_checks?: FilterCheck[] | Record<string, boolean | string> | null;
  score_details?: ScoreDetails | null;
  reupload_suspect?: boolean | null;
  owner_vote?: OwnerVote;
  channel_status?: ChannelStatus | null;
  channel_subscriber_count?: number | null;
  channel_handle?: string | null;
  channel_created_at?: string | null;
}

export interface ChannelDoc {
  _id?: string;
  channel_id: string;
  title: string | null;
  handle: string | null;
  niche: string | null;
  status: ChannelStatus;
  subscriber_count: number | null;
  video_count: number | null;
  recent_median_views: number | null;
  useful_video_count: number | null;
  channel_created_at: string | null;
  api_stats_fetched_at?: string | null;
  api_stats_expires_at?: string | null;
}

export interface KeywordDoc {
  _id?: string;
  niche: string;
  term: string;
  origin: KeywordOrigin;
  wins: number;
  losses: number;
  hop: number;
  active: boolean;
  paused_at: string | null;
}

export interface QuotaLedgerDoc {
  _id?: string;
  provider: 'youtube_search' | 'youtube_batch_stats' | 'youtube_other' | 'monid' | string;
  window: 'day' | 'hour' | string;
  window_start: string;
  used: number;
  limit: number;
}

export interface ConfigChangelogDoc {
  _id?: string;
  key: string;
  old_value: unknown;
  new_value: unknown;
  changed_by: 'owner' | 'algorithm' | 'ai' | 'threshold_calibration' | string;
  reason: string | null;
  niche: string | null;
  version: number;
  changed_at: string;
  proposal_status?: 'pending' | 'approved' | 'rejected' | 'rolled_back' | null;
  rolled_back_at?: string | null;
}

export interface NicheThresholds {
  min_views: number;
  min_views_per_hour: number;
  max_age_hours: number;
  min_views_to_subs_ratio: number;
  min_duration_seconds: number;
  max_duration_seconds: number;
}

export interface NicheDoc {
  _id?: string;
  key: string;
  name: string;
  sentence: string;
  language: string;
  format: string;
  seed_keywords: string[];
  templates: string[];
  blocklist_terms: string[];
  discovery: Record<string, unknown>;
  filters: Partial<NicheThresholds> & Record<string, unknown>;
  exploration_share: number;
  timezone: string;
  provider_order: string[];
  updated_at: string;
}

export interface IdeaDoc {
  _id?: string;
  video_id?: string | null;
  link: string;
  title_snapshot: string | null;
  stage: IdeaStage;
  hook: string;
  angle: string;
  notes: string;
  fact_check_sources: string[];
  owner_video_url: string;
  created_at: string;
  updated_at: string;
}

export interface JobDoc {
  _id?: string;
  type: JobType;
  payload: Record<string, unknown>;
  status: JobStatus;
  result?: unknown;
  error?: string | null;
  created_at: string;
  finished_at?: string | null;
}

export interface RunLogDoc {
  _id?: string;
  mode: string;
  niche: string | null;
  started_at: string;
  finished_at: string | null;
  status: 'ok' | 'error';
  summary?: Record<string, unknown> | null;
  error?: string | null;
}

export interface TopicGroup {
  topic: string;
  niche: string | null;
  video_count: number;
  channel_count: number;
  rising: boolean;
  avg_views_per_hour: number | null;
  max_views_per_hour: number | null;
  videos: VideoDoc[];
}

export interface SettingsDoc {
  _id?: string;
  key: 'owner_settings';
  ai_features: {
    topic_extraction: boolean;
    niche_matching: boolean;
    threshold_proposals: boolean;
    keyword_expansion: boolean;
  };
  auto_apply_thresholds: boolean;
  alert_rules: {
    instant_min_views_per_hour: number;
    instant_min_ratio: number;
    digest_min_views_per_hour: number;
    include_favorite_channels_in_instant: boolean;
  };
  digest_time_wib: string;
  timezone: string;
  provider_order: string[];
  updated_at: string;
}
