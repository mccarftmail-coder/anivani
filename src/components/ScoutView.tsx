import { useState, type FormEvent } from 'react';
import { ExternalLink, Loader2, Plus, Search } from 'lucide-react';
import type { MediaType, ScoutOpportunity } from '../types';
import { adminFetch } from '../lib/adminApi';

interface ScoutViewProps {
  reports: ScoutOpportunity[];
  onAddReports: (newReports: ScoutOpportunity[]) => void;
  onQueueOpportunity: (report: ScoutOpportunity) => void;
  ownerId: string;
}

export function ScoutView({
  reports,
  onAddReports,
  onQueueOpportunity,
  ownerId,
}: ScoutViewProps) {
  const [mediaFilter, setMediaFilter] = useState<'all' | MediaType>('all');
  const [region, setRegion] = useState('India & South Asia');
  const [focusQuery, setFocusQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sources, setSources] = useState<Array<{ url: string; title?: string }>>([]);

  const handleScan = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const resp = await adminFetch('/api/agents/scout', {
        method: 'POST',
        body: JSON.stringify({
          mediaType: mediaFilter,
          region: region.trim() || 'India & South Asia',
          query: focusQuery.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Demand scan failed.');
      }

      const incoming: ScoutOpportunity[] = (data.opportunities || []).map(
        (item: Partial<ScoutOpportunity>, idx: number) => ({
          id: `scout-${Date.now().toString(36)}-${idx}`,
          ownerId,
          title: item.title || 'Untitled Series',
          mediaType: item.mediaType === 'donghua' ? 'donghua' : 'anime',
          originCountry: item.originCountry || (item.mediaType === 'donghua' ? 'China' : 'Japan'),
          demandRegion: item.demandRegion || region,
          searchDemandNote: item.searchDemandNote || '',
          officialHindiDub: Boolean(item.officialHindiDub),
          officialEnglishDub: Boolean(item.officialEnglishDub),
          suggestedPriority:
            item.suggestedPriority === 'high' || item.suggestedPriority === 'watch'
              ? item.suggestedPriority
              : 'medium',
          sourceUrl: item.sourceUrl,
          sourceTitle: item.sourceTitle,
          addedToQueue: false,
        })
      );

      setSources(Array.isArray(data.sources) ? data.sources : []);
      if (incoming.length > 0) {
        onAddReports(incoming);
      } else {
        setError('No new undubbed opportunities returned for that query. Try broadening your search.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-[1380px] mx-auto px-5 md:px-8 py-10 pb-16 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-bold text-white">
            Demand Scout
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1.5 leading-relaxed">
            Searches live web demand to find popular anime and donghua viewers want in Hindi or English dubs when official audio is missing or incomplete.
          </p>
        </div>
      </div>

      {/* Scout Query Bar */}
      <form
        onSubmit={handleScan}
        className="bg-[#121722] border border-white/10 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
      >
        <div className="md:col-span-2">
          <label htmlFor="scout-type" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
            Format
          </label>
          <select
            id="scout-type"
            value={mediaFilter}
            onChange={(e) => setMediaFilter(e.target.value as 'all' | MediaType)}
            className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] focus:border-[#E85D3F] focus:outline-none"
          >
            <option value="all">Anime & Donghua</option>
            <option value="anime">Anime only</option>
            <option value="donghua">Donghua only</option>
          </select>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="scout-region" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
            Target Audience
          </label>
          <input
            id="scout-region"
            type="text"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] focus:border-[#E85D3F] focus:outline-none"
          />
        </div>

        <div className="md:col-span-4">
          <label htmlFor="scout-query" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
            Optional Genre or Title Focus
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              id="scout-query"
              type="text"
              value={focusQuery}
              onChange={(e) => setFocusQuery(e.target.value)}
              placeholder="e.g., cultivation donghua 2025, dark fantasy…"
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] placeholder-[#64748B] focus:border-[#E85D3F] focus:outline-none"
            />
          </div>
        </div>

        <div className="md:col-span-3">
          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-[#E85D3F] hover:bg-[#D44D30] disabled:opacity-60 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Scanning Web…
              </>
            ) : (
              'Scan Trending Gaps'
            )}
          </button>
        </div>
      </form>

      {error && (
        <p role="alert" className="text-sm text-[#FCA5A5] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      {/* Results Table */}
      <section className="bg-[#121722] border border-white/10 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            High-Demand Dub Opportunities
          </h2>
          <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
            {reports.length} tracked
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Title</th>
                <th className="py-3 px-4">Official Hindi</th>
                <th className="py-3 px-4">Official English</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Demand Signal</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8 text-sm">
              {reports.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-5 text-center text-sm text-[#94A3B8]">
                    No scan results yet. Run “Scan Trending Gaps” above to search live web demand for anime and donghua missing official Hindi or English dubs.
                  </td>
                </tr>
              ) : reports.map((rep) => (
                <tr key={rep.id} className="hover:bg-white/[0.025] transition-colors">
                  <td className="py-3.5 px-5 align-top">
                    <p className="font-medium text-[#F1F5F9]">{rep.title}</p>
                    <p className="text-xs text-[#94A3B8] mt-0.5">
                      {rep.mediaType === 'donghua' ? 'Donghua' : 'Anime'}
                      <span aria-hidden="true" className="mx-1.5 text-[#475569]">·</span>
                      {rep.originCountry}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 align-top text-xs whitespace-nowrap">
                    <span className={rep.officialHindiDub ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
                      {rep.officialHindiDub ? 'Available' : 'Missing'}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 align-top text-xs whitespace-nowrap">
                    <span className={rep.officialEnglishDub ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
                      {rep.officialEnglishDub ? 'Available' : 'Missing'}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 align-top text-xs capitalize whitespace-nowrap text-[#CBD5E1]">
                    {rep.suggestedPriority}
                  </td>
                  <td className="py-3.5 px-4 align-top text-xs text-[#CBD5E1] max-w-md leading-relaxed">
                    {rep.searchDemandNote}
                    {rep.sourceUrl && (
                      <a
                        href={rep.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 ml-2 text-[#E85D3F] hover:underline"
                      >
                        Source <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                  </td>
                  <td className="py-3.5 px-5 align-top text-right whitespace-nowrap">
                    <button
                      type="button"
                      disabled={rep.addedToQueue}
                      onClick={() => onQueueOpportunity(rep)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        rep.addedToQueue
                          ? 'bg-[#1C2434] text-[#94A3B8] cursor-default'
                          : 'bg-[#181F2C] hover:bg-[#E85D3F] text-[#F1F5F9] border border-white/12'
                      }`}
                    >
                      {rep.addedToQueue ? (
                        'Queued'
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          Add to Queue
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Web Citations */}
      {sources.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-[#94A3B8]">
            Web Search Citations from Last Scan
          </h3>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
            {sources.map((src) => (
              <a
                key={src.url}
                href={src.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#CBD5E1] hover:text-[#E85D3F] transition-colors"
              >
                {src.title || src.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
