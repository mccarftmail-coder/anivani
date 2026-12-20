import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessLipSyncFit,
  buildSeriesJsonLd,
  calculateEpisodeMetrics,
  calculateSeriesProgress,
  estimateSyllables,
  evaluateSeoHealth,
  formatTimecode,
  parseSubtitleFile,
  resolveLockedVoice,
  truncateAtWord,
} from './dubbing';
import type { CharacterVoice, DialogueLine, EpisodeRecord, SeriesRecord } from '../types';

test('estimateSyllables handles English and Hindi Devanagari accurately', () => {
  assert.equal(estimateSyllables('Wait for me', 'english'), 3);
  assert.equal(estimateSyllables('नमस्ते दोस्त', 'hindi') >= 4, true);
  assert.equal(estimateSyllables('', 'english'), 0);
});

test('assessLipSyncFit classifies on_target, tighten, and expand correctly', () => {
  const onTarget = assessLipSyncFit(0, 2.0, 'Hold the gate right now please wait', 'english', 8);
  assert.equal(onTarget.status, 'on_target');

  const hindiOnTarget = assessLipSyncFit(
    2.0,
    5.5,
    'आज घाटी का कोहरा जल्दी उठ गया है। किसी ने तलवार जगाई है।',
    'hindi',
    15
  );
  assert.equal(hindiOnTarget.status, 'on_target');

  assert.equal(
    truncateAtWord('Swallowed Star (Season 4) Hindi & English Dub – Watch Episodes', 60),
    'Swallowed Star (Season 4) Hindi & English Dub – Watch'
  );

  const tooLong = assessLipSyncFit(
    0,
    1.5,
    'Every single warrior across the mountain kingdom must immediately prepare for battle',
    'english',
    6
  );
  assert.equal(tooLong.status, 'tighten');

  const tooShort = assessLipSyncFit(0, 3.0, 'Go', 'english', 12);
  assert.equal(tooShort.status, 'expand');
});

test('parseSubtitleFile converts SRT cues and matches locked character voices', () => {
  const characters: CharacterVoice[] = [
    {
      id: 'char-lin',
      ownerId: 'u1',
      seriesId: 's1',
      name: 'Lin Chen',
      role: 'lead',
      voiceActorName: 'Arjun Mehta',
      ttsVoice: 'Puck',
      stylePrompt: 'Focused youthful martial artist',
      pitchNote: 'Mid-bright',
      hindiLocked: true,
      englishLocked: true,
      firstAppearanceEp: 1,
    },
  ];
  const srt = `1
00:00:01,500 --> 00:00:04,000
Lin Chen: The jade seal is glowing again.

2
00:00:05,000 --> 00:00:07,200
Stay behind the wall until dawn.`;

  const lines = parseSubtitleFile(srt, 's1', 'e1', 'u1', characters);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].characterId, 'char-lin');
  assert.equal(lines[0].characterName, 'Lin Chen');
  assert.equal(lines[0].startSec, 1.5);
  assert.equal(lines[0].endSec, 4);
  assert.equal(lines[0].sourceText, 'The jade seal is glowing again.');
  assert.equal(lines[1].characterName, 'Lin Chen');
});

test('resolveLockedVoice guarantees voice consistency by character id or name', () => {
  const registry: CharacterVoice[] = [
    {
      id: 'c1',
      ownerId: 'u1',
      seriesId: 's1',
      name: 'Aoi Takahashi',
      role: 'lead',
      voiceActorName: 'Kavya Nair',
      ttsVoice: 'Kore',
      stylePrompt: 'Calm analytical investigator',
      pitchNote: 'Warm alto',
      hindiLocked: true,
      englishLocked: true,
      firstAppearanceEp: 1,
    },
  ];
  const hitById = resolveLockedVoice('c1', 'Renamed', registry);
  assert.equal(hitById.voice, 'Kore');
  assert.equal(hitById.isLocked, true);

  const hitByName = resolveLockedVoice('other-id', 'aoi takahashi', registry);
  assert.equal(hitByName.voiceActorName, 'Kavya Nair');

  const fallback = resolveLockedVoice('missing', 'Unknown', registry);
  assert.equal(fallback.isLocked, false);
});

