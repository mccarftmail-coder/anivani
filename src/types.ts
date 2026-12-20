export type MediaType = 'anime' | 'donghua';

export type DubLanguage = 'hindi' | 'english';

export type AudioTrackOption = 'hindi' | 'english' | 'original';

export type EpisodeStage =
  | 'queued'
  | 'scripted'
  | 'lipsync_checked'
  | 'hindi_dubbed'
  | 'english_dubbed'
  | 'published';

export type SeriesStatus = 'queued' | 'in_progress' | 'completed';

export type TtsVoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type CharacterRole = 'lead' | 'supporting' | 'narrator';

export type ActiveView = 'home' | 'watch' | 'admin';

export type PublicNavSection = 'all' | 'anime' | 'donghua' | 'hindi' | 'english';

export type AdminTab = 'daily' | 'scout' | 'studio' | 'voices' | 'seo';

export interface SchedulerRunRecord {
  id: string;
  trigger: 'daily' | 'manual';
  startedAt: string;
  finishedAt: string;
  status: 'completed' | 'failed';
  discoveredCount: number;
  titles: string[];
  sources: Array<{ url: string; title?: string }>;
  error?: string;
}

export interface SchedulerState {
  enabled: boolean;
  intervalHours: number;
  mediaType: 'all' | MediaType;
  region: string;
  focusQuery: string;
  running: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  history: SchedulerRunRecord[];
  latestOpportunities: ScoutOpportunity[];
}

export interface SeriesRecord {
  id: string;
  ownerId: string;
  title: string;
  slug: string;
  mediaType: MediaType;
  originCountry: string;
  releaseYear: number;
  synopsis: string;
  posterUrl: string;
  backdropUrl?: string;
  genres: string[];
  targetLanguages: DubLanguage[];
  status: SeriesStatus;
  totalEpisodes: number;
  publishedHindiCount: number;
  publishedEnglishCount: number;
  demandNote: string;
  officialHindiStatus: string;
  officialEnglishStatus: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CharacterVoice {
  id: string;
  ownerId: string;
  seriesId: string;
  name: string;
  role: CharacterRole;
  voiceActorName: string;
  ttsVoice: TtsVoiceName;
  stylePrompt: string;
  pitchNote: string;
  hindiLocked: boolean;
  englishLocked: boolean;
  firstAppearanceEp: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface EpisodeRecord {
  id: string;
  ownerId: string;
  seriesId: string;
  number: number;
  title: string;
  durationSec: number;
  sourceLabel: string;
  sourceType: 'upload' | 'licensed' | 'script';
  stage: EpisodeStage;
  hindiProgress: number;
  englishProgress: number;
  lipSyncScore: number;
  lineCount: number;
  seoTitle: string;
  seoDescription: string;
  videoFileName?: string;
  videoUrl?: string;
  hindiVideoUrl?: string;
  englishVideoUrl?: string;
  hindiSubtitleUrl?: string;
  englishSubtitleUrl?: string;
  thumbnailUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DialogueLine {
  id: string;
  ownerId: string;
  seriesId: string;
  episodeId: string;
  characterId: string;
  characterName: string;
  orderIndex: number;
  startSec: number;
  endSec: number;
  sourceText: string;
  hindiText: string;
  englishText: string;
  directionStyle: string;
  targetSyllables: number;
  hindiSyllables: number;
  englishSyllables: number;
  hindiApproved: boolean;
  englishApproved: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ScoutOpportunity {
  id: string;
  ownerId: string;
  title: string;
  mediaType: MediaType;
  originCountry: string;
  demandRegion: string;
  searchDemandNote: string;
  officialHindiDub: boolean;
  officialEnglishDub: boolean;
  suggestedPriority: 'high' | 'medium' | 'watch';
  sourceUrl?: string;
  sourceTitle?: string;
  addedToQueue?: boolean;
  createdAt?: string;
}

export interface LipSyncAssessment {
  targetSyllables: number;
  actualSyllables: number;
  ratio: number;
  durationSec: number;
  status: 'on_target' | 'tighten' | 'expand';
  label: string;
  recommendation: string;
}

export interface SynthesizedTake {
  key: string; // `${lineId}:${language}`
  audioUrl: string;
  voice: TtsVoiceName;
  language: DubLanguage;
  generatedAt: number;
}

export interface SeoPackage {
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string[];
  ogTitle: string;
  ogDescription: string;
  episodeSummary: string;
  faqItems: Array<{ question: string; answer: string }>;
}
