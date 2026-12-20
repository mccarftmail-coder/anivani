import type {
  CharacterVoice,
  DialogueLine,
  DubLanguage,
  EpisodeRecord,
  EpisodeStage,
  LipSyncAssessment,
  SeriesRecord,
  TtsVoiceName,
} from '../types';

export const STAGE_ORDER: EpisodeStage[] = [
  'queued',
  'scripted',
  'lipsync_checked',
  'hindi_dubbed',
  'english_dubbed',
  'published',
];

export const STAGE_LABELS: Record<EpisodeStage, string> = {
  queued: 'Queued',
  scripted: 'Scripted',
  lipsync_checked: 'Lip-Sync Checked',
  hindi_dubbed: 'Hindi Dubbed',
  english_dubbed: 'English Dubbed',
  published: 'Published',
};

export function createSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
}

/**
 * Counts approximate spoken syllables for English (vowel groups)
 * and Hindi Devanagari (akshara/matra-aware base syllable units).
 */
export function estimateSyllables(text: string, language: DubLanguage): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;

  if (language === 'hindi') {
    // Match Devanagari consonants/independent vowels, subtracting virama-joined halant clusters
    const devanagariMatches = cleaned.match(/[\u0904-\u0939\u0958-\u0961]/g);
    if (devanagariMatches && devanagariMatches.length > 0) {
      const halants = (cleaned.match(/\u094D/g) || []).length;
      const baseUnits = Math.max(1, devanagariMatches.length - halants);
      // Include Latin words embedded in Hinglish if present
      const latinTokens = cleaned
        .replace(/[\u0900-\u097F]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const latinCount = latinTokens.reduce((sum, w) => sum + countEnglishWordSyllables(w), 0);
      return baseUnits + latinCount;
    }
    // Fallback for romanized Hinglish
    return cleaned
      .split(/\s+/)
      .filter(Boolean)
      .reduce((sum, word) => sum + countEnglishWordSyllables(word), 0);
  }

  return cleaned
    .split(/\s+/)
    .filter(Boolean)
    .reduce((sum, word) => sum + countEnglishWordSyllables(word), 0);
}

function countEnglishWordSyllables(rawWord: string): number {
  const word = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!word) return 0;
  if (word.length <= 3) return 1;
  const trimmed = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function truncateAtWord(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced).replace(/[\s–—,-]+$/, '');
}

/**
 * Computes lip-sync timing fit comparing adapted syllables against a target duration window.
 * Hindi Devanagari aksharas average ~6.2 units/sec versus ~4.1 English syllables/sec.
 */
export function assessLipSyncFit(
  startSec: number,
  endSec: number,
  text: string,
  language: DubLanguage,
  explicitTarget?: number
): LipSyncAssessment {
  const durationSec = Math.max(0.5, Number((endSec - startSec).toFixed(2)));
  const hasDevanagari = language === 'hindi' && /[\u0900-\u097F]/.test(text);
  const baseTarget =
    explicitTarget && explicitTarget > 0
      ? Math.round(explicitTarget)
      : Math.max(2, Math.round(durationSec * 4.1));
  const targetSyllables = hasDevanagari
    ? Math.max(3, Math.round(baseTarget * 1.6))
    : baseTarget;
  const actualSyllables = estimateSyllables(text, language);
  const ratio = targetSyllables > 0 ? Number((actualSyllables / targetSyllables).toFixed(2)) : 1;

  if (actualSyllables === 0) {
    return {
      targetSyllables,
      actualSyllables: 0,
      ratio: 0,
      durationSec,
      status: 'expand',
      label: 'Empty',
      recommendation: 'Add dialogue or run the Script Adapter.',
    };
  }

  if (ratio > 1.15) {
    const excess = actualSyllables - Math.round(targetSyllables * 1.15);
    return {
      targetSyllables,
      actualSyllables,
      ratio,
      durationSec,
      status: 'tighten',
      label: 'Tighten',
      recommendation: `Trim about ${Math.max(1, excess)} syllable${excess === 1 ? '' : 's'} to avoid rushed lip flaps.`,
    };
  }

  if (ratio < 0.8) {
    const missing = Math.round(targetSyllables * 0.85) - actualSyllables;
    return {
      targetSyllables,
      actualSyllables,
      ratio,
      durationSec,
      status: 'expand',
      label: 'Expand',
      recommendation: `Add about ${Math.max(1, missing)} syllable${missing === 1 ? '' : 's'} to fill the mouth-flap window.`,
    };
  }

  return {
    targetSyllables,
    actualSyllables,
    ratio,
    durationSec,
    status: 'on_target',
    label: 'On Target',
    recommendation: 'Cadence aligns cleanly with the lip-sync window.',
  };
}

