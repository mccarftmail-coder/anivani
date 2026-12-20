import { useRef, useState, type FormEvent } from 'react';
import { Loader2, Lock, Plus, Unlock, Volume2 } from 'lucide-react';
import type { CharacterRole, CharacterVoice, SeriesRecord, TtsVoiceName } from '../types';
import { base64AudioToBlobUrl } from '../utils/dubbing';

const TTS_VOICES: Array<{ name: TtsVoiceName; profile: string }> = [
  { name: 'Puck', profile: 'Bright, agile youthful lead' },
  { name: 'Charon', profile: 'Deep, calm authoritative baritone' },
  { name: 'Kore', profile: 'Clear, expressive composed alto' },
  { name: 'Fenrir', profile: 'Grounded, intense low-mid tenor' },
  { name: 'Zephyr', profile: 'Crisp, lively warm soprano' },
];

interface VoicesViewProps {
  seriesList: SeriesRecord[];
  characters: CharacterVoice[];
  ownerId: string;
  onSaveCharacter: (char: CharacterVoice) => void;
}

export function VoicesView({
  seriesList,
  characters,
  ownerId,
  onSaveCharacter,
}: VoicesViewProps) {
  const [seriesFilter, setSeriesFilter] = useState<string>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [auditioningId, setAuditioningId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [newSeriesId, setNewSeriesId] = useState(seriesList[0]?.id || '');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<CharacterRole>('supporting');
  const [newActor, setNewActor] = useState('');
  const [newVoice, setNewVoice] = useState<TtsVoiceName>('Puck');
  const [newStyle, setNewStyle] = useState('');
  const [newPitch, setNewPitch] = useState('Balanced mid-range');

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const visibleChars = characters.filter(
    (c) => seriesFilter === 'all' || c.seriesId === seriesFilter
  );

  const handleAddCharacter = (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newActor.trim()) {
      setError('Character name and assigned voice actor name are required.');
      return;
    }
    const targetSeriesId = newSeriesId || seriesList[0]?.id || '';
    const record: CharacterVoice = {
      id: `char-${Date.now().toString(36)}`,
      ownerId,
      seriesId: targetSeriesId,
      name: newName.trim(),
      role: newRole,
      voiceActorName: newActor.trim(),
      ttsVoice: newVoice,
      stylePrompt: newStyle.trim() || 'Consistent character cadence across all episodes',
      pitchNote: newPitch.trim() || 'Balanced register',
      hindiLocked: true,
      englishLocked: true,
      firstAppearanceEp: 1,
    };
    onSaveCharacter(record);
    setNewName('');
    setNewActor('');
    setNewStyle('');
    setShowAdd(false);
    setError('');
    setMessage(`${record.name} locked to ${record.voiceActorName} (${record.ttsVoice}).`);
  };

  const handleAudition = async (char: CharacterVoice, lang: 'hindi' | 'english') => {
    setAuditioningId(`${char.id}:${lang}`);
    setError('');
    try {
      const sample =
        lang === 'hindi'
          ? `नमस्ते, मैं ${char.name} हूँ। हर एपिसोड में मेरी आवाज़ यही रहेगी।`
          : `I am ${char.name}. This locked voice stays consistent in every single episode.`;
      const resp = await fetch('/api/agents/synthesize-line', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: sample,
          voice: char.ttsVoice,
          language: lang,
          style: char.stylePrompt,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Voice audition failed.');
      const url = base64AudioToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      if (audioRef.current) audioRef.current.pause();
      const audio = new Audio(url);
      audioRef.current = audio;
      void audio.play().catch(() => {});
      setMessage(`Playing ${lang === 'hindi' ? 'Hindi' : 'English'} audition for ${char.name} (${char.ttsVoice}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to audition voice.');
    } finally {
      setAuditioningId(null);
    }
  };

  return (
    <div className="max-w-[1380px] mx-auto px-5 md:px-8 py-10 pb-16 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-bold text-white">
            Character Voice Lock Registry
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1.5 leading-relaxed">
            Every recurring character is bound to one studio voice actor and voice model so their voice never drifts across episodes or languages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="voice-series-filter" className="sr-only">
            Filter cast by series
          </label>
          <select
            id="voice-series-filter"
            value={seriesFilter}
            onChange={(e) => setSeriesFilter(e.target.value)}
            className="px-3.5 py-2 text-sm bg-[#121722] border border-white/12 rounded-lg text-[#F1F5F9] focus:border-[#E85D3F] focus:outline-none"
          >
            <option value="all">All Series</option>
            {seriesList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowAdd((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#E85D3F] hover:bg-[#D44D30] text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Lock New Character
          </button>
        </div>
      </div>

      {message && (
        <p className="text-xs text-[#BBF7D0] bg-[#16A34A]/12 border border-[#22C55E]/25 rounded-lg px-4 py-2.5">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-[#FCA5A5] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-lg px-4 py-2.5">
          {error}
        </p>
      )}

      {showAdd && (
        <form
          onSubmit={handleAddCharacter}
          className="bg-[#121722] border border-white/12 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        >
          <div className="md:col-span-3">
            <label htmlFor="vc-series" className="block text-xs font-medium text-[#CBD5E1] mb-1">
              Series
            </label>
            <select
              id="vc-series"
              value={newSeriesId}
              onChange={(e) => setNewSeriesId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
            >
              {seriesList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label htmlFor="vc-char" className="block text-xs font-medium text-[#CBD5E1] mb-1">
              Character Name
            </label>
            <input
              id="vc-char"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g., Master Shen"
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="vc-actor" className="block text-xs font-medium text-[#CBD5E1] mb-1">
              Assigned Voice Actor
            </label>
            <input
              id="vc-actor"
              type="text"
              value={newActor}
              onChange={(e) => setNewActor(e.target.value)}
              placeholder="e.g., Vikram Deshmukh"
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="vc-tts" className="block text-xs font-medium text-[#CBD5E1] mb-1">
              Locked Voice Profile
            </label>
            <select
              id="vc-tts"
              value={newVoice}
              onChange={(e) => setNewVoice(e.target.value as TtsVoiceName)}
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
            >
              {TTS_VOICES.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} — {v.profile}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label htmlFor="vc-role" className="block text-xs font-medium text-[#CBD5E1] mb-1">
              Role
            </label>
            <select
              id="vc-role"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as CharacterRole)}
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
            >
              <option value="lead">Lead</option>
              <option value="supporting">Supporting</option>
              <option value="narrator">Narrator</option>
            </select>
          </div>
          <div className="md:col-span-4">
            <label htmlFor="vc-style" className="block text-xs font-medium text-[#CBD5E1] mb-1">
              Acting Direction
            </label>
            <input
              id="vc-style"
              type="text"
              value={newStyle}
              onChange={(e) => setNewStyle(e.target.value)}
              placeholder="Calm, composed, slight gravelly edge"
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="vc-pitch" className="block text-xs font-medium text-[#CBD5E1] mb-1">
              Pitch Note
            </label>
            <input
              id="vc-pitch"
              type="text"
              value={newPitch}
              onChange={(e) => setNewPitch(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B0E14] border border-white/12 rounded-lg text-[#F1F5F9]"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full px-4 py-2 text-sm font-medium bg-[#E85D3F] hover:bg-[#D44D30] text-white rounded-lg cursor-pointer"
            >
              Lock Voice
            </button>
          </div>
        </form>
      )}

      {/* Voice Cast Table */}
      <section className="bg-[#121722] border border-white/10 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs font-medium text-[#94A3B8]">
                <th className="py-3 px-5">Character</th>
                <th className="py-3 px-4">Series</th>
                <th className="py-3 px-4">Voice Actor</th>
                <th className="py-3 px-4">Locked Voice</th>
                <th className="py-3 px-4">Locks</th>
                <th className="py-3 px-5 text-right">Audition</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8 text-sm">
              {visibleChars.map((char) => {
                const seriesTitle =
                  seriesList.find((s) => s.id === char.seriesId)?.title || 'Series';
                return (
                  <tr key={char.id} className="hover:bg-white/[0.025] transition-colors">
                    <td className="py-3.5 px-5 align-top">
                      <p className="font-medium text-[#F1F5F9]">{char.name}</p>
                      <p className="text-xs text-[#94A3B8] mt-0.5 capitalize">
                        {char.role}
                        <span aria-hidden="true" className="mx-1.5 text-[#475569]">·</span>
                        Ep {char.firstAppearanceEp}+
                      </p>
                    </td>
                    <td className="py-3.5 px-4 align-top text-xs text-[#CBD5E1]">{seriesTitle}</td>
                    <td className="py-3.5 px-4 align-top">
                      <p className="text-sm text-[#F1F5F9]">{char.voiceActorName}</p>
                      <p className="text-xs text-[#94A3B8] mt-0.5">{char.pitchNote}</p>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <label htmlFor={`voice-select-${char.id}`} className="sr-only">
                        TTS voice for {char.name}
                      </label>
                      <select
                        id={`voice-select-${char.id}`}
                        value={char.ttsVoice}
                        disabled={char.hindiLocked && char.englishLocked}
                        onChange={(e) =>
                          onSaveCharacter({ ...char, ttsVoice: e.target.value as TtsVoiceName })
                        }
                        className="px-2.5 py-1 text-xs bg-[#0B0E14] border border-white/12 rounded-md text-[#E2E8F0] disabled:opacity-70"
                      >
                        {TTS_VOICES.map((v) => (
                          <option key={v.name} value={v.name}>
                            {v.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            onSaveCharacter({ ...char, hindiLocked: !char.hindiLocked })
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded cursor-pointer ${
                            char.hindiLocked
                              ? 'text-[#86EFAC] bg-[#16A34A]/15'
                              : 'text-[#94A3B8] bg-white/5'
                          }`}
                        >
                          {char.hindiLocked ? (
                            <Lock className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Unlock className="w-3 h-3" aria-hidden="true" />
                          )}
                          HI
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSaveCharacter({ ...char, englishLocked: !char.englishLocked })
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded cursor-pointer ${
                            char.englishLocked
                              ? 'text-[#86EFAC] bg-[#16A34A]/15'
                              : 'text-[#94A3B8] bg-white/5'
                          }`}
                        >
                          {char.englishLocked ? (
                            <Lock className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Unlock className="w-3 h-3" aria-hidden="true" />
                          )}
                          EN
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-5 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={auditioningId === `${char.id}:hindi`}
                          onClick={() => void handleAudition(char, 'hindi')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#181F2C] hover:bg-[#222B3C] text-[#F1F5F9] border border-white/10 rounded-md cursor-pointer"
                        >
                          {auditioningId === `${char.id}:hindi` ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Volume2 className="w-3 h-3" aria-hidden="true" />
                          )}
                          HI
                        </button>
                        <button
                          type="button"
                          disabled={auditioningId === `${char.id}:english`}
                          onClick={() => void handleAudition(char, 'english')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#181F2C] hover:bg-[#222B3C] text-[#F1F5F9] border border-white/10 rounded-md cursor-pointer"
                        >
                          {auditioningId === `${char.id}:english` ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Volume2 className="w-3 h-3" aria-hidden="true" />
                          )}
                          EN
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
