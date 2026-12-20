import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Loader2,
  Lock,
  Play,
  Plus,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import type {
  CharacterVoice,
  DialogueLine,
  DubLanguage,
  EpisodeRecord,
  EpisodeStage,
  SeriesRecord,
  SynthesizedTake,
} from '../types';
import {
  assessLipSyncFit,
  base64AudioToBlobUrl,
  calculateEpisodeMetrics,
  estimateSyllables,
  formatTimecode,
  parseSubtitleFile,
  resolveLockedVoice,
  STAGE_LABELS,
  STAGE_ORDER,
} from '../utils/dubbing';
import { adminFetch, uploadAdminMedia } from '../lib/adminApi';

interface StudioViewProps {
  seriesList: SeriesRecord[];
  selectedSeriesId: string;
  selectedEpisodeId?: string;
  onSelectSeries: (id: string) => void;
  episodes: EpisodeRecord[];
  lines: DialogueLine[];
  characters: CharacterVoice[];
  synthesizedTakes: Record<string, SynthesizedTake>;
  ownerId: string;
  onSaveEpisode: (ep: EpisodeRecord) => void;
  onUpdateLines: (episodeId: string, updatedLines: DialogueLine[]) => void;
  onSaveTake: (take: SynthesizedTake) => void;
}

export function StudioView({
  seriesList,
  selectedSeriesId,
  selectedEpisodeId,
  onSelectSeries,
  episodes,
  lines,
  characters,
  synthesizedTakes,
  ownerId,
  onSaveEpisode,
  onUpdateLines,
  onSaveTake,
}: StudioViewProps) {
  const activeSeries = seriesList.find((s) => s.id === selectedSeriesId) || seriesList[0];
  const seriesEpisodes = episodes
    .filter((e) => e.seriesId === activeSeries?.id)
    .sort((a, b) => a.number - b.number);
  const seriesCast = characters.filter((c) => c.seriesId === activeSeries?.id);

  const [activeEpId, setActiveEpId] = useState<string>(
    selectedEpisodeId || seriesEpisodes[0]?.id || ''
  );
  const [newEpTitle, setNewEpTitle] = useState('');
  const [newEpSource, setNewEpSource] = useState('Licensed Master / Team Upload');
  const [showAddEp, setShowAddEp] = useState(false);

  const [newLineCharId, setNewLineCharId] = useState('');
  const [newLineSource, setNewLineSource] = useState('');
  const [newLineStart, setNewLineStart] = useState(0);
  const [newLineEnd, setNewLineEnd] = useState(3.2);

  const [adaptLoading, setAdaptLoading] = useState(false);
  const [synthKey, setSynthKey] = useState<string | null>(null);
  const [sceneLoading, setSceneLoading] = useState(false);
  const [sceneAudioUrl, setSceneAudioUrl] = useState<string | null>(null);
  const [sceneLang, setSceneLang] = useState<DubLanguage>('hindi');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [streamDraft, setStreamDraft] = useState({
    hindiVideoUrl: '',
    englishVideoUrl: '',
    videoUrl: '',
    hindiSubtitleUrl: '',
    englishSubtitleUrl: '',
    thumbnailUrl: '',
  });

  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (selectedEpisodeId && seriesEpisodes.some((e) => e.id === selectedEpisodeId)) {
      setActiveEpId(selectedEpisodeId);
    } else if (!seriesEpisodes.some((e) => e.id === activeEpId)) {
      setActiveEpId(seriesEpisodes[0]?.id || '');
    }
  }, [activeSeries?.id, selectedEpisodeId, seriesEpisodes.length]);

  useEffect(() => {
    if (!seriesCast.some((c) => c.id === newLineCharId)) {
      setNewLineCharId(seriesCast[0]?.id || '');
    }
  }, [activeSeries?.id, seriesCast.length]);

  const activeEpisode = seriesEpisodes.find((e) => e.id === activeEpId) || seriesEpisodes[0];

  useEffect(() => {
    setStreamDraft({
      hindiVideoUrl: activeEpisode?.hindiVideoUrl || '',
      englishVideoUrl: activeEpisode?.englishVideoUrl || '',
      videoUrl: activeEpisode?.videoUrl || '',
      hindiSubtitleUrl: activeEpisode?.hindiSubtitleUrl || '',
      englishSubtitleUrl: activeEpisode?.englishSubtitleUrl || '',
      thumbnailUrl: activeEpisode?.thumbnailUrl || '',
    });
  }, [activeEpisode?.id]);

  const epLines = lines
    .filter((l) => l.episodeId === activeEpisode?.id)
    .sort((a, b) => a.orderIndex - b.orderIndex);

  const handleCreateEpisode = (e: FormEvent) => {
    e.preventDefault();
    if (!activeSeries) return;
    const title = newEpTitle.trim();
    if (!title) {
      setErrorMessage('Enter an episode title before adding.');
      return;
    }
    const nextNum =
      seriesEpisodes.length > 0 ? Math.max(...seriesEpisodes.map((ep) => ep.number)) + 1 : 1;
    const created: EpisodeRecord = {
      id: `ep-${activeSeries.id.slice(0, 6)}-${nextNum}-${Date.now().toString(36).slice(-3)}`,
      ownerId,
      seriesId: activeSeries.id,
      number: nextNum,
      title,
      durationSec: 1380,
      sourceLabel: newEpSource.trim() || 'Team Upload',
      sourceType: 'upload',
      stage: 'queued',
      hindiProgress: 0,
      englishProgress: 0,
      lipSyncScore: 0,
      lineCount: 0,
      seoTitle: `${activeSeries.title} Episode ${nextNum} Hindi & English Dub`.slice(0, 60),
      seoDescription: `Watch ${activeSeries.title} Episode ${nextNum} (${title}) in Hindi and English dub with locked character voices.`.slice(0, 158),
    };
    onSaveEpisode(created);
    setActiveEpId(created.id);
    setNewEpTitle('');
    setShowAddEp(false);
    setErrorMessage('');
    setStatusMessage(`Episode ${nextNum} added to ${activeSeries.title}.`);
  };

  const handleStageChange = (ep: EpisodeRecord, nextStage: EpisodeStage) => {
    onSaveEpisode({ ...ep, stage: nextStage });
    setStatusMessage(`Episode ${ep.number} updated to ${STAGE_LABELS[nextStage]}.`);
  };

  const handleSaveStreams = (e: FormEvent) => {
    e.preventDefault();
    if (!activeEpisode) return;
    const nextEp: EpisodeRecord = {
      ...activeEpisode,
      hindiVideoUrl: streamDraft.hindiVideoUrl.trim() || undefined,
      englishVideoUrl: streamDraft.englishVideoUrl.trim() || undefined,
      videoUrl: streamDraft.videoUrl.trim() || undefined,
      hindiSubtitleUrl: streamDraft.hindiSubtitleUrl.trim() || undefined,
      englishSubtitleUrl: streamDraft.englishSubtitleUrl.trim() || undefined,
      thumbnailUrl: streamDraft.thumbnailUrl.trim() || undefined,
      hindiProgress: streamDraft.hindiVideoUrl.trim() ? 100 : activeEpisode.hindiProgress,
      englishProgress: streamDraft.englishVideoUrl.trim() ? 100 : activeEpisode.englishProgress,
      stage:
        streamDraft.hindiVideoUrl.trim() ||
        streamDraft.englishVideoUrl.trim() ||
        streamDraft.videoUrl.trim()
          ? 'published'
          : activeEpisode.stage,
    };
    onSaveEpisode(nextEp);
    setErrorMessage('');
    setStatusMessage(`Saved video & subtitle streams for Episode ${activeEpisode.number}.`);
  };

  const handleUploadTrackFile = async (
    field: keyof typeof streamDraft,
    file: File | undefined
  ) => {
    if (!file || !activeEpisode) return;
    setUploadingField(field);
    setErrorMessage('');
    setStatusMessage('');
    try {
      const uploaded = await uploadAdminMedia(file);
      const nextDraft = { ...streamDraft, [field]: uploaded.url };
      setStreamDraft(nextDraft);
      const nextEp: EpisodeRecord = {
        ...activeEpisode,
        hindiVideoUrl: nextDraft.hindiVideoUrl.trim() || undefined,
        englishVideoUrl: nextDraft.englishVideoUrl.trim() || undefined,
        videoUrl: nextDraft.videoUrl.trim() || undefined,
        hindiSubtitleUrl: nextDraft.hindiSubtitleUrl.trim() || undefined,
        englishSubtitleUrl: nextDraft.englishSubtitleUrl.trim() || undefined,
        thumbnailUrl: nextDraft.thumbnailUrl.trim() || undefined,
        videoFileName: uploaded.fileName,
        hindiProgress: nextDraft.hindiVideoUrl.trim() ? 100 : activeEpisode.hindiProgress,
        englishProgress: nextDraft.englishVideoUrl.trim() ? 100 : activeEpisode.englishProgress,
        stage:
          field === 'hindiVideoUrl' || field === 'englishVideoUrl' || field === 'videoUrl'
            ? 'published'
            : activeEpisode.stage,
      };
      onSaveEpisode(nextEp);
      setStatusMessage(`Uploaded "${uploaded.fileName}" and attached to Episode ${activeEpisode.number}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleImportSubtitle = async (file: File | undefined) => {
    if (!file || !activeSeries || !activeEpisode) return;
    try {
      const text = await file.text();
      const imported = parseSubtitleFile(
        text,
        activeSeries.id,
        activeEpisode.id,
        ownerId,
        seriesCast
      );
      if (imported.length === 0) {
        setErrorMessage('No valid SRT or VTT timing blocks found in that file.');
        return;
      }
      const merged = [...epLines, ...imported].map((item, idx) => ({
        ...item,
        orderIndex: idx + 1,
      }));
      onUpdateLines(activeEpisode.id, merged);
      const metrics = calculateEpisodeMetrics(merged);
      onSaveEpisode({
        ...activeEpisode,
        sourceLabel: `Uploaded • ${file.name}`,
        sourceType: 'upload',
        lineCount: merged.length,
        stage: activeEpisode.stage === 'queued' ? 'scripted' : activeEpisode.stage,
        ...metrics,
      });
      setStatusMessage(`Imported ${imported.length} timed dialogue lines from ${file.name}.`);
      setErrorMessage('');
    } catch {
      setErrorMessage('Could not read subtitle file.');
    }
  };

  const handleAddDialogueLine = (e: FormEvent) => {
    e.preventDefault();
    if (!activeSeries || !activeEpisode || !newLineSource.trim()) return;
    const chosenChar = seriesCast.find((c) => c.id === newLineCharId) || seriesCast[0];
    const startSec = Number(newLineStart);
    const endSec = Math.max(startSec + 0.8, Number(newLineEnd));
    const targetSyllables = Math.max(3, Math.round((endSec - startSec) * 4.2));
    const line: DialogueLine = {
      id: `line-${Date.now().toString(36)}`,
      ownerId,
      seriesId: activeSeries.id,
      episodeId: activeEpisode.id,
      characterId: chosenChar?.id || 'unassigned',
      characterName: chosenChar?.name || 'Narrator',
      orderIndex: epLines.length + 1,
      startSec: Number(startSec.toFixed(1)),
      endSec: Number(endSec.toFixed(1)),
      sourceText: newLineSource.trim(),
      hindiText: '',
      englishText: newLineSource.trim(),
      directionStyle: chosenChar?.stylePrompt || 'Natural anime delivery',
      targetSyllables,
      hindiSyllables: 0,
      englishSyllables: estimateSyllables(newLineSource.trim(), 'english'),
      hindiApproved: false,
      englishApproved: false,
    };
    const next = [...epLines, line];
    onUpdateLines(activeEpisode.id, next);
    const metrics = calculateEpisodeMetrics(next);
    onSaveEpisode({ ...activeEpisode, lineCount: next.length, ...metrics });
    setNewLineSource('');
    setNewLineStart(Number((endSec + 0.6).toFixed(1)));
    setNewLineEnd(Number((endSec + 3.8).toFixed(1)));
  };

  const handleLineEdit = (lineId: string, field: 'hindiText' | 'englishText', value: string) => {
    if (!activeEpisode) return;
    const updated = epLines.map((line) => {
      if (line.id !== lineId) return line;
      if (field === 'hindiText') {
        return {
          ...line,
          hindiText: value,
          hindiSyllables: estimateSyllables(value, 'hindi'),
        };
      }
      return {
        ...line,
        englishText: value,
        englishSyllables: estimateSyllables(value, 'english'),
      };
    });
    onUpdateLines(activeEpisode.id, updated);
    const metrics = calculateEpisodeMetrics(updated);
    onSaveEpisode({ ...activeEpisode, ...metrics });
  };

  const handleToggleApprove = (lineId: string, lang: DubLanguage) => {
    if (!activeEpisode) return;
    const updated = epLines.map((line) => {
      if (line.id !== lineId) return line;
      return lang === 'hindi'
        ? { ...line, hindiApproved: !line.hindiApproved }
        : { ...line, englishApproved: !line.englishApproved };
    });
    onUpdateLines(activeEpisode.id, updated);
    const metrics = calculateEpisodeMetrics(updated);
    onSaveEpisode({ ...activeEpisode, ...metrics });
  };

  const handleAdaptScript = async () => {
    if (!activeSeries || !activeEpisode || epLines.length === 0) return;
    setAdaptLoading(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      const resp = await adminFetch('/api/agents/adapt-script', {
        method: 'POST',
        body: JSON.stringify({
          seriesTitle: activeSeries.title,
          episodeTitle: activeEpisode.title,
          toneNote: `Maintain consistent voice cadence for ${seriesCast.map((c) => c.name).join(', ')}.`,
          lines: epLines.map((l) => ({
            id: l.id,
            characterName: l.characterName,
            startSec: l.startSec,
            endSec: l.endSec,
            targetSyllables: l.targetSyllables,
            sourceText: l.sourceText,
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Script adaptation failed.');

      const adaptedMap = new Map<
        string,
        { hindiText: string; englishText: string; directionStyle: string }
      >();
      for (const row of data.adaptedLines || []) {
        if (row.id) adaptedMap.set(row.id, row);
      }

      const updated = epLines.map((line) => {
        const match = adaptedMap.get(line.id);
        if (!match) return line;
        return {
          ...line,
          hindiText: match.hindiText || line.hindiText,
          englishText: match.englishText || line.englishText,
          directionStyle: match.directionStyle || line.directionStyle,
          hindiSyllables: estimateSyllables(match.hindiText || line.hindiText, 'hindi'),
          englishSyllables: estimateSyllables(match.englishText || line.englishText, 'english'),
        };
      });

      onUpdateLines(activeEpisode.id, updated);
      const metrics = calculateEpisodeMetrics(updated);
      onSaveEpisode({
        ...activeEpisode,
        stage: activeEpisode.stage === 'queued' ? 'lipsync_checked' : activeEpisode.stage,
        ...metrics,
      });
      setStatusMessage(
        `Adapted ${adaptedMap.size} dialogue lines for Hindi & English lip-sync timing.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Script adaptation failed.');
    } finally {
      setAdaptLoading(false);
    }
  };

  const handleSynthesizeLine = async (line: DialogueLine, lang: DubLanguage) => {
    const text = lang === 'hindi' ? line.hindiText : line.englishText;
    if (!text.trim()) {
      setErrorMessage(`Write or adapt the ${lang} line first before generating audio.`);
      return;
    }
    const locked = resolveLockedVoice(line.characterId, line.characterName, seriesCast);
    const key = `${line.id}:${lang}`;
    setSynthKey(key);
    setErrorMessage('');
    try {
      const resp = await fetch('/api/agents/synthesize-line', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voice: locked.voice,
          language: lang,
          style: line.directionStyle || locked.style,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Voice take generation failed.');
      const url = base64AudioToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      onSaveTake({
        key,
        audioUrl: url,
        voice: locked.voice,
        language: lang,
        generatedAt: Date.now(),
      });
      playUrl(url);
      setStatusMessage(
        `Generated ${lang === 'hindi' ? 'Hindi' : 'English'} take using locked voice ${locked.voice} (${locked.voiceActorName}).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not synthesize voice take.');
    } finally {
      setSynthKey(null);
    }
  };

  const handleSynthesizeScene = async (lang: DubLanguage) => {
    if (epLines.length === 0) return;
    const turns = epLines
      .map((l) => {
        const locked = resolveLockedVoice(l.characterId, l.characterName, seriesCast);
        return {
          characterName: l.characterName,
          voice: locked.voice,
          style: l.directionStyle || locked.style,
          text: (lang === 'hindi' ? l.hindiText : l.englishText).trim(),
        };
      })
      .filter((t) => t.text.length > 0);

    if (turns.length === 0) {
      setErrorMessage(`No ${lang} dialogue lines ready to synthesize.`);
      return;
    }

    setSceneLoading(true);
    setSceneLang(lang);
    setErrorMessage('');
    try {
      const resp = await adminFetch('/api/agents/synthesize-scene', {
        method: 'POST',
        body: JSON.stringify({ language: lang, turns }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Multi-speaker scene synthesis failed.');
      const url = base64AudioToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      if (sceneAudioUrl) URL.revokeObjectURL(sceneAudioUrl);
      setSceneAudioUrl(url);
      playUrl(url);
      setStatusMessage(
        `Synthesized full ${lang === 'hindi' ? 'Hindi' : 'English'} multi-speaker scene with ${turns.length} lines using locked cast voices.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Scene synthesis failed.');
    } finally {
      setSceneLoading(false);
    }
  };

  const playUrl = (url: string) => {
    if (audioPlayerRef.current) audioPlayerRef.current.pause();
    const audio = new Audio(url);
    audioPlayerRef.current = audio;
    void audio.play().catch(() => {});
  };

  if (!activeSeries) {
    return (
      <div className="max-w-[1380px] mx-auto px-5 md:px-8 py-16 text-center">
        <p className="text-[#CBD5E1]">No series available yet. Add a series from Catalog or Scout.</p>
      </div>
    );
  }

  return (
    <div className="max-w-[1380px] mx-auto px-5 md:px-8 py-10 pb-16 space-y-8">
      {/* Top Studio Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">
            Dubbing Studio
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1.5">
            Upload licensed masters or SRT/VTT scripts, verify lip-sync syllable fit, and generate locked Hindi & English voice takes episode by episode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="studio-series-select" className="sr-only">
            Select active series
          </label>
          <select
            id="studio-series-select"
            value={activeSeries.id}
            onChange={(e) => onSelectSeries(e.target.value)}
            className="px-3.5 py-2 text-sm bg-[#121722] border border-white/12 rounded-lg text-[#F1F5F9] focus:border-[#E85D3F] focus:outline-none"
          >
            {seriesList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} ({s.mediaType === 'donghua' ? 'Donghua' : 'Anime'})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowAddEp((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#E85D3F] hover:bg-[#D44D30] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New Episode
          </button>
        </div>
      </div>

      {statusMessage && (
        <p className="text-xs text-[#BBF7D0] bg-[#16A34A]/12 border border-[#22C55E]/25 rounded-lg px-4 py-2.5">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="text-xs text-[#FCA5A5] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-lg px-4 py-2.5">
          {errorMessage}
        </p>
      )}

      {/* Optional Add Episode Form */}
      {showAddEp && (
        <form
          onSubmit={handleCreateEpisode}
          className="bg-[#121722] border border-white/12 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        >
          <div className="md:col-span-5">
            <label htmlFor="ep-title-input" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Episode Title
            </label>
            <input
              id="ep-title-input"
              type="text"
              value={newEpTitle}
              onChange={(e) => setNewEpTitle(e.target.value)}
              placeholder="e.g., Beneath the Jade Arch"
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] placeholder-[#64748B] focus:border-[#E85D3F] focus:outline-none"
            />
          </div>
          <div className="md:col-span-5">
            <label htmlFor="ep-source-input" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Authorized Source Label
            </label>
            <input
              id="ep-source-input"
              type="text"
              value={newEpSource}
              onChange={(e) => setNewEpSource(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] focus:border-[#E85D3F] focus:outline-none"
            />
          </div>
          <div className="md:col-span-2 flex gap-2">
            <button
              type="submit"
              className="w-full px-4 py-2 text-sm font-medium bg-[#E85D3F] hover:bg-[#D44D30] text-white rounded-lg cursor-pointer"
            >
              Add
            </button>
          </div>
        </form>
      )}

      {/* Episode Progress Table */}
      <section className="bg-[#121722] border border-white/10 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            Episode Pipeline — {activeSeries.title}
          </h2>
          <span className="text-xs font-mono text-[#94A3B8] tabular-nums">
            {seriesEpisodes.length} of {activeSeries.totalEpisodes} episodes tracked
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Episode</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4">Stage</th>
                <th className="py-3 px-4 text-right">Hindi</th>
                <th className="py-3 px-4 text-right">English</th>
                <th className="py-3 px-5 text-right">Lip-Sync</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8 text-sm">
              {seriesEpisodes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-5 text-center text-sm text-[#94A3B8]">
                    No episodes added yet. Click “New Episode” above to begin dubbing this series.
                  </td>
                </tr>
              ) : (
                seriesEpisodes.map((ep) => {
                  const selected = ep.id === activeEpisode?.id;
                  return (
                    <tr
                      key={ep.id}
                      onClick={() => setActiveEpId(ep.id)}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-[#1C2434]' : 'hover:bg-white/[0.025]'
                      }`}
                    >
                      <td className="py-3 px-5 font-medium text-[#F1F5F9]">
                        Ep {ep.number} · {ep.title}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#94A3B8]">{ep.sourceLabel}</td>
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        <label htmlFor={`stage-${ep.id}`} className="sr-only">
                          Stage for episode {ep.number}
                        </label>
                        <select
                          id={`stage-${ep.id}`}
                          value={ep.stage}
                          onChange={(e) => handleStageChange(ep, e.target.value as EpisodeStage)}
                          className="px-2.5 py-1 text-xs bg-[#0B0E14] border border-white/12 rounded-md text-[#E2E8F0] focus:border-[#E85D3F] focus:outline-none"
                        >
                          {STAGE_ORDER.map((stage) => (
                            <option key={stage} value={stage}>
                              {STAGE_LABELS[stage]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#E2E8F0] tabular-nums">
                        {ep.hindiProgress}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#E2E8F0] tabular-nums">
                        {ep.englishProgress}%
                      </td>
                      <td className="py-3 px-5 text-right font-mono text-xs tabular-nums">
                        <span
                          className={
                            ep.lipSyncScore >= 88
                              ? 'text-[#22C55E]'
                              : ep.lipSyncScore >= 70
                                ? 'text-[#F59E0B]'
                                : 'text-[#94A3B8]'
                          }
                        >
                          {ep.lipSyncScore}%
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Episode Video & Subtitle Streams (Real MP4 / WebM / HLS Playback) */}
      {activeEpisode && (
        <form
          onSubmit={handleSaveStreams}
          className="bg-[#121722] border border-white/10 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Video & Subtitle Streams · Ep {activeEpisode.number}: {activeEpisode.title}
              </h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Upload authorized MP4/WebM/VTT/SRT files directly to AniVani or paste CDN / HLS (.m3u8) stream URLs.
              </p>
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-[#E85D3F] hover:bg-[#D44D30] text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              Save Streams & Publish
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(
              [
                {
                  key: 'hindiVideoUrl',
                  label: 'Hindi Dub Video (MP4 / WebM / HLS .m3u8)',
                  accept: 'video/mp4,video/webm,video/quicktime,.m4v',
                  placeholder: 'https://cdn.example.com/ep1-hindi.m3u8 or upload MP4',
                },
                {
                  key: 'englishVideoUrl',
                  label: 'English Dub Video (MP4 / WebM / HLS .m3u8)',
                  accept: 'video/mp4,video/webm,video/quicktime,.m4v',
                  placeholder: 'https://cdn.example.com/ep1-english.mp4 or upload MP4',
                },
                {
                  key: 'videoUrl',
                  label: 'Original / Sub Video (optional fallback)',
                  accept: 'video/mp4,video/webm,video/quicktime,.m4v',
                  placeholder: 'https://cdn.example.com/ep1-orig.m3u8 or upload MP4',
                },
                {
                  key: 'thumbnailUrl',
                  label: 'Episode Thumbnail (optional)',
                  accept: 'image/jpeg,image/png,image/webp',
                  placeholder: 'https://... or upload JPG/WebP',
                },
                {
                  key: 'hindiSubtitleUrl',
                  label: 'Hindi Subtitles (.vtt / .srt)',
                  accept: '.vtt,.srt,text/vtt,text/plain',
                  placeholder: '/uploads/... or URL to .vtt/.srt',
                },
                {
                  key: 'englishSubtitleUrl',
                  label: 'English Subtitles (.vtt / .srt)',
                  accept: '.vtt,.srt,text/vtt,text/plain',
                  placeholder: '/uploads/... or URL to .vtt/.srt',
                },
              ] as const
            ).map((field) => (
              <div key={field.key}>
                <label
                  htmlFor={`stream-${field.key}`}
                  className="block text-xs font-medium text-[#CBD5E1] mb-1.5"
                >
                  {field.label}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id={`stream-${field.key}`}
                    type="text"
                    value={streamDraft[field.key]}
                    onChange={(e) =>
                      setStreamDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    placeholder={field.placeholder}
                    className="flex-1 min-w-0 px-3 py-2 text-xs bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] placeholder-[#64748B] focus:border-[#E85D3F] focus:outline-none"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#181F2C] hover:bg-[#222B3C] text-[#F1F5F9] border border-white/12 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                    {uploadingField === field.key ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    Upload
                    <input
                      type="file"
                      accept={field.accept}
                      className="hidden"
                      onChange={(e) => {
                        void handleUploadTrackFile(field.key, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </form>
      )}

      {/* Lip-Sync Script & Voice Workbench */}
      {activeEpisode && (
        <section className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-white">
                Lip-Sync Workbench · Ep {activeEpisode.number}: {activeEpisode.title}
              </h2>
              <p className="text-xs text-[#94A3B8] mt-1">
                Syllable timing targets keep Hindi & English mouth flaps tight. Every take uses the character’s locked voice.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={srtInputRef}
                type="file"
                accept=".srt,.vtt,text/plain"
                className="hidden"
                onChange={(e) => void handleImportSubtitle(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => srtInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#121722] hover:bg-[#1C2434] text-[#F1F5F9] border border-white/12 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Import SRT / VTT
              </button>

              <button
                type="button"
                disabled={adaptLoading || epLines.length === 0}
                onClick={() => void handleAdaptScript()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#181F2C] hover:bg-[#222B3C] disabled:opacity-50 text-[#F1F5F9] border border-white/12 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {adaptLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                Adapt Script (HI + EN)
              </button>

              <button
                type="button"
                disabled={sceneLoading || epLines.length === 0}
                onClick={() => void handleSynthesizeScene('hindi')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#E85D3F] hover:bg-[#D44D30] disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {sceneLoading && sceneLang === 'hindi' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                Dub Scene (Hindi)
              </button>

              <button
                type="button"
                disabled={sceneLoading || epLines.length === 0}
                onClick={() => void handleSynthesizeScene('english')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#181F2C] hover:bg-[#222B3C] disabled:opacity-50 text-[#F1F5F9] border border-white/12 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {sceneLoading && sceneLang === 'english' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                Dub Scene (English)
              </button>
            </div>
          </div>

          {sceneAudioUrl && (
            <div className="bg-[#121722] border border-white/12 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-4">
              <span className="text-xs font-medium text-[#E2E8F0]">
                Mastered Multi-Speaker {sceneLang === 'hindi' ? 'Hindi' : 'English'} Scene Preview
              </span>
              <audio src={sceneAudioUrl} controls className="h-9 max-w-full" />
            </div>
          )}

          {/* Dialogue Cue List */}
          <div className="space-y-3">
            {epLines.map((line) => {
              const locked = resolveLockedVoice(line.characterId, line.characterName, seriesCast);
              const hiFit = assessLipSyncFit(
                line.startSec,
                line.endSec,
                line.hindiText,
                'hindi',
                line.targetSyllables
              );
              const enFit = assessLipSyncFit(
                line.startSec,
                line.endSec,
                line.englishText,
                'english',
                line.targetSyllables
              );
              const hiKey = `${line.id}:hindi`;
              const enKey = `${line.id}:english`;

              return (
                <div
                  key={line.id}
                  className="bg-[#121722] border border-white/10 rounded-xl p-4 md:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/8">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-[#94A3B8] tabular-nums">
                        {formatTimecode(line.startSec)} – {formatTimecode(line.endSec)}
                      </span>
                      <span aria-hidden="true" className="text-[#475569]">·</span>
                      <span className="font-semibold text-[#F1F5F9]">{line.characterName}</span>
                      <span aria-hidden="true" className="text-[#475569]">·</span>
                      <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
                        <Lock className="w-3 h-3 text-[#22C55E]" aria-hidden="true" />
                        {locked.voiceActorName} ({locked.voice})
                      </span>
                    </div>
                    <span className="text-xs text-[#94A3B8] font-mono tabular-nums">
                      Target: {line.targetSyllables} syllables
                    </span>
                  </div>

                  <p className="text-xs text-[#94A3B8]">
                    Source cue: <span className="text-[#CBD5E1]">{line.sourceText}</span>
                    {line.directionStyle && (
                      <>
                        <span aria-hidden="true" className="mx-2 text-[#475569]">·</span>
                        Direction: {line.directionStyle}
                      </>
                    )}
                  </p>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Hindi track */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor={`hi-${line.id}`} className="font-medium text-[#E2E8F0]">
                          Hindi Dub Line
                        </label>
                        <span
                          className={`font-mono tabular-nums ${
                            hiFit.status === 'on_target'
                              ? 'text-[#22C55E]'
                              : hiFit.status === 'tighten'
                                ? 'text-[#EF4444]'
                                : 'text-[#F59E0B]'
                          }`}
                        >
                          {hiFit.actualSyllables}/{hiFit.targetSyllables} syl · {hiFit.label}
                        </span>
                      </div>
                      <textarea
                        id={`hi-${line.id}`}
                        rows={2}
                        value={line.hindiText}
                        onChange={(e) => handleLineEdit(line.id, 'hindiText', e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] focus:border-[#E85D3F] focus:outline-none resize-none"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={synthKey === hiKey}
                          onClick={() => void handleSynthesizeLine(line, 'hindi')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#181F2C] hover:bg-[#222B3C] text-[#F1F5F9] border border-white/10 rounded-md cursor-pointer"
                        >
                          {synthKey === hiKey ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                          )}
                          {synthesizedTakes[hiKey] ? 'Re-take Hindi' : 'Generate Hindi'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleApprove(line.id, 'hindi')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                            line.hindiApproved
                              ? 'bg-[#16A34A]/20 text-[#86EFAC]'
                              : 'text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          {line.hindiApproved ? 'Approved' : 'Approve'}
                        </button>
                      </div>
                    </div>

                    {/* English track */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor={`en-${line.id}`} className="font-medium text-[#E2E8F0]">
                          English Dub Line
                        </label>
                        <span
                          className={`font-mono tabular-nums ${
                            enFit.status === 'on_target'
                              ? 'text-[#22C55E]'
                              : enFit.status === 'tighten'
                                ? 'text-[#EF4444]'
                                : 'text-[#F59E0B]'
                          }`}
                        >
                          {enFit.actualSyllables}/{enFit.targetSyllables} syl · {enFit.label}
                        </span>
                      </div>
                      <textarea
                        id={`en-${line.id}`}
                        rows={2}
                        value={line.englishText}
                        onChange={(e) => handleLineEdit(line.id, 'englishText', e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] focus:border-[#E85D3F] focus:outline-none resize-none"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={synthKey === enKey}
                          onClick={() => void handleSynthesizeLine(line, 'english')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#181F2C] hover:bg-[#222B3C] text-[#F1F5F9] border border-white/10 rounded-md cursor-pointer"
                        >
                          {synthKey === enKey ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                          )}
                          {synthesizedTakes[enKey] ? 'Re-take English' : 'Generate English'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleApprove(line.id, 'english')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                            line.englishApproved
                              ? 'bg-[#16A34A]/20 text-[#86EFAC]'
                              : 'text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          {line.englishApproved ? 'Approved' : 'Approve'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add Single Cue Form */}
          <form
            onSubmit={handleAddDialogueLine}
            className="bg-[#121722] border border-white/10 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-2">
              <label htmlFor="cue-char" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Character
              </label>
              <select
                id="cue-char"
                value={newLineCharId}
                onChange={(e) => setNewLineCharId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
              >
                {seriesCast.length === 0 && <option value="">Narrator</option>}
                {seriesCast.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.ttsVoice})
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-1">
              <label htmlFor="cue-start" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Start (s)
              </label>
              <input
                id="cue-start"
                type="number"
                step="0.1"
                value={newLineStart}
                onChange={(e) => setNewLineStart(Number(e.target.value))}
                className="w-full px-2 py-2 text-xs font-mono tabular-nums bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
              />
            </div>
            <div className="md:col-span-1">
              <label htmlFor="cue-end" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                End (s)
              </label>
              <input
                id="cue-end"
                type="number"
                step="0.1"
                value={newLineEnd}
                onChange={(e) => setNewLineEnd(Number(e.target.value))}
                className="w-full px-2 py-2 text-xs font-mono tabular-nums bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
              />
            </div>
            <div className="md:col-span-6">
              <label htmlFor="cue-source" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                Dialogue Line (Original / Subtitle Text)
              </label>
              <input
                id="cue-source"
                type="text"
                value={newLineSource}
                onChange={(e) => setNewLineSource(e.target.value)}
                placeholder="Type line to add to lip-sync script…"
                className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9] placeholder-[#64748B]"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full px-3 py-2 text-xs font-medium bg-[#181F2C] hover:bg-[#222B3C] text-white border border-white/12 rounded-lg cursor-pointer"
              >
                Add Cue
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
