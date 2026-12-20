import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Play, Search } from 'lucide-react';
import type { EpisodeRecord, PublicNavSection, SeriesRecord } from '../types';
import { formatDurationCompact } from '../utils/dubbing';
import { isSafeMediaUrl } from '../utils/videoPlayer';
import { PosterArtwork } from './PosterArtwork';

const SITE_HERO_ART = '/src/assets/images/hero_anime_studio_1797742450667.jpg';

interface CatalogViewProps {
  seriesList: SeriesRecord[];
  episodes: EpisodeRecord[];
  activeSection: PublicNavSection;
  onChangeSection: (section: PublicNavSection) => void;
  onWatchSeries: (seriesId: string, episodeId?: string) => void;
  loading?: boolean;
}

export function CatalogView({
  seriesList,
  episodes,
  activeSection,
  onChangeSection,
  onWatchSeries,
  loading = false,
}: CatalogViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [heroIndex, setHeroIndex] = useState(0);

  const spotlightItems = useMemo(() => {
    const sorted = [...seriesList].sort(
      (a, b) =>
        (b.backdropUrl ? 10 : 0) +
        b.publishedHindiCount +
        b.publishedEnglishCount -
        ((a.backdropUrl ? 10 : 0) + a.publishedHindiCount + a.publishedEnglishCount)
    );
    return sorted.slice(0, 5);
  }, [seriesList]);

  useEffect(() => {
    if (spotlightItems.length <= 1) return;
    const timer = window.setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % spotlightItems.length);
    }, 7500);
    return () => window.clearInterval(timer);
  }, [spotlightItems.length]);

  const featured = spotlightItems[heroIndex % Math.max(spotlightItems.length, 1)];

  const latestReleases = useMemo(() => {
    return episodes
      .filter(
        (ep) =>
          isSafeMediaUrl(ep.hindiVideoUrl) ||
          isSafeMediaUrl(ep.englishVideoUrl) ||
          isSafeMediaUrl(ep.videoUrl) ||
          ['published', 'english_dubbed', 'hindi_dubbed'].includes(ep.stage)
      )
      .slice(0, 8)
      .map((ep) => ({
        episode: ep,
        series: seriesList.find((s) => s.id === ep.seriesId),
      }))
      .filter((item): item is { episode: EpisodeRecord; series: SeriesRecord } =>
        Boolean(item.series)
      );
  }, [episodes, seriesList]);

  const filteredSeries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return seriesList.filter((item) => {
      if (activeSection === 'anime' && item.mediaType !== 'anime') return false;
      if (activeSection === 'donghua' && item.mediaType !== 'donghua') return false;
      if (activeSection === 'hindi' && item.publishedHindiCount === 0) return false;
      if (activeSection === 'english' && item.publishedEnglishCount === 0) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.genres.some((g) => g.toLowerCase().includes(q)) ||
        item.originCountry.toLowerCase().includes(q)
      );
    });
  }, [seriesList, activeSection, searchQuery]);

  const sectionHeading =
    activeSection === 'anime'
      ? 'Anime'
      : activeSection === 'donghua'
        ? 'Donghua'
        : activeSection === 'hindi'
          ? 'Hindi Dubbed'
          : activeSection === 'english'
            ? 'English Dubbed'
            : 'All Series';

  return (
    <div className="pb-16">
      {/* Full-bleed Anime Streaming Hero */}
      {featured ? (
        <section className="relative overflow-hidden border-b border-white/10 min-h-[460px] md:min-h-[540px] flex items-end">
          <div className="absolute inset-0">
            <PosterArtwork
              src={featured.backdropUrl || featured.posterUrl || SITE_HERO_ART}
              alt={`${featured.title} key visual`}
              title={featured.title}
              className="w-full h-full object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/60 to-[#0B0E14]/25" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0B0E14]/94 via-[#0B0E14]/58 to-transparent" />
          </div>

          <div className="relative w-full max-w-[1380px] mx-auto px-5 md:px-8 pt-24 pb-12 md:pb-16 flex flex-col md:flex-row md:items-end justify-between gap-8">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#E2E8F0] mb-3">
                {featured.mediaType === 'donghua' ? 'Donghua' : 'Anime'}
                {featured.genres.length > 0 && (
                  <>
                    <span aria-hidden="true" className="mx-2 text-[#64748B]">·</span>
                    {featured.genres.slice(0, 2).join(', ')}
                  </>
                )}
                <span aria-hidden="true" className="mx-2 text-[#64748B]">·</span>
                Hindi & English
                <span aria-hidden="true" className="mx-2 text-[#64748B]">·</span>
                {featured.releaseYear}
              </p>

              <h1 className="font-display text-4xl sm:text-5xl md:text-[3.75rem] font-bold tracking-tight text-white leading-[1.04] mb-4">
                {featured.title}
              </h1>

              <p className="text-[15px] md:text-base text-[#CBD5E1] leading-relaxed max-w-xl mb-7 line-clamp-3">
                {featured.synopsis}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onWatchSeries(featured.id)}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#E85D3F] hover:bg-[#D44D30] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  Watch Now
                </button>
                <button
                  type="button"
                  onClick={() => onWatchSeries(featured.id)}
                  className="px-5 py-3 text-sm font-medium bg-[#181F2C]/85 hover:bg-[#222B3C] text-[#F1F5F9] border border-white/14 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Episodes ({episodes.filter((e) => e.seriesId === featured.id).length})
                </button>
              </div>
            </div>

            {spotlightItems.length > 1 && (
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setHeroIndex((prev) => (prev - 1 + spotlightItems.length) % spotlightItems.length)
                  }
                  aria-label="Previous featured series"
                  className="p-2 rounded-lg bg-[#0B0E14]/75 hover:bg-[#1C2434] text-[#F1F5F9] border border-white/14 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-1.5" role="tablist" aria-label="Featured titles">
                  {spotlightItems.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={idx === heroIndex}
                      aria-label={`Show ${item.title}`}
                      onClick={() => setHeroIndex(idx)}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        idx === heroIndex ? 'w-6 bg-[#E85D3F]' : 'w-2 bg-white/30 hover:bg-white/55'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setHeroIndex((prev) => (prev + 1) % spotlightItems.length)}
                  aria-label="Next featured series"
                  className="p-2 rounded-lg bg-[#0B0E14]/75 hover:bg-[#1C2434] text-[#F1F5F9] border border-white/14 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </section>
      ) : (
        /* Clean Atmospheric Storefront Hero when catalog has no fake/placeholder titles */
        <section className="relative overflow-hidden border-b border-white/10 min-h-[420px] md:min-h-[480px] flex items-end">
          <div className="absolute inset-0">
            <img
              src={SITE_HERO_ART}
              alt=""
              className="w-full h-full object-cover object-center"
              aria-hidden="true"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/70 to-[#0B0E14]/35" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0B0E14]/94 via-[#0B0E14]/65 to-transparent" />
          </div>
          <div className="relative w-full max-w-[1380px] mx-auto px-5 md:px-8 pt-24 pb-14">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#E2E8F0] mb-3">
                Anime & Donghua Streaming
                <span aria-hidden="true" className="mx-2 text-[#64748B]">·</span>
                Hindi & English Dubs
              </p>
              <h1 className="font-display text-4xl sm:text-5xl md:text-[3.5rem] font-bold tracking-tight text-white leading-[1.06] mb-4">
                AniVani
              </h1>
              <p className="text-base text-[#CBD5E1] leading-relaxed max-w-xl">
                Watch full anime and donghua episodes with switchable Hindi and English dub audio tracks, subtitles, and consistent character voices.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Latest Episodes Shelf */}
      {latestReleases.length > 0 && (
        <section className="max-w-[1380px] mx-auto px-5 md:px-8 pt-12">
          <div className="flex items-end justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-white">
                Latest Episodes
              </h2>
              <p className="text-sm text-[#94A3B8] mt-1">
                Newest uploads ready to stream in Hindi and English.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {latestReleases.map(({ episode, series }) => {
              const hasHi = isSafeMediaUrl(episode.hindiVideoUrl);
              const hasEn = isSafeMediaUrl(episode.englishVideoUrl);
              return (
                <button
                  key={episode.id}
                  type="button"
                  onClick={() => onWatchSeries(series.id, episode.id)}
                  className="group text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E85D3F] rounded-xl"
                >
                  <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#121722] border border-white/10 mb-2.5">
                    <PosterArtwork
                      src={episode.thumbnailUrl || series.backdropUrl || series.posterUrl}
                      alt={`${series.title} Episode ${episode.number}`}
                      title={series.title}
                      className="w-full h-full object-center transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14]/88 via-transparent to-transparent" />
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/30">
                      <span className="w-11 h-11 rounded-full bg-[#E85D3F] text-white flex items-center justify-center">
                        <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                      </span>
                    </div>
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] font-mono text-[#E2E8F0] tabular-nums">
                      <span>EP {episode.number}</span>
                      <span>
                        {[hasHi ? 'HI' : '', hasEn ? 'EN' : ''].filter(Boolean).join(' · ') ||
                          formatDurationCompact(episode.durationSec)}
                      </span>
                    </div>
                  </div>
                  <h3 className="font-display text-sm font-semibold text-[#F1F5F9] group-hover:text-white truncate">
                    {series.title}
                  </h3>
                  <p className="text-xs text-[#94A3B8] mt-0.5 truncate">
                    Ep {episode.number} · {episode.title}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Catalog Grid */}
      <section id="library" className="max-w-[1380px] mx-auto px-5 md:px-8 pt-14">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-semibold text-white">
              {sectionHeading}
            </h2>
            <p className="text-sm text-[#94A3B8] mt-1">
              Real published releases from the AniVani catalog.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Filter library"
              className="inline-flex items-center gap-1 p-1 bg-[#121722] border border-white/10 rounded-lg"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'anime', label: 'Anime' },
                  { id: 'donghua', label: 'Donghua' },
                  { id: 'hindi', label: 'Hindi' },
                  { id: 'english', label: 'English' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeSection(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeSection === tab.id
                      ? 'bg-[#222B3C] text-white'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search
                className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="library-search" className="sr-only">
                Search anime or donghua
              </label>
              <input
                id="library-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or genre…"
                className="pl-9 pr-3 py-2 w-52 sm:w-64 text-sm bg-[#121722] border border-white/10 rounded-lg text-[#F1F5F9] placeholder-[#64748B] focus:border-[#E85D3F] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-[#94A3B8]">
            Loading published catalog…
          </div>
        ) : seriesList.length === 0 ? (
          <div className="py-20 text-center max-w-lg mx-auto">
            <p className="font-display text-lg font-semibold text-white mb-2">
              No series published yet
            </p>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              Once real anime or donghua series and episode video files (MP4, WebM, or HLS) are uploaded and published, they appear here automatically for streaming in Hindi and English.
            </p>
          </div>
        ) : filteredSeries.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-base font-medium text-[#E2E8F0] mb-2">
              No titles match this filter yet.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                onChangeSection('all');
              }}
              className="mt-2 px-4 py-2 text-sm font-medium bg-[#181F2C] hover:bg-[#222B3C] text-white border border-white/12 rounded-lg cursor-pointer"
            >
              Show All Series
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6 pt-8">
            {filteredSeries.map((series) => (
              <article key={series.id} className="group">
                <button
                  type="button"
                  onClick={() => onWatchSeries(series.id)}
                  className="w-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E85D3F] rounded-xl"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-[#121722] border border-white/10 mb-3">
                    <PosterArtwork
                      src={series.posterUrl}
                      alt={`${series.title} poster`}
                      title={series.title}
                      className="w-full h-full transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                      <span className="w-11 h-11 rounded-full bg-[#E85D3F] text-white flex items-center justify-center opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition-all">
                        <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                      </span>
                    </div>
                    <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0B0E14]/92 to-transparent" />
                    <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between text-[11px] font-mono text-[#E2E8F0] tabular-nums">
                      <span>HI {series.publishedHindiCount}/{series.totalEpisodes}</span>
                      <span>EN {series.publishedEnglishCount}/{series.totalEpisodes}</span>
                    </div>
                  </div>

                  <h3 className="font-display text-base font-semibold text-[#F1F5F9] group-hover:text-white leading-snug truncate">
                    {series.title}
                  </h3>
                  <p className="text-xs text-[#94A3B8] mt-1 truncate">
                    {series.mediaType === 'donghua' ? 'Donghua' : 'Anime'}
                    <span aria-hidden="true" className="mx-1.5 text-[#475569]">·</span>
                    {series.genres[0] || series.originCountry}
                    <span aria-hidden="true" className="mx-1.5 text-[#475569]">·</span>
                    {series.releaseYear}
                  </p>
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
