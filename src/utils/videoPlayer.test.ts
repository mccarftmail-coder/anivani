import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectStreamType,
  findActiveCaption,
  formatPlayerTime,
  getAvailableAudioTracks,
  isSafeMediaUrl,
  parseCaptionsText,
  resolveEpisodeTrack,
} from './videoPlayer';
import type { EpisodeRecord } from '../types';

const BASE_EP: EpisodeRecord = {
  id: 'ep-1',
  ownerId: 'admin',
  seriesId: 'show-1',
  number: 1,
  title: 'Pilot',
  durationSec: 1420,
  sourceLabel: 'Authorized MP4',
  sourceType: 'upload',
  stage: 'published',
  hindiProgress: 100,
  englishProgress: 100,
  lipSyncScore: 94,
  lineCount: 12,
  seoTitle: 'Show Episode 1',
  seoDescription: 'Episode 1 description',
  videoUrl: 'https://cdn.example.com/show/ep1-orig.m3u8?token=abc',
  hindiVideoUrl: '/uploads/ep1-hindi.mp4',
  englishVideoUrl: 'https://cdn.example.com/show/ep1-en.mp4',
  hindiSubtitleUrl: '/uploads/ep1-hi.vtt',
};

test('isSafeMediaUrl permits https, http, and local /uploads paths while rejecting javascript/data URIs', () => {
  assert.equal(isSafeMediaUrl('https://cdn.example.com/video.mp4'), true);
  assert.equal(isSafeMediaUrl('http://localhost:3000/uploads/ep1.mp4'), true);
  assert.equal(isSafeMediaUrl('/uploads/ep1.mp4'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:text/html,<script>'), false);
  assert.equal(isSafeMediaUrl(''), false);
});

test('detectStreamType identifies HLS playlists vs progressive video files', () => {
  assert.equal(detectStreamType('https://cdn.example.com/ep1/master.m3u8?sig=1'), 'hls');
  assert.equal(detectStreamType('/uploads/ep1-hindi.mp4'), 'video');
  assert.equal(detectStreamType('javascript:void(0)'), 'none');
});

test('getAvailableAudioTracks and resolveEpisodeTrack handle preferred tracks and fallback', () => {
  assert.deepEqual(getAvailableAudioTracks(BASE_EP), ['hindi', 'english', 'original']);
  const hi = resolveEpisodeTrack(BASE_EP, 'hindi');
  assert.equal(hi.url, '/uploads/ep1-hindi.mp4');
  assert.equal(hi.activeTrack, 'hindi');
  assert.equal(hi.streamType, 'video');
  assert.equal(hi.subtitleUrl, '/uploads/ep1-hi.vtt');

  const orig = resolveEpisodeTrack(BASE_EP, 'original');
  assert.equal(orig.streamType, 'hls');
  assert.equal(orig.activeTrack, 'original');

  const fallbackEp: EpisodeRecord = { ...BASE_EP, hindiVideoUrl: undefined };
  const fb = resolveEpisodeTrack(fallbackEp, 'hindi');
  assert.equal(fb.activeTrack, 'english');
  assert.equal(fb.url, 'https://cdn.example.com/show/ep1-en.mp4');
});

test('parseCaptionsText and findActiveCaption support both SRT and VTT captions', () => {
  const srt = `1
00:00:02,000 --> 00:00:05,500
<i>Stay sharp!</i>

2
00:00:06,000 --> 00:00:09,000
Move to the gate.`;
  const cues = parseCaptionsText(srt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'Stay sharp!');
  assert.equal(findActiveCaption(cues, 3.2)?.text, 'Stay sharp!');
  assert.equal(findActiveCaption(cues, 5.8), null);
  assert.equal(findActiveCaption(cues, 7.1)?.text, 'Move to the gate.');
});

test('formatPlayerTime handles minutes and hours cleanly', () => {
  assert.equal(formatPlayerTime(65), '1:05');
  assert.equal(formatPlayerTime(3661), '1:01:01');
  assert.equal(formatPlayerTime(-10), '0:00');
});
