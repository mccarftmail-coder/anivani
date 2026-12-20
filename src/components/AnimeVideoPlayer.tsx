import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AudioTrackOption, EpisodeRecord } from '../types';
import {
  findActiveCaption,
  formatPlayerTime,
  getAvailableAudioTracks,
  parseCaptionsText,
  resolveEpisodeTrack,
  type CaptionCue,
} from '../utils/videoPlayer';

interface AnimeVideoPlayerProps {
  seriesTitle: string;
  episode?: EpisodeRecord;
  posterUrl?: string;
  audioTrack: AudioTrackOption;
  onChangeAudioTrack: (track: AudioTrackOption) => void;
  hasNextEpisode: boolean;
  onNextEpisode: () => void;
  isAdmin?: boolean;
  onOpenAdminUpload?: () => void;
}

const TRACK_LABELS: Record<AudioTrackOption, string> = {
  hindi: 'Hindi Dub',
  english: 'English Dub',
  original: 'Original',
};

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export function AnimeVideoPlayer({
  seriesTitle,
  episode,
  posterUrl,
  audioTrack,
  onChangeAudioTrack,
  hasNextEpisode,
  onNextEpisode,
  isAdmin = false,
  onOpenAdminUpload,
}: AnimeVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const pendingResumeRef = useRef<{ time: number; shouldPlay: boolean } | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showCaptions, setShowCaptions] = useState(true);
  const [captions, setCaptions] = useState<CaptionCue[]>([]);
  const [streamError, setStreamError] = useState('');
  const [hoverTime, setHoverTime] = useState<{ ratio: number; sec: number } | null>(null);
  const [openMenu, setOpenMenu] = useState<'none' | 'audio' | 'speed'>('none');

  const availableTracks = getAvailableAudioTracks(episode);
  const resolved = resolveEpisodeTrack(episode, audioTrack);

  // Sync preferred track when switching episodes if current track isn't available
  useEffect(() => {
    if (resolved.url && resolved.activeTrack !== audioTrack) {
      onChangeAudioTrack(resolved.activeTrack);
    }
  }, [episode?.id, resolved.url, resolved.activeTrack, audioTrack, onChangeAudioTrack]);

  // Attach real video or HLS stream when source URL changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !resolved.url) {
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setBufferedEnd(0);
      setStreamError('');
      return;
    }

    setStreamError('');
    setIsBuffering(true);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const restorePosition = () => {
      const pending = pendingResumeRef.current;
      if (pending) {
        pendingResumeRef.current = null;
        if (pending.time > 0 && Number.isFinite(pending.time)) {
          video.currentTime = Math.min(pending.time, video.duration || pending.time);
        }
        video.playbackRate = playbackRate;
        if (pending.shouldPlay) {
          void video.play().catch(() => {});
        }
      } else {
        video.playbackRate = playbackRate;
      }
    };

    const onLoadedMetadata = () => {
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      setIsBuffering(false);
      restorePosition();
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);

    if (resolved.streamType === 'hls') {
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = resolved.url;
        video.load();
      } else if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          backBufferLength: 90,
        });
        hlsRef.current = hls;
        hls.loadSource(resolved.url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setIsBuffering(false);
          restorePosition();
        });
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (data.fatal) {
            setIsBuffering(false);
            setStreamError('Unable to load HLS video stream. Verify the stream URL allows CORS playback.');
          }
        });
      } else {
        setIsBuffering(false);
        setStreamError('Your browser does not support HLS video playback.');
      }
    } else {
      video.src = resolved.url;
      video.load();
    }

    return () => {
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolved.url, resolved.streamType]);

  // Load real .vtt / .srt subtitle file if attached
  useEffect(() => {
    let cancelled = false;
    if (!resolved.subtitleUrl) {
      setCaptions([]);
      return;
    }
    void fetch(resolved.subtitleUrl)
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => {
        if (!cancelled) {
          setCaptions(parseCaptionsText(text));
        }
      })
      .catch(() => {
        if (!cancelled) setCaptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [resolved.subtitleUrl]);

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setShowControls(true);
    if (isPlaying && openMenu === 'none') {
      hideTimerRef.current = window.setTimeout(() => {
        setShowControls(false);
      }, 2800);
    }
  }, [isPlaying, openMenu]);

  useEffect(() => {
    scheduleHideControls();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [isPlaying, openMenu, scheduleHideControls]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || !resolved.url) return;
    if (video.paused) {
      void video.play().catch(() => {
        setStreamError('Browser blocked playback. Click play again to start video.');
      });
    } else {
      video.pause();
    }
  }, [resolved.url]);

  const seekBy = useCallback((deltaSec: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + deltaSec));
    setCurrentTime(video.currentTime);
    scheduleHideControls();
  }, [scheduleHideControls]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const togglePiP = useCallback(() => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => {});
    } else {
      void video.requestPictureInPicture().catch(() => {});
    }
  }, []);

  const handleTrackSwitch = (nextTrack: AudioTrackOption) => {
    setOpenMenu('none');
    if (nextTrack === resolved.activeTrack) return;
    const video = videoRef.current;
    if (video) {
      pendingResumeRef.current = {
        time: video.currentTime,
        shouldPlay: !video.paused,
      };
    }
    onChangeAudioTrack(nextTrack);
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setPlaybackRate(nextSpeed);
    setOpenMenu('none');
    if (videoRef.current) {
      videoRef.current.playbackRate = nextSpeed;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!resolved.url) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Space' || e.key.toLowerCase() === 'k') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      seekBy(-10);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      seekBy(10);
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      toggleMute();
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key.toLowerCase() === 'c' && captions.length > 0) {
      e.preventDefault();
      setShowCaptions((prev) => !prev);
    }
  };

  const activeCaption = showCaptions ? findActiveCaption(captions, currentTime) : null;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  // Honest empty state when an episode exists or doesn't, with zero video stream attached yet
  if (!resolved.url) {
    return (
      <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-[#0F141E] border border-white/10 flex flex-col items-center justify-center p-8 text-center">
        {posterUrl && (
          <img
            src={posterUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-20"
            aria-hidden="true"
          />
        )}
        <div className="relative max-w-md space-y-3">
          <p className="font-display text-lg font-semibold text-white">
            Video stream not uploaded yet
          </p>
          <p className="text-sm text-[#CBD5E1] leading-relaxed">
            {episode
              ? `${seriesTitle} Episode ${episode.number} does not have an MP4, WebM, or HLS (.m3u8) video file attached yet.`
              : `No playable episode is attached for ${seriesTitle} yet.`}
          </p>
          {isAdmin && onOpenAdminUpload && (
            <button
              type="button"
              onClick={onOpenAdminUpload}
              className="mt-2 px-5 py-2.5 text-sm font-medium bg-[#E85D3F] hover:bg-[#D44D30] text-white rounded-lg cursor-pointer"
            >
              Upload Video in Admin Studio
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseMove={scheduleHideControls}
      onMouseLeave={() => {
        if (isPlaying && openMenu === 'none') setShowControls(false);
      }}
      className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-white/10 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D3F] select-none"
      aria-label={`${seriesTitle} video player`}
    >
      <video
        ref={videoRef}
        poster={posterUrl}
        playsInline
        crossOrigin="anonymous"
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onCanPlay={() => setIsBuffering(false)}
        onError={() => {
          setIsBuffering(false);
          setStreamError('Video failed to play. Confirm the video file or stream URL is accessible.');
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setCurrentTime(v.currentTime);
          if (v.buffered.length > 0) {
            setBufferedEnd(v.buffered.end(v.buffered.length - 1));
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          setShowControls(true);
        }}
        className="w-full h-full object-contain bg-black cursor-pointer"
      />

      {/* Buffering indicator */}
      {isBuffering && !streamError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-11 h-11 rounded-full border-2 border-white/25 border-t-[#E85D3F] animate-spin" />
        </div>
      )}

      {/* Stream Error Overlay */}
      {streamError && (
        <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center p-6 text-center z-20">
          <p className="text-sm font-medium text-[#FCA5A5] mb-3 max-w-md">{streamError}</p>
          <button
            type="button"
            onClick={() => {
              setStreamError('');
              videoRef.current?.load();
            }}
            className="px-4 py-2 text-xs font-medium bg-[#E85D3F] hover:bg-[#D44D30] text-white rounded-lg cursor-pointer"
          >
            Retry Playback
          </button>
        </div>
      )}

      {/* Center Play Overlay when Paused */}
      {!isPlaying && !isBuffering && !streamError && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play video"
          className="absolute inset-0 flex items-center justify-center bg-black/25 cursor-pointer"
        >
          <span className="w-16 h-16 rounded-full bg-[#E85D3F] hover:bg-[#D44D30] text-white flex items-center justify-center transition-transform hover:scale-105">
            <Play className="w-7 h-7 fill-current ml-1" aria-hidden="true" />
          </span>
        </button>
      )}

      {/* Crisp Styled Anime Captions */}
      {activeCaption && (
        <div
          className={`pointer-events-none absolute inset-x-4 flex justify-center transition-all duration-200 z-10 ${
            showControls ? 'bottom-20 md:bottom-24' : 'bottom-6 md:bottom-8'
          }`}
        >
          <p className="max-w-3xl text-center text-base md:text-xl font-semibold text-white whitespace-pre-line leading-snug px-3 py-1 rounded bg-black/65">
            {activeCaption.text}
          </p>
        </div>
      )}

      {/* Top Subtle Title Overlay */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 px-4 py-3.5 bg-gradient-to-b from-black/80 to-transparent transition-opacity duration-200 flex items-center justify-between gap-4 ${
          showControls ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <p className="text-sm font-medium text-white truncate">
          {seriesTitle}
          {episode && (
            <span className="text-[#CBD5E1] font-normal">
              {' '}
              — Ep {episode.number}: {episode.title}
            </span>
          )}
        </p>
        <span className="text-xs font-mono text-[#E2E8F0] shrink-0">
          {TRACK_LABELS[resolved.activeTrack]}
        </span>
      </div>

      {/* Bottom Crunchyroll / AniWatch Control Bar */}
      <div
        className={`absolute inset-x-0 bottom-0 px-3.5 md:px-5 pt-10 pb-3.5 bg-gradient-to-t from-black/92 via-black/60 to-transparent transition-opacity duration-200 z-20 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Scrubbing Progress Bar */}
        <div
          className="relative h-5 flex items-center cursor-pointer group/bar"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            setHoverTime({ ratio, sec: ratio * duration });
          }}
          onMouseLeave={() => setHoverTime(null)}
          onClick={(e) => {
            const video = videoRef.current;
            if (!video || !duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            video.currentTime = ratio * duration;
            setCurrentTime(video.currentTime);
          }}
          role="slider"
          aria-label="Seek timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
        >
          {hoverTime && duration > 0 && (
            <span
              className="absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-white bg-black/85 rounded pointer-events-none"
              style={{ left: `${hoverTime.ratio * 100}%` }}
            >
              {formatPlayerTime(hoverTime.sec)}
            </span>
          )}
          <div className="w-full h-1.5 group-hover/bar:h-2 rounded-full bg-white/25 overflow-hidden transition-all relative">
            <div
              className="absolute inset-y-0 left-0 bg-white/35"
              style={{ width: `${bufferedPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-[#E85D3F]"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span
            className="absolute w-3.5 h-3.5 rounded-full bg-[#E85D3F] border-2 border-white -translate-x-1/2 opacity-0 group-hover/bar:opacity-100 transition-opacity pointer-events-none"
            style={{ left: `${progressPct}%` }}
          />
        </div>

        {/* Control Row */}
        <div className="flex items-center justify-between gap-3 pt-1">
          {/* Left Controls */}
          <div className="flex items-center gap-1.5 md:gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="p-1.5 text-white hover:text-[#E85D3F] transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current" />}
            </button>

            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="Rewind 10 seconds"
              className="p-1.5 text-[#E2E8F0] hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="Forward 10 seconds"
              className="p-1.5 text-[#E2E8F0] hover:text-white transition-colors cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
            </button>

            {hasNextEpisode && (
              <button
                type="button"
                onClick={onNextEpisode}
                aria-label="Next episode"
                className="p-1.5 text-[#E2E8F0] hover:text-white transition-colors cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            )}

            <div className="hidden sm:flex items-center gap-1.5 group/vol">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
                className="p-1.5 text-[#E2E8F0] hover:text-white transition-colors cursor-pointer"
              >
                {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setVolume(val);
                  if (videoRef.current) {
                    videoRef.current.volume = val;
                    videoRef.current.muted = val === 0;
                  }
                  setIsMuted(val === 0);
                }}
                className="w-16 md:w-20 accent-[#E85D3F] cursor-pointer"
              />
            </div>

            <span className="text-xs font-mono text-[#E2E8F0] tabular-nums ml-1">
              {formatPlayerTime(currentTime)} / {formatPlayerTime(duration)}
            </span>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-1 md:gap-2 relative">
            {/* Audio Track Switcher */}
            {availableTracks.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'audio' ? 'none' : 'audio'))}
                  className="px-2.5 py-1 text-xs font-medium text-white bg-white/12 hover:bg-white/20 rounded-md cursor-pointer whitespace-nowrap"
                >
                  {resolved.activeTrack === 'hindi'
                    ? 'HI'
                    : resolved.activeTrack === 'english'
                      ? 'EN'
                      : 'ORIG'}
                </button>
                {openMenu === 'audio' && (
                  <div className="absolute right-0 bottom-9 min-w-[132px] bg-[#121722] border border-white/15 rounded-lg p-1 shadow-xl">
                    {availableTracks.map((tr) => (
                      <button
                        key={tr}
                        type="button"
                        onClick={() => handleTrackSwitch(tr)}
                        className={`w-full text-left px-3 py-1.5 text-xs rounded-md cursor-pointer ${
                          tr === resolved.activeTrack
                            ? 'bg-[#E85D3F] text-white font-medium'
                            : 'text-[#CBD5E1] hover:bg-white/10'
                        }`}
                      >
                        {TRACK_LABELS[tr]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Captions Toggle */}
            {captions.length > 0 && (
              <button
                type="button"
                onClick={() => setShowCaptions((prev) => !prev)}
                aria-label={showCaptions ? 'Hide subtitles' : 'Show subtitles'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  showCaptions ? 'text-[#E85D3F]' : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                <Subtitles className="w-4 h-4" />
              </button>
            )}

            {/* Speed Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'speed' ? 'none' : 'speed'))}
                className="px-2 py-1 text-xs font-mono text-[#E2E8F0] hover:text-white cursor-pointer tabular-nums"
                aria-label="Playback speed"
              >
                {playbackRate}x
              </button>
              {openMenu === 'speed' && (
                <div className="absolute right-0 bottom-9 min-w-[84px] bg-[#121722] border border-white/15 rounded-lg p-1 shadow-xl">
                  {SPEEDS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => handleSpeedChange(sp)}
                      className={`w-full text-left px-3 py-1.5 text-xs font-mono rounded-md cursor-pointer ${
                        sp === playbackRate
                          ? 'bg-[#E85D3F] text-white font-medium'
                          : 'text-[#CBD5E1] hover:bg-white/10'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={togglePiP}
              aria-label="Picture in picture"
              className="hidden sm:inline-flex p-1.5 text-[#E2E8F0] hover:text-white cursor-pointer"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="p-1.5 text-[#E2E8F0] hover:text-white cursor-pointer"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
