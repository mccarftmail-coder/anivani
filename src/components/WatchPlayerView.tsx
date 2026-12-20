import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Lock,
  Play,
} from 'lucide-react';
import type {
  AudioTrackOption,
  CharacterVoice,
  EpisodeRecord,
  SeriesRecord,
} from '../types';
import { formatDurationCompact } from '../utils/dubbing';
import { getAvailableAudioTracks, isSafeMediaUrl } from '../utils/videoPlayer';
import { AnimeVideoPlayer } from './AnimeVideoPlayer';
import { PosterArtwork } from './PosterArtwork';

interface WatchPlayerViewProps {
  series: SeriesRecord;
  episodes: EpisodeRecord[];
  characters: CharacterVoice[];
  initialEpisodeId?: string;
  isAdmin?: boolean;
  onBack: () => void;
  onOpenStudio?: (seriesId: string, episodeId?: string) => void;
  onOpenSeo?: (seriesId: string) => void;
}

export function WatchPlayerView({
  series,
  episodes,
  characters,
  initialEpisodeId,
  isAdmin = false,
  onBack,
  onOpenStudio,
  onOpenSeo,
}: WatchPlayerViewProps) {
  const [selectedEpId, setSelectedEpId] = useState<string>(
    initialEpisodeId || episodes[0]?.id || ''
  );
  const [audioTrack, setAudioTrack] = useState<AudioTrackOption>('hindi');

  useEffect(() => {
    if (initialEpisodeId && episodes.some((e) => e.id === initialEpisodeId)) {
      setSelectedEpId(initialEpisodeId);
    } else if (!episodes.some((e) => e.id === selectedEpId)) {
      setSelectedEpId(episodes[0]?.id || '');
    }
  }, [episodes, initialEpisodeId, selectedEpId]);

  const currentIndex = Math.max(
    0,
    episodes.findIndex((e) => e.id === selectedEpId)
  );
  const currentEpisode = episodes[currentIndex] || episodes[0];
  const prevEpisode = currentIndex > 0 ? episodes[currentIndex - 1] : undefined;
  const nextEpisode =
    currentIndex >= 0 && currentIndex < episodes.length - 1
      ? episodes[currentIndex + 1]
      : undefined;

  const availableTracks = getAvailableAudioTracks(currentEpisode);

  const goToEpisode = (ep: EpisodeRecord) => {
    setSelectedEpId(ep.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-6 pb-16">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div className="flex items-center gap-2 text-sm min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-[#94A3B8] hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Browse
          </button>
          <ChevronRight className="w-4 h-4 text-[#475569] shrink-0" aria-hidden="true" />
          <span className="font-medium text-[#F1F5F9] truncate">{series.title}</span>
          {currentEpisode && (
            <>
              <ChevronRight className="w-4 h-4 text-[#475569] shrink-0 hidden sm:block" aria-hidden="true" />
              <span className="text-[#94A3B8] truncate hidden sm:block">
                Ep {currentEpisode.number}
              </span>
            </>
          )}
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2 shrink-0">
            {onOpenSeo && (
              <button
                type="button"
                onClick={() => onOpenSeo(series.id)}
                className="px-3.5 py-2 text-xs font-medium text-[#CBD5E1] bg-[#121722] hover:bg-[#1C2434] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                SEO
              </button>
            )}
            {onOpenStudio && (
              <button
                type="button"
                onClick={() => onOpenStudio(series.id, currentEpisode?.id)}
                className="px-3.5 py-2 text-xs font-medium text-white bg-[#E85D3F] hover:bg-[#D44D30] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Manage Episode
              </button>
            )}
          </div>
        )}
      </div>

      {/* Crunchyroll / AniWatch Theater Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-7 items-start">
        <div className="xl:col-span-9 space-y-5">
          <AnimeVideoPlayer
            seriesTitle={series.title}
            episode={currentEpisode}
            posterUrl={currentEpisode?.thumbnailUrl || series.backdropUrl || series.posterUrl}
            audioTrack={audioTrack}
            onChangeAudioTrack={setAudioTrack}
            hasNextEpisode={Boolean(nextEpisode)}
            onNextEpisode={() => {
              if (nextEpisode) goToEpisode(nextEpisode);
            }}
            isAdmin={isAdmin}
            onOpenAdminUpload={
              onOpenStudio ? () => onOpenStudio(series.id, currentEpisode?.id) : undefined
            }
          />

          {/* Audio Track & Episode Switcher Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#121722] border border-white/10 rounded-xl px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#94A3B8] mr-1">Audio:</span>
              {availableTracks.length === 0 ? (
                <span className="text-xs text-[#64748B]">No stream attached</span>
              ) : (
                availableTracks.map((track) => (
                  <button
                    key={track}
                    type="button"
                    onClick={() => setAudioTrack(track)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      audioTrack === track
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-[#0B0E14] text-[#CBD5E1] hover:text-white border border-white/10'
                    }`}
                  >
                    {track === 'hindi'
                      ? 'Hindi Dub'
                      : track === 'english'
                        ? 'English Dub'
                        : 'Original'}
                  </button>
                ))
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!prevEpisode}
                onClick={() => prevEpisode && goToEpisode(prevEpisode)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#0B0E14] hover:bg-[#1C2434] disabled:opacity-40 text-[#F1F5F9] border border-white/10 rounded-md cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Prev
              </button>
              <button
                type="button"
                disabled={!nextEpisode}
                onClick={() => nextEpisode && goToEpisode(nextEpisode)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#0B0E14] hover:bg-[#1C2434] disabled:opacity-40 text-[#F1F5F9] border border-white/10 rounded-md cursor-pointer disabled:cursor-not-allowed"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Series & Episode Metadata */}
          <section className="flex flex-col sm:flex-row gap-6 pt-2">
            {series.posterUrl && (
              <div className="w-28 sm:w-32 shrink-0 hidden sm:block">
                <div className="aspect-[3/4] rounded-lg overflow-hidden bg-[#121722] border border-white/10">
                  <PosterArtwork
                    src={series.posterUrl}
                    alt={`${series.title} poster`}
                    title={series.title}
                    className="w-full h-full"
                  />
                </div>
              </div>
            )}
            <div className="space-y-3 min-w-0">
              <div>
                <h1 className="font-display text-2xl md:text-3xl font-bold text-white leading-tight">
                  {currentEpisode
                    ? `${series.title} — Episode ${currentEpisode.number}: ${currentEpisode.title}`
                    : series.title}
                </h1>
                <p className="text-xs text-[#94A3B8] mt-1.5 font-mono tabular-nums">
                  {series.mediaType === 'donghua' ? 'Donghua' : 'Anime'}
                  <span aria-hidden="true" className="mx-2 text-[#475569]">·</span>
                  {series.originCountry}
                  <span aria-hidden="true" className="mx-2 text-[#475569]">·</span>
                  {series.releaseYear}
                  {series.genres.length > 0 && (
                    <>
                      <span aria-hidden="true" className="mx-2 text-[#475569]">·</span>
                      <span className="font-sans">{series.genres.slice(0, 3).join(', ')}</span>
                    </>
                  )}
                  {currentEpisode && (
                    <>
                      <span aria-hidden="true" className="mx-2 text-[#475569]">·</span>
                      {formatDurationCompact(currentEpisode.durationSec)}
                    </>
                  )}
                </p>
              </div>
              <p className="text-sm text-[#CBD5E1] leading-relaxed max-w-3xl">
                {series.synopsis}
              </p>
            </div>
          </section>

          {/* Locked Voice Cast */}
          {characters.length > 0 && (
            <section className="border-t border-white/10 pt-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
                Voice Cast
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {characters.map((char) => (
                  <div
                    key={char.id}
                    className="bg-[#121722] border border-white/10 rounded-lg px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F1F5F9] truncate">{char.name}</p>
                      <p className="text-xs text-[#94A3B8] truncate">{char.voiceActorName}</p>
                    </div>
                    {char.hindiLocked && char.englishLocked && (
                      <Lock className="w-3.5 h-3.5 text-[#22C55E] shrink-0" aria-label="Voice locked across episodes" />
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Playlist Rail (Crunchyroll / AniWatch style) */}
        <aside className="xl:col-span-3 bg-[#121722] border border-white/10 rounded-xl overflow-hidden xl:sticky xl:top-20">
          <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">
              Episodes
            </h2>
            <span className="text-xs font-mono text-[#94A3B8] tabular-nums">
              {episodes.length}/{series.totalEpisodes}
            </span>
          </div>

          {episodes.length === 0 ? (
            <p className="p-4 text-xs text-[#94A3B8] leading-relaxed">
              No episodes published yet for this series.
            </p>
          ) : (
            <div className="divide-y divide-white/8 max-h-[600px] overflow-y-auto">
              {episodes.map((ep) => {
                const selected = ep.id === currentEpisode?.id;
                const hasHindi = isSafeMediaUrl(ep.hindiVideoUrl);
                const hasEnglish = isSafeMediaUrl(ep.englishVideoUrl);
                const hasOrig = isSafeMediaUrl(ep.videoUrl);
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => goToEpisode(ep)}
                    className={`w-full text-left px-3.5 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                      selected ? 'bg-[#1D2638]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="relative w-16 aspect-video rounded overflow-hidden bg-[#0B0E14] shrink-0 border border-white/10 flex items-center justify-center">
                      {ep.thumbnailUrl || series.backdropUrl || series.posterUrl ? (
                        <PosterArtwork
                          src={ep.thumbnailUrl || series.backdropUrl || series.posterUrl}
                          alt=""
                          title={`${ep.number}`}
                          className="w-full h-full object-center"
                        />
                      ) : null}
                      {selected && (
                        <span className="absolute inset-0 bg-black/50 flex items-center justify-center">
                          <Play className="w-3.5 h-3.5 fill-current text-[#E85D3F]" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[#F1F5F9] leading-snug line-clamp-2">
                        <span className="font-mono text-[#E85D3F] mr-1">{ep.number}.</span>
                        {ep.title}
                      </p>
                      <p className="text-[11px] font-mono text-[#94A3B8] mt-1 tabular-nums">
                        {[
                          hasHindi ? 'HI' : '',
                          hasEnglish ? 'EN' : '',
                          !hasHindi && !hasEnglish && hasOrig ? 'ORIG' : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Pending'}
                        <span aria-hidden="true" className="mx-1.5 text-[#475569]">·</span>
                        {formatDurationCompact(ep.durationSec)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
