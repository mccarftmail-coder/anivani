import { useEffect, useState } from 'react';
import { Check, Copy, Loader2, Wand2 } from 'lucide-react';
import type { EpisodeRecord, SeoPackage, SeriesRecord } from '../types';
import { buildSeriesJsonLd, evaluateSeoHealth } from '../utils/dubbing';
import { adminFetch } from '../lib/adminApi';

interface SeoViewProps {
  seriesList: SeriesRecord[];
  selectedSeriesId: string;
  onSelectSeries: (id: string) => void;
  episodes: EpisodeRecord[];
  onSaveSeriesSeo: (
    seriesId: string,
    seoTitle: string,
    seoDescription: string,
    seoKeywords: string[]
  ) => void;
}

export function SeoView({
  seriesList,
  selectedSeriesId,
  onSelectSeries,
  episodes,
  onSaveSeriesSeo,
}: SeoViewProps) {
  const activeSeries = seriesList.find((s) => s.id === selectedSeriesId) || seriesList[0];
  const seriesEpisodes = episodes.filter((e) => e.seriesId === activeSeries?.id);

  const [seoTitle, setSeoTitle] = useState(activeSeries?.seoTitle || '');
  const [seoDescription, setSeoDescription] = useState(activeSeries?.seoDescription || '');
  const [keywordsText, setKeywordsText] = useState((activeSeries?.seoKeywords || []).join(', '));
  const [faqItems, setFaqItems] = useState<Array<{ question: string; answer: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!activeSeries) return;
    setSeoTitle(activeSeries.seoTitle || '');
    setSeoDescription(activeSeries.seoDescription || '');
    setKeywordsText((activeSeries.seoKeywords || []).join(', '));
    setFaqItems([]);
    setStatusMsg('');
    setErrorMsg('');
  }, [activeSeries?.id]);

  if (!activeSeries) return null;

  const keywords = keywordsText
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);

  const health = evaluateSeoHealth(seoTitle, seoDescription, keywords.length);
  const jsonLd = buildSeriesJsonLd(
    { ...activeSeries, seoTitle, seoDescription, seoKeywords: keywords },
    seriesEpisodes
  );

  const handleGenerateSeo = async () => {
    setLoading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const resp = await adminFetch('/api/agents/generate-seo', {
        method: 'POST',
        body: JSON.stringify({
          title: activeSeries.title,
          mediaType: activeSeries.mediaType,
          synopsis: activeSeries.synopsis,
          languages: ['Hindi', 'English'],
        }),
      });
      const data = (await resp.json()) as SeoPackage & { error?: string };
      if (!resp.ok) throw new Error(data.error || 'SEO generation failed.');

      const nextTitle = data.seoTitle || seoTitle;
      const nextDesc = data.seoDescription || seoDescription;
      const nextKeywords = Array.isArray(data.seoKeywords) ? data.seoKeywords : keywords;
      setSeoTitle(nextTitle);
      setSeoDescription(nextDesc);
      setKeywordsText(nextKeywords.join(', '));
      setFaqItems(Array.isArray(data.faqItems) ? data.faqItems : []);
      onSaveSeriesSeo(activeSeries.id, nextTitle, nextDesc, nextKeywords);
      setStatusMsg('SEO metadata generated and applied to this series.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate SEO package.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = () => {
    onSaveSeriesSeo(activeSeries.id, seoTitle, seoDescription, keywords);
    setStatusMsg('SEO title, description, and keywords saved.');
  };

  const handleCopySchema = async () => {
    await navigator.clipboard.writeText(jsonLd);
    setCopiedSchema(true);
    setTimeout(() => setCopiedSchema(false), 1800);
  };

  return (
    <div className="max-w-[1380px] mx-auto px-5 md:px-8 py-10 pb-16 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-bold text-white">
            SEO & Discovery Studio
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1.5">
            Optimize search titles, Hindi & English keyword targets, OpenGraph previews, and Schema.org TVSeries JSON-LD for every release.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="seo-series-select" className="sr-only">
            Select series for SEO
          </label>
          <select
            id="seo-series-select"
            value={activeSeries.id}
            onChange={(e) => onSelectSeries(e.target.value)}
            className="px-3.5 py-2 text-sm bg-[#121722] border border-white/12 rounded-lg text-[#F1F5F9] focus:border-[#E85D3F] focus:outline-none"
          >
            {seriesList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerateSeo()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#E85D3F] hover:bg-[#D44D30] disabled:opacity-60 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            Generate SEO Package
          </button>
        </div>
      </div>

      {statusMsg && (
        <p className="text-xs text-[#BBF7D0] bg-[#16A34A]/12 border border-[#22C55E]/25 rounded-lg px-4 py-2.5">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="text-xs text-[#FCA5A5] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-lg px-4 py-2.5">
          {errorMsg}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Editor Column */}
        <div className="lg:col-span-7 bg-[#121722] border border-white/10 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-white/8 pb-4">
            <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
              Metadata Editor
            </h2>
            <span className="font-mono text-xs text-[#CBD5E1] tabular-nums">
              Readiness: {health.score}/100
            </span>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="seo-title-input" className="font-medium text-[#CBD5E1]">
                Page Title (30–60 chars optimal)
              </label>
              <span
                className={`font-mono tabular-nums ${
                  health.titleStatus === 'optimal' ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                }`}
              >
                {seoTitle.length} chars
              </span>
            </div>
            <input
              id="seo-title-input"
              type="text"
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] focus:border-[#E85D3F] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="seo-desc-input" className="font-medium text-[#CBD5E1]">
                Meta Description (120–160 chars optimal)
              </label>
              <span
                className={`font-mono tabular-nums ${
                  health.descStatus === 'optimal' ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                }`}
              >
                {seoDescription.length} chars
              </span>
            </div>
            <textarea
              id="seo-desc-input"
              rows={3}
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] focus:border-[#E85D3F] focus:outline-none resize-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="seo-keywords-input" className="font-medium text-[#CBD5E1]">
                Bilingual Keywords (comma separated)
              </label>
              <span
                className={`font-mono tabular-nums ${
                  health.keywordStatus === 'optimal' ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                }`}
              >
                {keywords.length} phrases
              </span>
            </div>
            <textarea
              id="seo-keywords-input"
              rows={2}
              value={keywordsText}
              onChange={(e) => setKeywordsText(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] focus:border-[#E85D3F] focus:outline-none resize-none"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-sm font-medium bg-[#181F2C] hover:bg-[#222B3C] text-white border border-white/12 rounded-lg transition-colors cursor-pointer"
            >
              Save SEO Changes
            </button>
          </div>
        </div>

        {/* Preview & Schema Column */}
        <div className="lg:col-span-5 space-y-6">
          {/* Search Snippet Preview */}
          <div className="bg-[#121722] border border-white/10 rounded-xl p-5 space-y-2">
            <p className="text-xs font-medium text-[#94A3B8] mb-2">
              Search Engine Preview
            </p>
            <p className="text-xs text-[#94A3B8] truncate">
              anivani.tv/watch/{activeSeries.slug}
            </p>
            <h3 className="text-base font-medium text-[#93C5FD] leading-snug">
              {seoTitle || `${activeSeries.title} Hindi & English Dub`}
            </h3>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">
              {seoDescription || activeSeries.synopsis}
            </p>
          </div>

          {/* Schema.org JSON-LD */}
          <div className="bg-[#121722] border border-white/10 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#F1F5F9]">
                Schema.org TVSeries JSON-LD
              </h3>
              <button
                type="button"
                onClick={() => void handleCopySchema()}
                className="inline-flex items-center gap-1.5 text-xs text-[#CBD5E1] hover:text-white cursor-pointer"
              >
                {copiedSchema ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 text-[11px] font-mono text-[#CBD5E1] whitespace-pre-wrap break-words overflow-y-auto max-h-80 leading-relaxed">
              {jsonLd}
            </pre>
          </div>

          {faqItems.length > 0 && (
            <div className="bg-[#121722] border border-white/10 rounded-xl p-5 space-y-3">
              <h3 className="text-xs font-semibold text-[#F1F5F9]">
                Suggested FAQ Rich Snippets
              </h3>
              {faqItems.map((item, i) => (
                <div key={i} className="space-y-1">
                  <p className="text-xs font-medium text-[#E2E8F0]">{item.question}</p>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">{item.answer}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
