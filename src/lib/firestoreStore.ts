import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  CharacterVoice,
  DialogueLine,
  EpisodeRecord,
  ScoutOpportunity,
  SeriesRecord,
} from '../types';

function mapSeriesDoc(id: string, data: Record<string, unknown>): SeriesRecord {
  return {
    id,
    ownerId: String(data.ownerId || ''),
    title: String(data.title || ''),
    slug: String(data.slug || ''),
    mediaType: data.mediaType === 'donghua' ? 'donghua' : 'anime',
    originCountry: String(data.originCountry || ''),
    releaseYear: Number(data.releaseYear || 2026),
    synopsis: String(data.synopsis || ''),
    posterUrl: String(data.posterUrl || ''),
    backdropUrl: typeof data.backdropUrl === 'string' && data.backdropUrl ? data.backdropUrl : undefined,
    genres: Array.isArray(data.genres) ? (data.genres as string[]) : [],
    targetLanguages: Array.isArray(data.targetLanguages)
      ? (data.targetLanguages as SeriesRecord['targetLanguages'])
      : ['hindi', 'english'],
    status: (data.status as SeriesRecord['status']) || 'in_progress',
    totalEpisodes: Number(data.totalEpisodes || 12),
    publishedHindiCount: Number(data.publishedHindiCount || 0),
    publishedEnglishCount: Number(data.publishedEnglishCount || 0),
    demandNote: String(data.demandNote || ''),
    officialHindiStatus: String(data.officialHindiStatus || ''),
    officialEnglishStatus: String(data.officialEnglishStatus || ''),
    seoTitle: String(data.seoTitle || ''),
    seoDescription: String(data.seoDescription || ''),
    seoKeywords: Array.isArray(data.seoKeywords) ? (data.seoKeywords as string[]) : [],
  };
}

function mapEpisodeDoc(id: string, seriesId: string, d: Record<string, unknown>): EpisodeRecord {
  return {
    id,
    ownerId: String(d.ownerId || ''),
    seriesId,
    number: Number(d.number || 1),
    title: String(d.title || ''),
    durationSec: Number(d.durationSec || 1440),
    sourceLabel: String(d.sourceLabel || ''),
    sourceType: (d.sourceType as EpisodeRecord['sourceType']) || 'upload',
    stage: (d.stage as EpisodeRecord['stage']) || 'queued',
    hindiProgress: Number(d.hindiProgress || 0),
    englishProgress: Number(d.englishProgress || 0),
    lipSyncScore: Number(d.lipSyncScore || 0),
    lineCount: Number(d.lineCount || 0),
    seoTitle: String(d.seoTitle || ''),
    seoDescription: String(d.seoDescription || ''),
    videoUrl: typeof d.videoUrl === 'string' && d.videoUrl ? d.videoUrl : undefined,
    hindiVideoUrl: typeof d.hindiVideoUrl === 'string' && d.hindiVideoUrl ? d.hindiVideoUrl : undefined,
    englishVideoUrl: typeof d.englishVideoUrl === 'string' && d.englishVideoUrl ? d.englishVideoUrl : undefined,
    hindiSubtitleUrl: typeof d.hindiSubtitleUrl === 'string' && d.hindiSubtitleUrl ? d.hindiSubtitleUrl : undefined,
    englishSubtitleUrl: typeof d.englishSubtitleUrl === 'string' && d.englishSubtitleUrl ? d.englishSubtitleUrl : undefined,
    thumbnailUrl: typeof d.thumbnailUrl === 'string' && d.thumbnailUrl ? d.thumbnailUrl : undefined,
  };
}

