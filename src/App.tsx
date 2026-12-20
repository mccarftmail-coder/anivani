import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import { isAuthorizedAdmin } from './lib/adminConfig';
import {
  ensureUserProfile,
  fetchAdminStudioData,
  fetchPublicCatalog,
  saveCharacterDoc,
  saveDialogueLineDoc,
  saveEpisodeDoc,
  saveScoutReportDoc,
  saveSeriesDoc,
  updateScoutReportQueueStatus,
  updateSeriesSeoDoc,
} from './lib/firestoreStore';
import type {
  ActiveView,
  CharacterVoice,
  DialogueLine,
  EpisodeRecord,
  PublicNavSection,
  ScoutOpportunity,
  SeriesRecord,
  SynthesizedTake,
} from './types';
import { createSlug, truncateAtWord } from './utils/dubbing';
import { Header } from './components/Header';
import { CatalogView } from './components/CatalogView';
import { WatchPlayerView } from './components/WatchPlayerView';
import { AdminPortalView } from './components/AdminPortalView';
import { AddSeriesModal } from './components/AddSeriesModal';

function parseRoute(pathname: string): { view: ActiveView; slug?: string } {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/admin' || clean.startsWith('/admin/')) {
    return { view: 'admin' };
  }
  if (clean.startsWith('/watch/')) {
    const slug = decodeURIComponent(clean.slice('/watch/'.length));
    return slug ? { view: 'watch', slug } : { view: 'home' };
  }
  return { view: 'home' };
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const initialRoute = parseRoute(window.location.pathname);
  const [activeView, setActiveView] = useState<ActiveView>(initialRoute.view);
  const [routeSlug, setRouteSlug] = useState<string | undefined>(initialRoute.slug);
  const [activeSection, setActiveSection] = useState<PublicNavSection>('all');

  const [selectedSeriesId, setSelectedSeriesId] = useState<string>('');
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | undefined>(undefined);
  const [showAddSeries, setShowAddSeries] = useState(false);

  // Zero fake catalog: everything comes from real Firestore records
  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [characters, setCharacters] = useState<CharacterVoice[]>([]);
  const [episodes, setEpisodes] = useState<EpisodeRecord[]>([]);
  const [lines, setLines] = useState<DialogueLine[]>([]);
  const [scoutReports, setScoutReports] = useState<ScoutOpportunity[]>([]);
  const [synthesizedTakes, setSynthesizedTakes] = useState<Record<string, SynthesizedTake>>({});

  const lineSaveTimerRef = useRef<number | null>(null);
  const isAdmin = Boolean(user && isAuthorizedAdmin(user.email, user.emailVerified));

  const navigate = useCallback((path: string, nextView: ActiveView, slug?: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setActiveView(nextView);
    setRouteSlug(slug);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Listen for browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRoute(window.location.pathname);
      setActiveView(parsed.view);
      setRouteSlug(parsed.slug);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Load real public catalog from Firestore (zero fake seed shows)
  useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true);
    void fetchPublicCatalog()
      .then((catalog) => {
        if (cancelled) return;
        setSeriesList(catalog.series);
        setEpisodes(catalog.episodes);
        setCharacters(catalog.characters);
        if (catalog.series.length > 0) {
          setSelectedSeriesId((prev) => prev || catalog.series[0].id);
        }
      })
      .catch(() => {
        // Keep clean empty state if catalog cannot be reached
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync Firebase Auth state & load admin studio data when admin signs in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (!nextUser) return;
      try {
        await ensureUserProfile(
          nextUser.uid,
          nextUser.displayName || 'Member',
          nextUser.email || ''
        );
        if (isAuthorizedAdmin(nextUser.email, nextUser.emailVerified)) {
          const studio = await fetchAdminStudioData(nextUser.uid);
          setSeriesList(studio.series);
          setCharacters(studio.characters);
          setEpisodes(studio.episodes);
          setLines(studio.lines);
          setScoutReports(studio.scoutReports);
          if (studio.series.length > 0) {
            setSelectedSeriesId((prev) => prev || studio.series[0].id);
          }
        }
      } catch {
        // Non-fatal auth/sync error; admin portal displays real API errors directly
      }
    });
    return () => unsubscribe();
  }, []);

  // Resolve /watch/:slug once real series list finishes loading
  useEffect(() => {
    if (activeView === 'watch' && routeSlug && seriesList.length > 0) {
      const match = seriesList.find((s) => s.slug === routeSlug);
      if (match) {
        setSelectedSeriesId(match.id);
      }
    }
  }, [activeView, routeSlug, seriesList]);

  // Dynamic document title & meta description for SEO
  useEffect(() => {
    const activeSeries =
      (routeSlug && seriesList.find((s) => s.slug === routeSlug)) ||
      seriesList.find((s) => s.id === selectedSeriesId);

    let title = 'AniVani – Watch Anime & Donghua in Hindi & English Dub';
    let desc =
      'Watch anime and donghua in Hindi and English dubs on AniVani with switchable audio tracks, subtitles, and consistent character voices.';

    if (activeView === 'admin') {
      title = 'Admin Studio – AniVani';
    } else if (activeView === 'watch' && activeSeries) {
      title = activeSeries.seoTitle || `${activeSeries.title} Hindi & English Dub | AniVani`;
      desc = activeSeries.seoDescription || activeSeries.synopsis;
    }

    document.title = title;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', desc);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', title);
  }, [activeView, routeSlug, selectedSeriesId, seriesList]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch {
      // User dismissed popup or auth failed silently
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleGoHome = () => {
    setActiveSection('all');
    navigate('/', 'home');
  };

  const handleSelectSection = (section: PublicNavSection) => {
    setActiveSection(section);
    navigate('/', 'home');
  };

  const handleWatchSeries = (seriesId: string, episodeId?: string) => {
    const target = seriesList.find((s) => s.id === seriesId);
    setSelectedSeriesId(seriesId);
    setSelectedEpisodeId(episodeId);
    navigate(target ? `/watch/${encodeURIComponent(target.slug)}` : '/', 'watch', target?.slug);
  };

  const handleCreateSeries = useCallback(
    (newSeries: SeriesRecord) => {
      setSeriesList((prev) => [newSeries, ...prev]);
      setSelectedSeriesId(newSeries.id);
      if (user && isAdmin) {
        void saveSeriesDoc(user.uid, newSeries);
      }
    },
    [user, isAdmin]
  );

  const handleSaveEpisode = useCallback(
    (ep: EpisodeRecord) => {
      setEpisodes((prev) => {
        const exists = prev.some((item) => item.id === ep.id);
        const nextAll = exists ? prev.map((item) => (item.id === ep.id ? ep : item)) : [...prev, ep];
        setSeriesList((prevSeries) =>
          prevSeries.map((s) => {
            if (s.id !== ep.seriesId) return s;
            const seriesEps = nextAll.filter((e) => e.seriesId === s.id);
            const updatedSeries = {
              ...s,
              publishedHindiCount: seriesEps.filter((e) => Boolean(e.hindiVideoUrl)).length,
              publishedEnglishCount: seriesEps.filter((e) => Boolean(e.englishVideoUrl)).length,
            };
            if (user && isAdmin) {
              void saveSeriesDoc(user.uid, updatedSeries);
            }
            return updatedSeries;
          })
        );
        return nextAll;
      });
      if (user && isAdmin) {
        void saveEpisodeDoc(user.uid, ep);
      }
    },
    [user, isAdmin]
  );

  const handleUpdateLines = useCallback(
    (episodeId: string, updatedLines: DialogueLine[]) => {
      setLines((prev) => {
        const others = prev.filter((l) => l.episodeId !== episodeId);
        return [...others, ...updatedLines];
      });
      if (user && isAdmin) {
        if (lineSaveTimerRef.current) window.clearTimeout(lineSaveTimerRef.current);
        lineSaveTimerRef.current = window.setTimeout(() => {
          updatedLines.slice(0, 20).forEach((line) => {
            void saveDialogueLineDoc(user.uid, line).catch(() => {});
          });
        }, 1200);
      }
    },
    [user, isAdmin]
  );

  const handleSaveCharacter = useCallback(
    (char: CharacterVoice) => {
      setCharacters((prev) => {
        const exists = prev.some((c) => c.id === char.id);
        return exists ? prev.map((c) => (c.id === char.id ? char : c)) : [...prev, char];
      });
      if (user && isAdmin) {
        void saveCharacterDoc(user.uid, char);
      }
    },
    [user, isAdmin]
  );

  const handleSaveSeriesSeo = useCallback(
    (seriesId: string, seoTitle: string, seoDescription: string, seoKeywords: string[]) => {
      setSeriesList((prev) =>
        prev.map((s) =>
          s.id === seriesId ? { ...s, seoTitle, seoDescription, seoKeywords } : s
        )
      );
      if (user && isAdmin) {
        void updateSeriesSeoDoc(seriesId, seoTitle, seoDescription, seoKeywords);
      }
    },
    [user, isAdmin]
  );

  const handleAddScoutReports = useCallback(
    (newReports: ScoutOpportunity[]) => {
      setScoutReports((prev) => [...newReports, ...prev]);
      if (user && isAdmin) {
        newReports.slice(0, 8).forEach((r) => {
          void saveScoutReportDoc(user.uid, r).catch(() => {});
        });
      }
    },
    [user, isAdmin]
  );

  const handleQueueOpportunity = useCallback(
    (report: ScoutOpportunity) => {
      if (!user || !isAdmin) return;
      const slug = createSlug(report.title) || `queued-${Date.now()}`;
      const newSeries: SeriesRecord = {
        id: `${slug}-${Date.now().toString(36).slice(-4)}`,
        ownerId: user.uid,
        title: report.title,
        slug,
        mediaType: report.mediaType,
        originCountry: report.originCountry,
        releaseYear: 2026,
        synopsis: `${report.title} — ${report.searchDemandNote}`,
        posterUrl: '',
        genres: [report.mediaType === 'donghua' ? 'Donghua' : 'Anime'],
        targetLanguages: ['hindi', 'english'],
        status: 'queued',
        totalEpisodes: 12,
        publishedHindiCount: 0,
        publishedEnglishCount: 0,
        demandNote: report.searchDemandNote,
        officialHindiStatus: report.officialHindiDub ? 'Available' : 'No official Hindi dub',
        officialEnglishStatus: report.officialEnglishDub ? 'Available' : 'No official English dub',
        seoTitle:
          `${report.title} Hindi & English Dub – Watch`.length <= 60
            ? `${report.title} Hindi & English Dub – Watch`
            : truncateAtWord(`${report.title} Hindi & English Dub`, 60),
        seoDescription: truncateAtWord(
          `Watch ${report.title} in Hindi and English dubbed audio with subtitles on AniVani.`,
          158
        ),
        seoKeywords: [
          `${report.title.toLowerCase()} hindi dub`,
          `${report.title.toLowerCase()} english dub`,
          `${report.mediaType} in hindi`,
          'anivani',
        ],
      };

      const ep1: EpisodeRecord = {
        id: `ep-${newSeries.id.slice(0, 6)}-1`,
        ownerId: user.uid,
        seriesId: newSeries.id,
        number: 1,
        title: 'Episode 1',
        durationSec: 1440,
        sourceLabel: 'Awaiting authorized video upload',
        sourceType: 'upload',
        stage: 'queued',
        hindiProgress: 0,
        englishProgress: 0,
        lipSyncScore: 0,
        lineCount: 0,
        seoTitle: `${report.title} Episode 1 Hindi & English Dub`.slice(0, 60),
        seoDescription: `Watch ${report.title} Episode 1 in Hindi and English dub on AniVani.`.slice(0, 158),
      };

      setScoutReports((prev) =>
        prev.map((r) => (r.id === report.id ? { ...r, addedToQueue: true } : r))
      );
      setSeriesList((prev) => [newSeries, ...prev]);
      setEpisodes((prev) => [...prev, ep1]);
      setSelectedSeriesId(newSeries.id);
      setSelectedEpisodeId(ep1.id);

      void saveSeriesDoc(user.uid, newSeries).then(() => saveEpisodeDoc(user.uid, ep1)).catch(() => {});
      void updateScoutReportQueueStatus(report.id, true).catch(() => {});
    },
    [user, isAdmin]
  );

  const handleSaveTake = useCallback((take: SynthesizedTake) => {
    setSynthesizedTakes((prev) => ({ ...prev, [take.key]: take }));
  }, []);

  // Standalone protected /admin portal
  if (activeView === 'admin') {
    return (
      <>
        <AdminPortalView
          user={user}
          authLoading={authLoading}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onBackToSite={handleGoHome}
          seriesList={seriesList}
          selectedSeriesId={selectedSeriesId}
          selectedEpisodeId={selectedEpisodeId}
          onSelectSeries={setSelectedSeriesId}
          episodes={episodes}
          lines={lines}
          characters={characters}
          scoutReports={scoutReports}
          synthesizedTakes={synthesizedTakes}
          onOpenAddSeries={() => setShowAddSeries(true)}
          onSaveEpisode={handleSaveEpisode}
          onUpdateLines={handleUpdateLines}
          onSaveCharacter={handleSaveCharacter}
          onSaveSeriesSeo={handleSaveSeriesSeo}
          onAddScoutReports={handleAddScoutReports}
          onQueueOpportunity={handleQueueOpportunity}
          onSaveTake={handleSaveTake}
        />
        <AddSeriesModal
          open={showAddSeries}
          onClose={() => setShowAddSeries(false)}
          onCreate={handleCreateSeries}
          ownerId={user?.uid || ''}
        />
      </>
    );
  }

  const currentSeries =
    (routeSlug && seriesList.find((s) => s.slug === routeSlug)) ||
    seriesList.find((s) => s.id === selectedSeriesId);

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0E14] text-[#F1F5F9]">
      <Header
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        onGoHome={handleGoHome}
        user={user}
        authLoading={authLoading}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      <main className="flex-1">
        {activeView === 'watch' && currentSeries ? (
          <WatchPlayerView
            series={currentSeries}
            episodes={episodes
              .filter((e) => e.seriesId === currentSeries.id)
              .sort((a, b) => a.number - b.number)}
            characters={characters.filter((c) => c.seriesId === currentSeries.id)}
            initialEpisodeId={selectedEpisodeId}
            isAdmin={isAdmin}
            onBack={handleGoHome}
            onOpenStudio={(seriesId, epId) => {
              setSelectedSeriesId(seriesId);
              setSelectedEpisodeId(epId);
              navigate('/admin', 'admin');
            }}
            onOpenSeo={(seriesId) => {
              setSelectedSeriesId(seriesId);
              navigate('/admin', 'admin');
            }}
          />
        ) : (
          <CatalogView
            seriesList={seriesList}
            episodes={episodes}
            activeSection={activeSection}
            onChangeSection={setActiveSection}
            onWatchSeries={handleWatchSeries}
            loading={catalogLoading}
          />
        )}
      </main>

      <footer className="border-t border-white/10 bg-[#0B0E14]">
        <div className="max-w-[1380px] mx-auto px-5 md:px-8 py-8 space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <span className="font-display text-base font-bold tracking-tight text-[#F1F5F9]">
              Ani<span className="text-[#E85D3F]">Vani</span>
            </span>
            <nav aria-label="Footer navigation" className="flex items-center gap-6 text-xs text-[#94A3B8]">
              <button
                type="button"
                onClick={() => handleSelectSection('all')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => handleSelectSection('anime')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Anime
              </button>
              <button
                type="button"
                onClick={() => handleSelectSection('donghua')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Donghua
              </button>
              <button
                type="button"
                onClick={() => handleSelectSection('hindi')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Hindi Dub
              </button>
              <button
                type="button"
                onClick={() => handleSelectSection('english')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                English Dub
              </button>
            </nav>
          </div>
          <p className="text-xs text-[#64748B] text-center sm:text-left border-t border-white/6 pt-4">
            AniVani dubbings are not official dubbings — they are fan-made dubbings created using AI.
          </p>
        </div>
      </footer>
    </div>
  );
}