/**
 * Formats seconds as studio timecode MM:SS.d
 */
export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatDurationCompact(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Parses SRT or VTT subtitle text into timed DialogueLine drafts.
 * Supports optional "Character: line" prefixes.
 */
export function parseSubtitleFile(
  rawText: string,
  seriesId: string,
  episodeId: string,
  ownerId: string,
  characters: CharacterVoice[]
): DialogueLine[] {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n+/, '').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const parsed: DialogueLine[] = [];

  for (const block of blocks) {
    const rows = block
      .split('\n')
      .map((r) => r.trim())
      .filter(Boolean);
    if (rows.length < 2) continue;

    const timingLineIdx = rows.findIndex((r) => r.includes('-->'));
    if (timingLineIdx === -1) continue;

    const [startRaw, endRaw] = rows[timingLineIdx].split('-->').map((s) => s.trim().split(' ')[0]);
    const startSec = parseTimestampToSec(startRaw);
    const endSec = Math.max(startSec + 0.8, parseTimestampToSec(endRaw));

    const content = rows
      .slice(timingLineIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!content) continue;

    let speakerName = characters[0]?.name || 'Narrator';
    let dialogue = content;

    const speakerMatch = content.match(/^([A-Za-z0-9\s.'-]{2,28}):\s+(.+)$/);
    if (speakerMatch) {
      speakerName = speakerMatch[1].trim();
      dialogue = speakerMatch[2].trim();
    }

    const matchedChar = characters.find(
      (c) => c.name.toLowerCase() === speakerName.toLowerCase()
    );
    const duration = Math.max(0.8, endSec - startSec);
    const targetSyllables = Math.max(2, Math.round(duration * 4.2));
    const engSyl = estimateSyllables(dialogue, 'english');

    parsed.push({
      id: `line-import-${parsed.length + 1}-${Date.now().toString(36)}`,
      ownerId,
      seriesId,
      episodeId,
      characterId: matchedChar?.id || characters[0]?.id || 'char-unassigned',
      characterName: matchedChar?.name || speakerName,
      orderIndex: parsed.length + 1,
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(endSec.toFixed(2)),
      sourceText: dialogue,
      hindiText: '',
      englishText: dialogue,
      directionStyle: matchedChar?.stylePrompt || 'Natural anime delivery',
      targetSyllables,
      hindiSyllables: 0,
      englishSyllables: engSyl,
      hindiApproved: false,
      englishApproved: false,
    });

    if (parsed.length >= 60) break;
  }

  return parsed;
}

function parseTimestampToSec(raw: string): number {
  const clean = raw.replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

/**
 * Computes episode progress percentages and overall lip-sync alignment score.
 */
export function calculateEpisodeMetrics(lines: DialogueLine[]): {
  hindiProgress: number;
  englishProgress: number;
  lipSyncScore: number;
} {
  if (lines.length === 0) {
    return { hindiProgress: 0, englishProgress: 0, lipSyncScore: 0 };
  }

  let hindiReady = 0;
  let englishReady = 0;
  let totalFit = 0;

  for (const line of lines) {
    if (line.hindiApproved) hindiReady += 1;
    else if (line.hindiText.trim().length > 0) hindiReady += 0.5;

    if (line.englishApproved) englishReady += 1;
    else if (line.englishText.trim().length > 0) englishReady += 0.5;

    const hiFit = line.hindiText.trim()
      ? assessLipSyncFit(line.startSec, line.endSec, line.hindiText, 'hindi', line.targetSyllables)
      : null;
    const enFit = line.englishText.trim()
      ? assessLipSyncFit(line.startSec, line.endSec, line.englishText, 'english', line.targetSyllables)
      : null;

    const lineFitScores: number[] = [];
    if (hiFit) {
      lineFitScores.push(hiFit.status === 'on_target' ? 100 : Math.max(45, Math.round(100 - Math.abs(1 - hiFit.ratio) * 90)));
    }
    if (enFit) {
      lineFitScores.push(enFit.status === 'on_target' ? 100 : Math.max(45, Math.round(100 - Math.abs(1 - enFit.ratio) * 90)));
    }
    totalFit += lineFitScores.length > 0 ? lineFitScores.reduce((a, b) => a + b, 0) / lineFitScores.length : 0;
  }

  return {
    hindiProgress: Math.min(100, Math.round((hindiReady / lines.length) * 100)),
    englishProgress: Math.min(100, Math.round((englishReady / lines.length) * 100)),
    lipSyncScore: Math.min(100, Math.round(totalFit / lines.length)),
  };
}

/**
 * Resolves the permanently locked Gemini TTS voice for a given character across all episodes.
 */
export function resolveLockedVoice(
  characterId: string,
  characterName: string,
  registry: CharacterVoice[]
): { voice: TtsVoiceName; style: string; voiceActorName: string; isLocked: boolean } {
  const byId = registry.find((c) => c.id === characterId);
  const byName = registry.find((c) => c.name.toLowerCase() === characterName.toLowerCase());
  const match = byId || byName;

  if (match) {
    return {
      voice: match.ttsVoice,
      style: match.stylePrompt,
      voiceActorName: match.voiceActorName,
      isLocked: match.hindiLocked && match.englishLocked,
    };
  }

  return {
    voice: 'Charon',
    style: 'Steady narrative voice',
    voiceActorName: 'Unassigned',
    isLocked: false,
  };
}

/**
 * Computes overall series completion percentage from episodes.
 */
export function calculateSeriesProgress(series: SeriesRecord, episodes: EpisodeRecord[]): number {
  const total = Math.max(series.totalEpisodes, episodes.length, 1);
  if (episodes.length === 0) return 0;
  const weights: Record<EpisodeStage, number> = {
    queued: 0.08,
    scripted: 0.25,
    lipsync_checked: 0.45,
    hindi_dubbed: 0.7,
    english_dubbed: 0.85,
    published: 1,
  };
  const sum = episodes.reduce((acc, ep) => acc + weights[ep.stage], 0);
  return Math.min(100, Math.round((sum / total) * 100));
}

/**
 * Generates valid Schema.org TVSeries JSON-LD string for SEO discovery.
 */
export function buildSeriesJsonLd(series: SeriesRecord, episodes: EpisodeRecord[]): string {
  const obj = {
    '@context': 'https://schema.org',
    '@type': 'TVSeries',
    name: series.title,
    description: series.seoDescription || series.synopsis,
    genre: series.genres,
    countryOfOrigin: {
      '@type': 'Country',
      name: series.originCountry,
    },
    numberOfEpisodes: series.totalEpisodes,
    inLanguage: series.targetLanguages.map((lang) => (lang === 'hindi' ? 'hi-IN' : 'en-US')),
    episode: episodes.map((ep) => ({
      '@type': 'TVEpisode',
      episodeNumber: ep.number,
      name: ep.title,
      timeRequired: `PT${Math.max(1, Math.round(ep.durationSec / 60))}M`,
      description: ep.seoDescription || `${series.title} Episode ${ep.number} in Hindi & English dub.`,
    })),
  };
  return JSON.stringify(obj, null, 2);
}

/**
 * Checks SEO title and description health lengths.
 */
export function evaluateSeoHealth(seoTitle: string, seoDescription: string, keywordsCount: number): {
  titleStatus: 'optimal' | 'short' | 'long';
  descStatus: 'optimal' | 'short' | 'long';
  keywordStatus: 'optimal' | 'needs_more';
  score: number;
} {
  const tLen = seoTitle.trim().length;
  const dLen = seoDescription.trim().length;

  const titleStatus = tLen >= 30 && tLen <= 60 ? 'optimal' : tLen < 30 ? 'short' : 'long';
  const descStatus = dLen >= 120 && dLen <= 160 ? 'optimal' : dLen < 120 ? 'short' : 'long';
  const keywordStatus = keywordsCount >= 4 ? 'optimal' : 'needs_more';

  const score =
    (titleStatus === 'optimal' ? 35 : tLen > 0 ? 18 : 0) +
    (descStatus === 'optimal' ? 35 : dLen > 0 ? 18 : 0) +
    (keywordStatus === 'optimal' ? 30 : keywordsCount > 0 ? 15 : 0);

  return { titleStatus, descStatus, keywordStatus, score };
}

/**
 * Converts a base64 audio string into a playable Object URL.
 */
export function base64AudioToBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}