function mapCharacterDoc(id: string, seriesId: string, d: Record<string, unknown>): CharacterVoice {
  return {
    id,
    ownerId: String(d.ownerId || ''),
    seriesId,
    name: String(d.name || ''),
    role: (d.role as CharacterVoice['role']) || 'supporting',
    voiceActorName: String(d.voiceActorName || ''),
    ttsVoice: (d.ttsVoice as CharacterVoice['ttsVoice']) || 'Kore',
    stylePrompt: String(d.stylePrompt || ''),
    pitchNote: String(d.pitchNote || ''),
    hindiLocked: Boolean(d.hindiLocked),
    englishLocked: Boolean(d.englishLocked),
    firstAppearanceEp: Number(d.firstAppearanceEp || 1),
  };
}

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  email: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        uid,
        displayName: (displayName || 'Member').slice(0, 120),
        email: (email || '').slice(0, 180),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Loads the real public streaming catalog (series, episodes, cast) from Firestore.
 * Safe to call for anonymous visitors without login.
 */
export async function fetchPublicCatalog(): Promise<{
  series: SeriesRecord[];
  episodes: EpisodeRecord[];
  characters: CharacterVoice[];
}> {
  const series: SeriesRecord[] = [];
  const episodes: EpisodeRecord[] = [];
  const characters: CharacterVoice[] = [];

  const seriesSnap = await getDocs(query(collection(db, 'series'), limit(60)));
  seriesSnap.forEach((docSnap) => {
    series.push(mapSeriesDoc(docSnap.id, docSnap.data()));
  });

  await Promise.all(
    series.map(async (s) => {
      try {
        const epsSnap = await getDocs(query(collection(db, `series/${s.id}/episodes`), limit(100)));
        epsSnap.forEach((eDoc) => {
          episodes.push(mapEpisodeDoc(eDoc.id, s.id, eDoc.data()));
        });
      } catch {
        // Ignore subcollection error on single series
      }
      try {
        const charsSnap = await getDocs(query(collection(db, `series/${s.id}/characters`), limit(40)));
        charsSnap.forEach((cDoc) => {
          characters.push(mapCharacterDoc(cDoc.id, s.id, cDoc.data()));
        });
      } catch {
        // Ignore subcollection error on single series
      }
    })
  );

  return { series, episodes, characters };
}