test('calculateEpisodeMetrics and calculateSeriesProgress return bounded percentages', () => {
  const lines: DialogueLine[] = [
    {
      id: 'l1',
      ownerId: 'u1',
      seriesId: 's1',
      episodeId: 'e1',
      characterId: 'c1',
      characterName: 'Hero',
      orderIndex: 1,
      startSec: 0,
      endSec: 2,
      sourceText: 'Stand back now!',
      hindiText: 'पीछे हटो',
      englishText: 'Stand back right now!',
      directionStyle: 'Urgent shout',
      targetSyllables: 4,
      hindiSyllables: 4,
      englishSyllables: 4,
      hindiApproved: true,
      englishApproved: true,
    },
  ];
  const metrics = calculateEpisodeMetrics(lines);
  assert.equal(metrics.hindiProgress, 100);
  assert.equal(metrics.englishProgress, 100);
  assert.equal(metrics.lipSyncScore >= 85, true);

  const series: SeriesRecord = {
    id: 's1',
    ownerId: 'u1',
    title: 'Test Series',
    slug: 'test-series',
    mediaType: 'anime',
    originCountry: 'Japan',
    releaseYear: 2026,
    synopsis: 'Synopsis',
    posterUrl: '/poster.jpg',
    genres: ['Action'],
    targetLanguages: ['hindi', 'english'],
    status: 'in_progress',
    totalEpisodes: 4,
    publishedHindiCount: 1,
    publishedEnglishCount: 1,
    demandNote: 'High demand',
    officialHindiStatus: 'Unavailable',
    officialEnglishStatus: 'Unavailable',
    seoTitle: 'Test Series Hindi & English Dub | AniVani',
    seoDescription: 'Watch Test Series in crisp lip-synced Hindi and English dubbed audio with consistent character voice actors across every episode.',
    seoKeywords: ['test series', 'hindi dub', 'english dub', 'anime'],
  };
  const eps: EpisodeRecord[] = [
    {
      id: 'e1',
      ownerId: 'u1',
      seriesId: 's1',
      number: 1,
      title: 'Ep 1',
      durationSec: 1440,
      sourceLabel: 'ep1.mp4',
      sourceType: 'upload',
      stage: 'published',
      hindiProgress: 100,
      englishProgress: 100,
      lipSyncScore: 94,
      lineCount: 1,
      seoTitle: '',
      seoDescription: '',
    },
    {
      id: 'e2',
      ownerId: 'u1',
      seriesId: 's1',
      number: 2,
      title: 'Ep 2',
      durationSec: 1440,
      sourceLabel: 'ep2.mp4',
      sourceType: 'upload',
      stage: 'hindi_dubbed',
      hindiProgress: 100,
      englishProgress: 50,
      lipSyncScore: 88,
      lineCount: 1,
      seoTitle: '',
      seoDescription: '',
    },
  ];
  assert.equal(calculateSeriesProgress(series, eps), 43);
});

test('evaluateSeoHealth and buildSeriesJsonLd validate SEO metadata cleanly', () => {
  const health = evaluateSeoHealth(
    'Jade Lotus Blade Hindi & English Dub – Watch Now',
    'Stream Jade Lotus Blade episodes in lip-synced Hindi and English dubs with locked character voice actors, episode tracking, and accurate subtitles.',
    5
  );
  assert.equal(health.titleStatus, 'optimal');
  assert.equal(health.descStatus, 'optimal');
  assert.equal(health.keywordStatus, 'optimal');
  assert.equal(health.score, 100);

  const jsonLd = buildSeriesJsonLd(
    {
      id: 's1',
      ownerId: 'u1',
      title: 'Jade Lotus Blade',
      slug: 'jade-lotus-blade',
      mediaType: 'donghua',
      originCountry: 'China',
      releaseYear: 2026,
      synopsis: 'Cultivation adventure.',
      posterUrl: '/a.jpg',
      genres: ['Fantasy'],
      targetLanguages: ['hindi', 'english'],
      status: 'in_progress',
      totalEpisodes: 12,
      publishedHindiCount: 2,
      publishedEnglishCount: 1,
      demandNote: '',
      officialHindiStatus: 'Missing',
      officialEnglishStatus: 'Missing',
      seoTitle: 'Jade Lotus Blade Hindi Dub',
      seoDescription: 'Watch Jade Lotus Blade in Hindi and English.',
      seoKeywords: ['jade lotus blade'],
    },
    []
  );
  const parsed = JSON.parse(jsonLd);
  assert.equal(parsed['@type'], 'TVSeries');
  assert.deepEqual(parsed.inLanguage, ['hi-IN', 'en-US']);
  assert.equal(formatTimecode(65.4), '01:05.4');
});
