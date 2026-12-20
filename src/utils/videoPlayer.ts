import type { AudioTrackOption, EpisodeRecord } from '../types';

export type StreamType = 'hls' | 'video' | 'none';

export interface CaptionCue {
  startSec: number;
  endSec: number;
  text: string;
}

export function isSafeMediaUrl(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function detectStreamType(url?: string): StreamType {
  if (!isSafeMediaUrl(url)) return 'none';
  const clean = (url || '').trim().toLowerCase().split('?')[0].split('#')[0];
  if (clean.endsWith('.m3u8')) return 'hls';
  return 'video';
}

export function getAvailableAudioTracks(episode?: EpisodeRecord): AudioTrackOption[] {
  if (!episode) return [];
  const tracks: AudioTrackOption[] = [];
  if (isSafeMediaUrl(episode.hindiVideoUrl)) tracks.push('hindi');
  if (isSafeMediaUrl(episode.englishVideoUrl)) tracks.push('english');
  if (isSafeMediaUrl(episode.videoUrl)) tracks.push('original');
  return tracks;
}

export function resolveEpisodeTrack(
  episode: EpisodeRecord | undefined,
  preferred: AudioTrackOption
): { url: string | null; activeTrack: AudioTrackOption; streamType: StreamType; subtitleUrl: string | null } {
  if (!episode) {
    return { url: null, activeTrack: preferred, streamType: 'none', subtitleUrl: null };
  }

  const map: Record<AudioTrackOption, string | undefined> = {
    hindi: episode.hindiVideoUrl,
    english: episode.englishVideoUrl,
    original: episode.videoUrl,
  };

  let activeTrack: AudioTrackOption = preferred;
  let url = isSafeMediaUrl(map[preferred]) ? map[preferred]!.trim() : '';

  if (!url) {
    const fallbackOrder: AudioTrackOption[] = ['hindi', 'english', 'original'];
    for (const candidate of fallbackOrder) {
      if (isSafeMediaUrl(map[candidate])) {
        activeTrack = candidate;
        url = map[candidate]!.trim();
        break;
      }
    }
  }

  const subCandidate =
    activeTrack === 'hindi'
      ? episode.hindiSubtitleUrl || episode.englishSubtitleUrl
      : episode.englishSubtitleUrl || episode.hindiSubtitleUrl;

  return {
    url: url || null,
    activeTrack,
    streamType: url ? detectStreamType(url) : 'none',
    subtitleUrl: isSafeMediaUrl(subCandidate) ? subCandidate!.trim() : null,
  };
}

export function formatPlayerTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? Math.floor(seconds) : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function parseCueTimestamp(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

export function parseCaptionsText(rawText: string): CaptionCue[] {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n+/, '').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const cues: CaptionCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;

    const [startRaw, endRaw] = lines[arrowIdx].split('-->').map((s) => s.trim().split(' ')[0]);
    const startSec = parseCueTimestamp(startRaw);
    const endSec = parseCueTimestamp(endRaw);
    if (endSec <= startSec) continue;

    const text = lines
      .slice(arrowIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!text) continue;

    cues.push({ startSec, endSec, text });
  }

  return cues.sort((a, b) => a.startSec - b.startSec);
}

export function findActiveCaption(cues: CaptionCue[], currentTimeSec: number): CaptionCue | null {
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (currentTimeSec >= cue.startSec && currentTimeSec <= cue.endSec) {
      return cue;
    }
    if (cue.startSec > currentTimeSec) break;
  }
  return null;
}