export async function fetchAdminStudioData(uid: string): Promise<{
  series: SeriesRecord[];
  characters: CharacterVoice[];
  episodes: EpisodeRecord[];
  lines: DialogueLine[];
  scoutReports: ScoutOpportunity[];
}> {
  const series: SeriesRecord[] = [];
  const characters: CharacterVoice[] = [];
  const episodes: EpisodeRecord[] = [];
  const lines: DialogueLine[] = [];
  const scoutReports: ScoutOpportunity[] = [];

  try {
    const seriesSnap = await getDocs(query(collection(db, 'series'), limit(60)));
    seriesSnap.forEach((docSnap) => {
      series.push(mapSeriesDoc(docSnap.id, docSnap.data()));
    });

    for (const s of series) {
      const charsPath = `series/${s.id}/characters`;
      try {
        const charsSnap = await getDocs(query(collection(db, charsPath), limit(40)));
        charsSnap.forEach((cDoc) => {
          characters.push(mapCharacterDoc(cDoc.id, s.id, cDoc.data()));
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, charsPath);
      }

      const epsPath = `series/${s.id}/episodes`;
      try {
        const epsSnap = await getDocs(query(collection(db, epsPath), limit(100)));
        epsSnap.forEach((eDoc) => {
          episodes.push(mapEpisodeDoc(eDoc.id, s.id, eDoc.data()));
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, epsPath);
      }

      for (const ep of episodes.filter((e) => e.seriesId === s.id).slice(0, 12)) {
        const linesPath = `series/${s.id}/episodes/${ep.id}/lines`;
        try {
          const linesSnap = await getDocs(query(collection(db, linesPath), limit(60)));
          linesSnap.forEach((lDoc) => {
            const d = lDoc.data();
            lines.push({
              id: lDoc.id,
              ownerId: d.ownerId,
              seriesId: s.id,
              episodeId: ep.id,
              characterId: d.characterId,
              characterName: d.characterName,
              orderIndex: d.orderIndex,
              startSec: d.startSec,
              endSec: d.endSec,
              sourceText: d.sourceText,
              hindiText: d.hindiText,
              englishText: d.englishText,
              directionStyle: d.directionStyle,
              targetSyllables: d.targetSyllables,
              hindiSyllables: d.hindiSyllables,
              englishSyllables: d.englishSyllables,
              hindiApproved: Boolean(d.hindiApproved),
              englishApproved: Boolean(d.englishApproved),
            });
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, linesPath);
        }
      }
    }

    const scoutSnap = await getDocs(
      query(collection(db, 'scoutReports'), where('ownerId', '==', uid), limit(30))
    );
    scoutSnap.forEach((rDoc) => {
      const d = rDoc.data();
      scoutReports.push({
        id: rDoc.id,
        ownerId: d.ownerId,
        title: d.title,
        mediaType: d.mediaType,
        originCountry: d.originCountry,
        demandRegion: d.demandRegion,
        searchDemandNote: d.searchDemandNote,
        officialHindiDub: Boolean(d.officialHindiDub),
        officialEnglishDub: Boolean(d.officialEnglishDub),
        suggestedPriority: d.suggestedPriority,
        sourceUrl: d.sourceUrl,
        addedToQueue: Boolean(d.addedToQueue),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'series');
  }

  return { series, characters, episodes, lines, scoutReports };
}

export async function saveSeriesDoc(uid: string, s: SeriesRecord): Promise<void> {
  const path = `series/${s.id}`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      title: s.title.slice(0, 140),
      slug: s.slug.slice(0, 80),
      mediaType: s.mediaType,
      originCountry: s.originCountry.slice(0, 60),
      releaseYear: Math.round(s.releaseYear),
      synopsis: s.synopsis.slice(0, 1200),
      posterUrl: (s.posterUrl || '').slice(0, 400),
      backdropUrl: (s.backdropUrl || '').slice(0, 400),
      genres: s.genres.slice(0, 8),
      targetLanguages: s.targetLanguages.slice(0, 4),
      status: s.status,
      totalEpisodes: Math.max(1, Math.round(s.totalEpisodes)),
      publishedHindiCount: Math.max(0, Math.round(s.publishedHindiCount)),
      publishedEnglishCount: Math.max(0, Math.round(s.publishedEnglishCount)),
      demandNote: s.demandNote.slice(0, 400),
      officialHindiStatus: s.officialHindiStatus.slice(0, 80),
      officialEnglishStatus: s.officialEnglishStatus.slice(0, 80),
      seoTitle: s.seoTitle.slice(0, 120),
      seoDescription: s.seoDescription.slice(0, 240),
      seoKeywords: s.seoKeywords.slice(0, 12),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'series', s.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSeriesSeoDoc(
  seriesId: string,
  seoTitle: string,
  seoDescription: string,
  seoKeywords: string[]
): Promise<void> {
  const path = `series/${seriesId}`;
  try {
    await updateDoc(doc(db, 'series', seriesId), {
      seoTitle: seoTitle.slice(0, 120),
      seoDescription: seoDescription.slice(0, 240),
      seoKeywords: seoKeywords.slice(0, 12),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCharacterDoc(uid: string, c: CharacterVoice): Promise<void> {
  const path = `series/${c.seriesId}/characters/${c.id}`;
  try {
    await setDoc(doc(db, 'series', c.seriesId, 'characters', c.id), {
      ownerId: uid,
      seriesId: c.seriesId,
      name: c.name.slice(0, 100),
      role: c.role,
      voiceActorName: c.voiceActorName.slice(0, 100),
      ttsVoice: c.ttsVoice,
      stylePrompt: c.stylePrompt.slice(0, 280),
      pitchNote: c.pitchNote.slice(0, 120),
      hindiLocked: Boolean(c.hindiLocked),
      englishLocked: Boolean(c.englishLocked),
      firstAppearanceEp: Math.max(1, Math.round(c.firstAppearanceEp)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveEpisodeDoc(uid: string, e: EpisodeRecord): Promise<void> {
  const path = `series/${e.seriesId}/episodes/${e.id}`;
  try {
    await setDoc(doc(db, 'series', e.seriesId, 'episodes', e.id), {
      ownerId: uid,
      seriesId: e.seriesId,
      number: Math.max(1, Math.round(e.number)),
      title: e.title.slice(0, 140),
      durationSec: Math.max(60, Math.round(e.durationSec)),
      sourceLabel: e.sourceLabel.slice(0, 160),
      sourceType: e.sourceType,
      stage: e.stage,
      hindiProgress: Math.min(100, Math.max(0, Math.round(e.hindiProgress))),
      englishProgress: Math.min(100, Math.max(0, Math.round(e.englishProgress))),
      lipSyncScore: Math.min(100, Math.max(0, Math.round(e.lipSyncScore))),
      lineCount: Math.max(0, Math.round(e.lineCount)),
      seoTitle: e.seoTitle.slice(0, 120),
      seoDescription: e.seoDescription.slice(0, 240),
      videoUrl: (e.videoUrl || '').slice(0, 600),
      hindiVideoUrl: (e.hindiVideoUrl || '').slice(0, 600),
      englishVideoUrl: (e.englishVideoUrl || '').slice(0, 600),
      hindiSubtitleUrl: (e.hindiSubtitleUrl || '').slice(0, 600),
      englishSubtitleUrl: (e.englishSubtitleUrl || '').slice(0, 600),
      thumbnailUrl: (e.thumbnailUrl || '').slice(0, 600),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveDialogueLineDoc(uid: string, l: DialogueLine): Promise<void> {
  const path = `series/${l.seriesId}/episodes/${l.episodeId}/lines/${l.id}`;
  try {
    await setDoc(doc(db, 'series', l.seriesId, 'episodes', l.episodeId, 'lines', l.id), {
      ownerId: uid,
      seriesId: l.seriesId,
      episodeId: l.episodeId,
      characterId: l.characterId,
      characterName: l.characterName.slice(0, 100),
      orderIndex: Math.round(l.orderIndex),
      startSec: Number(l.startSec),
      endSec: Number(l.endSec),
      sourceText: l.sourceText.slice(0, 500),
      hindiText: l.hindiText.slice(0, 500),
      englishText: l.englishText.slice(0, 500),
      directionStyle: l.directionStyle.slice(0, 200),
      targetSyllables: Math.max(1, Math.round(l.targetSyllables)),
      hindiSyllables: Math.max(0, Math.round(l.hindiSyllables)),
      englishSyllables: Math.max(0, Math.round(l.englishSyllables)),
      hindiApproved: Boolean(l.hindiApproved),
      englishApproved: Boolean(l.englishApproved),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveScoutReportDoc(uid: string, r: ScoutOpportunity): Promise<void> {
  const path = `scoutReports/${r.id}`;
  try {
    await setDoc(doc(db, 'scoutReports', r.id), {
      ownerId: uid,
      title: r.title.slice(0, 140),
      mediaType: r.mediaType,
      originCountry: r.originCountry.slice(0, 60),
      demandRegion: r.demandRegion.slice(0, 100),
      searchDemandNote: r.searchDemandNote.slice(0, 360),
      officialHindiDub: Boolean(r.officialHindiDub),
      officialEnglishDub: Boolean(r.officialEnglishDub),
      suggestedPriority: r.suggestedPriority,
      sourceUrl: (r.sourceUrl || '').slice(0, 400),
      addedToQueue: Boolean(r.addedToQueue),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateScoutReportQueueStatus(
  reportId: string,
  addedToQueue: boolean
): Promise<void> {
  const path = `scoutReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'scoutReports', reportId), {
      addedToQueue: Boolean(addedToQueue),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
