import { useState, type FormEvent } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import type { MediaType, SeriesRecord } from '../types';
import { createSlug, truncateAtWord } from '../utils/dubbing';
import { uploadAdminMedia } from '../lib/adminApi';

interface AddSeriesModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (series: SeriesRecord) => void;
  ownerId: string;
}

export function AddSeriesModal({ open, onClose, onCreate, ownerId }: AddSeriesModalProps) {
  const [title, setTitle] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>('anime');
  const [originCountry, setOriginCountry] = useState('Japan');
  const [releaseYear, setReleaseYear] = useState(2026);
  const [totalEpisodes, setTotalEpisodes] = useState(12);
  const [genresText, setGenresText] = useState('Action, Fantasy');
  const [posterUrl, setPosterUrl] = useState('');
  const [backdropUrl, setBackdropUrl] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [demandNote, setDemandNote] = useState('');
  const [uploading, setUploading] = useState<'poster' | 'backdrop' | null>(null);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleImageUpload = async (target: 'poster' | 'backdrop', file: File | undefined) => {
    if (!file) return;
    setUploading(target);
    setError('');
    try {
      const uploaded = await uploadAdminMedia(file);
      if (target === 'poster') setPosterUrl(uploaded.url);
      else setBackdropUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(null);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedSynopsis = synopsis.trim();
    if (!trimmedTitle) {
      setError('Enter a series title.');
      return;
    }
    if (!trimmedSynopsis) {
      setError('Enter a short synopsis for the watch page and SEO.');
      return;
    }

    const slug = createSlug(trimmedTitle) || `series-${Date.now()}`;
    const genres = genresText
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean)
      .slice(0, 6);

    const record: SeriesRecord = {
      id: `${slug}-${Date.now().toString(36).slice(-4)}`,
      ownerId,
      title: trimmedTitle,
      slug,
      mediaType,
      originCountry: originCountry.trim() || (mediaType === 'donghua' ? 'China' : 'Japan'),
      releaseYear: Math.max(1960, Math.min(2040, Number(releaseYear) || 2026)),
      synopsis: trimmedSynopsis,
      posterUrl: posterUrl.trim(),
      backdropUrl: backdropUrl.trim() || undefined,
      genres: genres.length > 0 ? genres : ['Adventure'],
      targetLanguages: ['hindi', 'english'],
      status: 'in_progress',
      totalEpisodes: Math.max(1, Math.min(2000, Number(totalEpisodes) || 12)),
      publishedHindiCount: 0,
      publishedEnglishCount: 0,
      demandNote:
        demandNote.trim() || 'Added via AniVani Admin Studio.',
      officialHindiStatus: 'Unknown',
      officialEnglishStatus: 'Unknown',
      seoTitle:
        `${trimmedTitle} Hindi & English Dub – Watch`.length <= 60
          ? `${trimmedTitle} Hindi & English Dub – Watch`
          : truncateAtWord(`${trimmedTitle} Hindi & English Dub`, 60),
      seoDescription: truncateAtWord(
        `Watch ${trimmedTitle} in Hindi and English dubbed audio with subtitles and consistent character voices on AniVani.`,
        158
      ),
      seoKeywords: [
        `${trimmedTitle.toLowerCase()} hindi dub`,
        `${trimmedTitle.toLowerCase()} english dub`,
        `${mediaType} in hindi`,
        'anivani',
      ],
    };

    onCreate(record);
    setTitle('');
    setPosterUrl('');
    setBackdropUrl('');
    setSynopsis('');
    setDemandNote('');
    setError('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-series-title"
    >
      <div className="w-full max-w-lg bg-[#121722] border border-white/12 rounded-xl overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 id="add-series-title" className="font-display text-lg font-semibold text-[#F1F5F9]">
            Publish Real Series
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-[#94A3B8] hover:text-white rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <p role="alert" className="text-xs text-[#FCA5A5] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div>
            <label htmlFor="new-series-title" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Series Title
            </label>
            <input
              id="new-series-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter exact anime or donghua title"
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] placeholder-[#64748B] focus:border-[#E85D3F] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="new-series-type" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Format
              </label>
              <select
                id="new-series-type"
                value={mediaType}
                onChange={(e) => {
                  const next = e.target.value as MediaType;
                  setMediaType(next);
                  setOriginCountry(next === 'donghua' ? 'China' : 'Japan');
                }}
                className="w-full px-2.5 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
              >
                <option value="anime">Anime</option>
                <option value="donghua">Donghua</option>
              </select>
            </div>
            <div>
              <label htmlFor="new-series-origin" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Origin
              </label>
              <input
                id="new-series-origin"
                type="text"
                value={originCountry}
                onChange={(e) => setOriginCountry(e.target.value)}
                className="w-full px-2.5 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
              />
            </div>
            <div>
              <label htmlFor="new-series-year" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Year
              </label>
              <input
                id="new-series-year"
                type="number"
                min={1960}
                max={2040}
                value={releaseYear}
                onChange={(e) => setReleaseYear(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm font-mono tabular-nums bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
              />
            </div>
            <div>
              <label htmlFor="new-series-eps" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Episodes
              </label>
              <input
                id="new-series-eps"
                type="number"
                min={1}
                max={2000}
                value={totalEpisodes}
                onChange={(e) => setTotalEpisodes(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm font-mono tabular-nums bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="new-series-poster" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Poster Image (URL or upload JPG/PNG/WebP)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="new-series-poster"
                type="text"
                value={posterUrl}
                onChange={(e) => setPosterUrl(e.target.value)}
                placeholder="https://... or upload cover art"
                className="flex-1 min-w-0 px-3 py-2 text-xs bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] placeholder-[#64748B]"
              />
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#181F2C] hover:bg-[#222B3C] text-[#F1F5F9] border border-white/12 rounded-lg cursor-pointer shrink-0">
                {uploading === 'poster' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                Upload
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleImageUpload('poster', e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="new-series-backdrop" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Wide Banner Image (optional, 16:9)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="new-series-backdrop"
                type="text"
                value={backdropUrl}
                onChange={(e) => setBackdropUrl(e.target.value)}
                placeholder="https://... or upload wide hero banner"
                className="flex-1 min-w-0 px-3 py-2 text-xs bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] placeholder-[#64748B]"
              />
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#181F2C] hover:bg-[#222B3C] text-[#F1F5F9] border border-white/12 rounded-lg cursor-pointer shrink-0">
                {uploading === 'backdrop' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                Upload
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleImageUpload('backdrop', e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="new-series-genres" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Genres (comma separated)
            </label>
            <input
              id="new-series-genres"
              type="text"
              value={genresText}
              onChange={(e) => setGenresText(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
            />
          </div>

          <div>
            <label htmlFor="new-series-synopsis" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Synopsis
            </label>
            <textarea
              id="new-series-synopsis"
              rows={3}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              placeholder="Plot summary shown on the watch page and search results…"
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] placeholder-[#64748B] resize-none"
            />
          </div>

          <div>
            <label htmlFor="new-series-demand" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Source / Rights Note (optional)
            </label>
            <input
              id="new-series-demand"
              type="text"
              value={demandNote}
              onChange={(e) => setDemandNote(e.target.value)}
              placeholder="e.g., Team upload or authorized distribution"
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] placeholder-[#64748B]"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#CBD5E1] hover:text-white rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-medium bg-[#E85D3F] hover:bg-[#D44D30] text-white rounded-lg transition-colors cursor-pointer"
            >
              Create Series
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
