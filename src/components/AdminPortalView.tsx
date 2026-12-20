import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  Loader2,
  Lock,
  Play,
  Plus,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AdminTab,
  CharacterVoice,
  DialogueLine,
  EpisodeRecord,
  MediaType,
  SchedulerState,
  ScoutOpportunity,
  SeriesRecord,
  SynthesizedTake,
} from '../types';
import { isAuthorizedAdmin } from '../lib/adminConfig';
import { adminFetch } from '../lib/adminApi';
import { ScoutView } from './ScoutView';
import { StudioView } from './StudioView';
import { VoicesView } from './VoicesView';
import { SeoView } from './SeoView';

interface AdminPortalViewProps {
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onBackToSite: () => void;
  seriesList: SeriesRecord[];
  selectedSeriesId: string;
  selectedEpisodeId?: string;
  onSelectSeries: (id: string) => void;
  episodes: EpisodeRecord[];
  lines: DialogueLine[];
  characters: CharacterVoice[];
  scoutReports: ScoutOpportunity[];
  synthesizedTakes: Record<string, SynthesizedTake>;
  onOpenAddSeries: () => void;
  onSaveEpisode: (ep: EpisodeRecord) => void;
  onUpdateLines: (episodeId: string, updatedLines: DialogueLine[]) => void;
  onSaveCharacter: (char: CharacterVoice) => void;
  onSaveSeriesSeo: (
    seriesId: string,
    seoTitle: string,
    seoDescription: string,
    seoKeywords: string[]
  ) => void;
  onAddScoutReports: (reports: ScoutOpportunity[]) => void;
  onQueueOpportunity: (report: ScoutOpportunity) => void;
  onSaveTake: (take: SynthesizedTake) => void;
}

const ADMIN_TABS: Array<{ id: AdminTab; label: string }> = [
  { id: 'daily', label: 'Daily Runner' },
  { id: 'scout', label: 'Scout' },
  { id: 'studio', label: 'Studio' },
  { id: 'voices', label: 'Voices' },
  { id: 'seo', label: 'SEO' },
];

export function AdminPortalView({
  user,
  authLoading,
  onSignIn,
  onSignOut,
  onBackToSite,
  seriesList,
  selectedSeriesId,
  selectedEpisodeId,
  onSelectSeries,
  episodes,
  lines,
  characters,
  scoutReports,
  synthesizedTakes,
  onOpenAddSeries,
  onSaveEpisode,
  onUpdateLines,
  onSaveCharacter,
  onSaveSeriesSeo,
  onAddScoutReports,
  onQueueOpportunity,
  onSaveTake,
}: AdminPortalViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('daily');
  const [scheduler, setScheduler] = useState<SchedulerState | null>(null);
  const [schedLoading, setSchedLoading] = useState(false);
  const [schedSaving, setSchedSaving] = useState(false);
  const [runningNow, setRunningNow] = useState(false);
  const [schedMsg, setSchedMsg] = useState('');
  const [schedErr, setSchedErr] = useState('');

  const isAdmin = Boolean(user && isAuthorizedAdmin(user.email, user.emailVerified));

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    setSchedLoading(true);
    setSchedErr('');
    void adminFetch('/api/admin/scheduler')
      .then(async (resp) => {
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Could not load backend scheduler.');
        if (!cancelled) {
          setScheduler(data as SchedulerState);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSchedErr(err instanceof Error ? err.message : 'Scheduler fetch failed.');
        }
      })
      .finally(() => {
        if (!cancelled) setSchedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!scheduler) return;
    setSchedSaving(true);
    setSchedErr('');
    setSchedMsg('');
    try {
      const resp = await adminFetch('/api/admin/scheduler/config', {
        method: 'POST',
        body: JSON.stringify({
          enabled: scheduler.enabled,
          intervalHours: scheduler.intervalHours,
          mediaType: scheduler.mediaType,
          region: scheduler.region,
          focusQuery: scheduler.focusQuery,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to save schedule.');
      setScheduler(data as SchedulerState);
      setSchedMsg('Daily backend scheduler configuration saved.');
    } catch (err) {
      setSchedErr(err instanceof Error ? err.message : 'Could not save config.');
    } finally {
      setSchedSaving(false);
    }
  };

  const handleRunNow = async () => {
    setRunningNow(true);
    setSchedErr('');
    setSchedMsg('');
    try {
      const resp = await adminFetch('/api/admin/scheduler/run-now', {
        method: 'POST',
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Manual backend run failed.');
      if (data.state) {
        setScheduler(data.state as SchedulerState);
      }
      if (data.run?.status === 'failed') {
        setSchedErr(`Run finished with error: ${data.run.error || 'Unknown error'}`);
      } else {
        setSchedMsg(
          `Completed live scout scan: discovered ${data.run?.discoveredCount || 0} undubbed series.`
        );
      }
    } catch (err) {
      setSchedErr(err instanceof Error ? err.message : 'Could not run backend job.');
    } finally {
      setRunningNow(false);
    }
  };

  // 1. Auth Loading Gate
  if (authLoading) {
    return (
      <main className="min-h-screen bg-[#0B0E14] text-[#F1F5F9] flex items-center justify-center px-6">
        <Loader2 className="w-6 h-6 animate-spin text-[#E85D3F]" aria-label="Checking admin access" />
      </main>
    );
  }

  // 2. Unauthenticated Admin Gate
  if (!user) {
    return (
      <main className="min-h-screen bg-[#0B0E14] text-[#F1F5F9] flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-[#121722] border border-white/12 rounded-xl p-8 text-center">
          <div className="w-11 h-11 rounded-full bg-[#1C2434] border border-white/12 flex items-center justify-center mx-auto mb-5">
            <Lock className="w-5 h-5 text-[#E85D3F]" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold text-white mb-2">
            AniVani Admin Studio
          </h1>
          <p className="text-sm text-[#94A3B8] leading-relaxed mb-6">
            This backend studio is restricted to verified administrators. Sign in with your admin Google account to manage daily scouting, dubbing, locked voice casts, and SEO.
          </p>
          <div className="space-y-3">
            <button
              type="button"
              onClick={onSignIn}
              className="w-full px-4 py-2.5 text-sm font-medium bg-[#E85D3F] hover:bg-[#D44D30] text-white rounded-lg transition-colors cursor-pointer"
            >
              Sign In with Google
            </button>
            <button
              type="button"
              onClick={onBackToSite}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to AniVani
            </button>
          </div>
        </div>
      </main>
    );
  }

  // 3. Authenticated Non-Admin Denied Screen
  if (!isAdmin) {
    return (
      <main className="min-h-screen bg-[#0B0E14] text-[#F1F5F9] flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-[#121722] border border-white/12 rounded-xl p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-white mb-2">
            Access Denied
          </h1>
          <p className="text-sm text-[#94A3B8] leading-relaxed mb-6">
            The account <span className="text-[#E2E8F0] font-medium">{user.email}</span> does not have admin permission for AniVani Studio.
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onBackToSite}
              className="px-4 py-2 text-xs font-medium bg-[#181F2C] hover:bg-[#222B3C] text-white border border-white/12 rounded-lg cursor-pointer"
            >
              Back to Site
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </main>
    );
  }

  // 4. Verified Admin Workspace
  const activeUid = user.uid;

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0E14] text-[#F1F5F9]">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0E14]/94 backdrop-blur-md">
        <div className="max-w-[1380px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-6">
          <div className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            Ani<span className="text-[#E85D3F]">Vani</span> Admin
          </div>

          <nav aria-label="Admin navigation" className="hidden md:flex items-center gap-6 text-sm font-medium">
            {ADMIN_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'text-white' : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-[#E85D3F]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToSite}
              className="px-3.5 py-2 text-xs font-medium bg-[#181F2C] hover:bg-[#222B3C] text-[#F1F5F9] border border-white/12 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              View Site
            </button>
          </div>
        </div>
        {/* Mobile tabs */}
        <nav aria-label="Mobile admin navigation" className="md:hidden border-t border-white/10 px-4 py-2 flex items-center gap-2 overflow-x-auto">
          {ADMIN_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id ? 'bg-[#222B3C] text-white' : 'text-[#94A3B8]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex-1">
        {activeTab === 'daily' && (
          <div className="max-w-[1380px] mx-auto px-5 md:px-8 py-10 pb-16 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
              <div>
                <h1 className="font-display text-3xl font-bold text-white">
                  Daily Backend Studio
                </h1>
                <p className="text-sm text-[#94A3B8] mt-1.5">
                  Real server-side scheduler that scans trending undubbed anime and donghua automatically and logs actual run history.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenAddSeries}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#181F2C] hover:bg-[#222B3C] text-[#F1F5F9] border border-white/12 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Series
                </button>
                <button
                  type="button"
                  disabled={runningNow || schedLoading}
                  onClick={() => void handleRunNow()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#E85D3F] hover:bg-[#D44D30] disabled:opacity-60 text-white rounded-lg cursor-pointer"
                >
                  {runningNow ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  )}
                  Run Daily Scout Now
                </button>
              </div>
            </div>

            {schedMsg && (
              <p className="text-xs text-[#BBF7D0] bg-[#16A34A]/12 border border-[#22C55E]/25 rounded-lg px-4 py-2.5">
                {schedMsg}
              </p>
            )}
            {schedErr && (
              <p role="alert" className="text-xs text-[#FCA5A5] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-lg px-4 py-2.5">
                {schedErr}
              </p>
            )}

            {schedLoading || !scheduler ? (
              <div className="py-12 text-center text-sm text-[#94A3B8]">
                Loading real backend scheduler state…
              </div>
            ) : (
              <>
                <form
                  onSubmit={handleSaveConfig}
                  className="bg-[#121722] border border-white/10 rounded-xl p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-4">
                    <div className="flex items-center gap-3">
                      <input
                        id="sched-enabled"
                        type="checkbox"
                        checked={scheduler.enabled}
                        onChange={(e) =>
                          setScheduler({ ...scheduler, enabled: e.target.checked })
                        }
                        className="w-4 h-4 accent-[#E85D3F]"
                      />
                      <label htmlFor="sched-enabled" className="text-sm font-medium text-white">
                        Enable automated backend daily scouting
                      </label>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#CBD5E1] tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                      {scheduler.nextRunAt
                        ? `Next check: ${new Date(scheduler.nextRunAt).toLocaleString()}`
                        : 'Scheduler paused'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                    <div className="md:col-span-2">
                      <label htmlFor="sched-interval" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                        Cadence
                      </label>
                      <select
                        id="sched-interval"
                        value={scheduler.intervalHours}
                        onChange={(e) =>
                          setScheduler({ ...scheduler, intervalHours: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
                      >
                        <option value={12}>Every 12 hours</option>
                        <option value={24}>Daily (24 hours)</option>
                        <option value={48}>Every 2 days</option>
                        <option value={168}>Weekly</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label htmlFor="sched-type" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                        Format
                      </label>
                      <select
                        id="sched-type"
                        value={scheduler.mediaType}
                        onChange={(e) =>
                          setScheduler({ ...scheduler, mediaType: e.target.value as 'all' | MediaType })
                        }
                        className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
                      >
                        <option value="all">Anime & Donghua</option>
                        <option value="anime">Anime only</option>
                        <option value="donghua">Donghua only</option>
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <label htmlFor="sched-region" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                        Target Region
                      </label>
                      <input
                        id="sched-region"
                        type="text"
                        value={scheduler.region}
                        onChange={(e) => setScheduler({ ...scheduler, region: e.target.value })}
                        className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label htmlFor="sched-focus" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                        Focus Query (optional)
                      </label>
                      <input
                        id="sched-focus"
                        type="text"
                        value={scheduler.focusQuery}
                        onChange={(e) => setScheduler({ ...scheduler, focusQuery: e.target.value })}
                        placeholder="e.g., 2026 donghua Hindi dub"
                        className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] placeholder-[#64748B]"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <button
                        type="submit"
                        disabled={schedSaving}
                        className="w-full px-4 py-2 text-sm font-medium bg-[#181F2C] hover:bg-[#222B3C] text-white border border-white/12 rounded-lg cursor-pointer"
                      >
                        {schedSaving ? 'Saving…' : 'Save Schedule'}
                      </button>
                    </div>
                  </div>
                </form>

                {/* Latest Discovered Opportunities from Backend Runs */}
                {scheduler.latestOpportunities.length > 0 && (
                  <section className="bg-[#121722] border border-white/10 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                      <h2 className="font-display text-base font-semibold text-white">
                        Discovered by Automated Runs
                      </h2>
                      <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                        {scheduler.latestOpportunities.length} items
                      </span>
                    </div>
                    <div className="divide-y divide-white/8">
                      {scheduler.latestOpportunities.map((item) => (
                        <div key={item.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
                          <div className="min-w-0 max-w-2xl">
                            <p className="text-sm font-medium text-[#F1F5F9]">{item.title}</p>
                            <p className="text-xs text-[#94A3B8] mt-0.5">
                              {item.searchDemandNote}
                              {item.sourceUrl && (
                                <a
                                  href={item.sourceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 ml-2 text-[#E85D3F] hover:underline"
                                >
                                  Source <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                </a>
                              )}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onQueueOpportunity(item)}
                            className="px-3 py-1.5 text-xs font-medium bg-[#181F2C] hover:bg-[#E85D3F] text-white border border-white/12 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            Add to Queue
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Real Run History Table */}
                <section className="bg-[#121722] border border-white/10 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-white">
                      Scheduler Execution Log
                    </h2>
                    <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                      {scheduler.history.length} runs
                    </span>
                  </div>
                  {scheduler.history.length === 0 ? (
                    <p className="p-6 text-sm text-[#94A3B8]">
                      No automated runs recorded yet. Click “Run Daily Scout Now” to execute a real backend scan immediately, or wait for the scheduled daily run.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/10 text-xs font-medium text-[#94A3B8]">
                            <th className="py-3 px-5">Completed At</th>
                            <th className="py-3 px-4">Trigger</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-5">Result</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/8 text-sm">
                          {scheduler.history.map((run) => (
                            <tr key={run.id}>
                              <td className="py-3 px-5 font-mono text-xs text-[#CBD5E1] tabular-nums whitespace-nowrap">
                                {new Date(run.finishedAt).toLocaleString()}
                              </td>
                              <td className="py-3 px-4 text-xs capitalize text-[#CBD5E1]">{run.trigger}</td>
                              <td className="py-3 px-4 text-xs">
                                <span className={run.status === 'completed' ? 'text-[#22C55E]' : 'text-[#EF4444]'}>
                                  {run.status === 'completed' ? 'Completed' : 'Failed'}
                                </span>
                              </td>
                              <td className="py-3 px-5 text-xs text-[#CBD5E1]">
                                {run.status === 'completed'
                                  ? `${run.discoveredCount} titles: ${run.titles.slice(0, 4).join(', ')}`
                                  : run.error || 'Run failed'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        )}

        {activeTab === 'scout' && (
          <ScoutView
            reports={scoutReports}
            onAddReports={onAddScoutReports}
            onQueueOpportunity={onQueueOpportunity}
            ownerId={activeUid}
          />
        )}

        {activeTab === 'studio' && (
          <StudioView
            seriesList={seriesList}
            selectedSeriesId={selectedSeriesId}
            selectedEpisodeId={selectedEpisodeId}
            onSelectSeries={onSelectSeries}
            episodes={episodes}
            lines={lines}
            characters={characters}
            synthesizedTakes={synthesizedTakes}
            ownerId={activeUid}
            onSaveEpisode={onSaveEpisode}
            onUpdateLines={onUpdateLines}
            onSaveTake={onSaveTake}
          />
        )}

        {activeTab === 'voices' && (
          <VoicesView
            seriesList={seriesList}
            characters={characters}
            ownerId={activeUid}
            onSaveCharacter={onSaveCharacter}
          />
        )}

        {activeTab === 'seo' && (
          <SeoView
            seriesList={seriesList}
            selectedSeriesId={selectedSeriesId}
            onSelectSeries={onSelectSeries}
            episodes={episodes}
            onSaveSeriesSeo={onSaveSeriesSeo}
          />
        )}
      </main>
    </div>
  );
}
