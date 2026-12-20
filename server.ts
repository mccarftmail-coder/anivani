import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { computeNextRunAt, isSchedulerRunDue } from './src/utils/scheduler.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'mccarftmail@gmail.com').trim().toLowerCase();
const SCHEDULER_FILE = path.resolve(__dirname, '.anivani-scheduler.json');
const FIREBASE_CONFIG_FILE = path.resolve(__dirname, 'firebase-applet-config.json');
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');
const ALLOWED_UPLOAD_EXTS = new Set([
  '.mp4',
  '.webm',
  '.mov',
  '.m4v',
  '.vtt',
  '.srt',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
]);
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024; // 500 MB

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

let firebaseWebApiKey = process.env.FIREBASE_API_KEY || '';
try {
  if (!firebaseWebApiKey && fs.existsSync(FIREBASE_CONFIG_FILE)) {
    const parsedCfg = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_FILE, 'utf-8'));
    if (typeof parsedCfg.apiKey === 'string') {
      firebaseWebApiKey = parsedCfg.apiKey;
    }
  }
} catch {
  firebaseWebApiKey = '';
}

// Shared Gemini clients initialized strictly server-side
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Audio/TTS requires v1beta for gemini-3.8-flash-lite-tts and gemini-3.8-flash-tts
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const VALID_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

interface ScoutItem {
  id: string;
  ownerId: string;
  title: string;
  mediaType: 'anime' | 'donghua';
  originCountry: string;
  demandRegion: string;
  searchDemandNote: string;
  officialHindiDub: boolean;
  officialEnglishDub: boolean;
  suggestedPriority: 'high' | 'medium' | 'watch';
  sourceUrl?: string;
  sourceTitle?: string;
  addedToQueue: boolean;
}

interface SchedulerRunRecord {
  id: string;
  trigger: 'daily' | 'manual';
  startedAt: string;
  finishedAt: string;
  status: 'completed' | 'failed';
  discoveredCount: number;
  titles: string[];
  sources: Array<{ url: string; title?: string }>;
  error?: string;
}

interface SchedulerState {
  enabled: boolean;
  intervalHours: number;
  mediaType: 'all' | 'anime' | 'donghua';
  region: string;
  focusQuery: string;
  running: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  history: SchedulerRunRecord[];
  latestOpportunities: ScoutItem[];
}

function defaultSchedulerState(): SchedulerState {
  return {
    enabled: true,
    intervalHours: 24,
    mediaType: 'all',
    region: 'India & South Asia',
    focusQuery: '',
    running: false,
    lastRunAt: null,
    nextRunAt: computeNextRunAt(true, 24, null),
    history: [],
    latestOpportunities: [],
  };
}

function loadSchedulerState(): SchedulerState {
  try {
    if (fs.existsSync(SCHEDULER_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SCHEDULER_FILE, 'utf-8')) as Partial<SchedulerState>;
      const enabled = parsed.enabled !== undefined ? Boolean(parsed.enabled) : true;
      const intervalHours =
        Number.isFinite(Number(parsed.intervalHours)) && Number(parsed.intervalHours) >= 1
          ? Math.min(168, Math.round(Number(parsed.intervalHours)))
          : 24;
      const lastRunAt = typeof parsed.lastRunAt === 'string' ? parsed.lastRunAt : null;
      return {
        enabled,
        intervalHours,
        mediaType:
          parsed.mediaType === 'anime' || parsed.mediaType === 'donghua' ? parsed.mediaType : 'all',
        region: typeof parsed.region === 'string' && parsed.region.trim() ? parsed.region.trim().slice(0, 80) : 'India & South Asia',
        focusQuery: typeof parsed.focusQuery === 'string' ? parsed.focusQuery.trim().slice(0, 200) : '',
        running: false,
        lastRunAt,
        nextRunAt: computeNextRunAt(enabled, intervalHours, lastRunAt),
        history: Array.isArray(parsed.history) ? parsed.history.slice(0, 20) : [],
        latestOpportunities: Array.isArray(parsed.latestOpportunities)
          ? parsed.latestOpportunities.slice(0, 24)
          : [],
      };
    }
  } catch {
    // Fall back to clean initial state if file is unreadable
  }
  return defaultSchedulerState();
}

let schedulerState: SchedulerState = loadSchedulerState();

function persistSchedulerState(): void {
  try {
    fs.writeFileSync(SCHEDULER_FILE, JSON.stringify(schedulerState, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist scheduler state:', err);
  }
}

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured. Please check your key in the Settings > Secrets panel.',
    });
    return false;
  }
  return true;
}

function getApiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'API key rejected or invalid. Please check your key in the Settings > Secrets panel.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'API quota reached. Please wait a moment or switch to a billing-enabled API key in Settings > Secrets.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      message: 'Requested Gemini model was not found for this endpoint configuration.',
    };
  }
  return {
    status: 500,
    message: raw || 'Unexpected server error while calling Gemini API.',
  };
}

function extractJsonBlock(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const startArr = candidate.indexOf('[');
    const endArr = candidate.lastIndexOf(']');
    if (startArr !== -1 && endArr > startArr) {
      return JSON.parse(candidate.slice(startArr, endArr + 1));
    }
    const startObj = candidate.indexOf('{');
    const endObj = candidate.lastIndexOf('}');
    if (startObj !== -1 && endObj > startObj) {
      return JSON.parse(candidate.slice(startObj, endObj + 1));
    }
    throw new Error('Could not parse structured JSON from model response.');
  }
}

function safeString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

/**
 * Verifies Firebase Auth Bearer ID token via Google Identity Toolkit REST endpoint
 * and enforces exact verified admin email ownership.
 */
async function verifyAdminRequest(req: Request, res: Response): Promise<{ uid: string; email: string } | null> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match ? match[1].trim() : '';

  if (!idToken) {
    res.status(401).json({ error: 'Admin sign-in required. Please sign in at /admin.' });
    return null;
  }

  if (!firebaseWebApiKey) {
    res.status(503).json({ error: 'Firebase API key is unavailable on server.' });
    return null;
  }

  try {
    const lookupResp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupResp.ok) {
      res.status(401).json({ error: 'Invalid or expired admin session token.' });
      return null;
    }
    const lookupData = (await lookupResp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const account = lookupData.users?.[0];
    if (!account?.email || !account.emailVerified) {
      res.status(403).json({ error: 'Verified admin Google account required.' });
      return null;
    }
    if (account.email.trim().toLowerCase() !== ADMIN_EMAIL) {
      res.status(403).json({ error: 'Access denied: account is not authorized as an AniVani admin.' });
      return null;
    }
    return { uid: account.localId || 'admin', email: account.email };
  } catch {
    res.status(502).json({ error: 'Could not verify admin session with authentication service.' });
    return null;
  }
}

/**
 * Shared real Google Search-grounded Demand Scout execution used by both manual scans
 * and the real daily backend scheduler.
 */
async function executeDemandScout(opts: {
  mediaType: 'all' | 'anime' | 'donghua';
  region: string;
  query: string;
  ownerId: string;
}): Promise<{ opportunities: ScoutItem[]; sources: Array<{ url: string; title?: string }> }> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }

  const scopeDesc =
    opts.mediaType === 'anime'
      ? 'Japanese anime series'
      : opts.mediaType === 'donghua'
        ? 'Chinese donghua series'
        : 'popular Japanese anime and Chinese donghua series';

  const prompt = [
    `Use live web search to identify 6 ${scopeDesc} that viewers in ${opts.region} are actively searching for with Hindi dub or English dub requests, where an official Hindi dub (and/or official English dub) is NOT widely available or remains incomplete.`,
    opts.query ? `Focus specifically on: ${opts.query}.` : '',
    `Verify official dub status conservatively (do not guess). Return ONLY a JSON array (no extra prose outside the JSON code block) where each item has these exact fields:`,
    `- "title": string (official English or common title)`,
    `- "mediaType": "anime" | "donghua"`,
    `- "originCountry": string (e.g. "Japan" or "China")`,
    `- "demandRegion": string`,
    `- "searchDemandNote": string (1 concise sentence explaining why viewers want this dub and what is missing)`,
    `- "officialHindiDub": boolean`,
    `- "officialEnglishDub": boolean`,
    `- "suggestedPriority": "high" | "medium" | "watch"`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction:
      'You are a careful anime and donghua localization market researcher. Only return verified series with accurate official Hindi/English dub status based on live web search.',
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const sources: Array<{ url: string; title?: string }> = [];
  const seenUrls = new Set<string>();
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
              seenUrls.add(ann.url);
              sources.push({ url: ann.url, title: ann.title });
            }
          }
        }
      }
    }
  }

  const rawText = interaction.output_text ?? '';
  const parsed = extractJsonBlock(rawText);
  const arr = Array.isArray(parsed) ? parsed : [];

  const opportunities: ScoutItem[] = arr.slice(0, 8).map((item, idx) => {
    const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const mediaType = rec.mediaType === 'donghua' ? 'donghua' : 'anime';
    const priority =
      rec.suggestedPriority === 'high' || rec.suggestedPriority === 'watch'
        ? rec.suggestedPriority
        : 'medium';
    const matchedSource = sources[idx % Math.max(sources.length, 1)];
    return {
      id: `scout-${Date.now().toString(36)}-${idx}`,
      ownerId: opts.ownerId,
      title: safeString(rec.title, 120) || 'Untitled Series',
      mediaType,
      originCountry:
        safeString(rec.originCountry, 60) || (mediaType === 'donghua' ? 'China' : 'Japan'),
      demandRegion: safeString(rec.demandRegion, 80) || opts.region,
      searchDemandNote:
        safeString(rec.searchDemandNote, 280) ||
        'Strong viewer demand reported for Hindi and English dubbed audio.',
      officialHindiDub: Boolean(rec.officialHindiDub),
      officialEnglishDub: Boolean(rec.officialEnglishDub),
      suggestedPriority: priority,
      sourceUrl: matchedSource?.url,
      sourceTitle: matchedSource?.title,
      addedToQueue: false,
    };
  });

  return { opportunities, sources: sources.slice(0, 10) };
}

async function runDailySchedulerJob(trigger: 'daily' | 'manual', ownerId = 'admin-scheduler'): Promise<SchedulerRunRecord> {
  if (schedulerState.running) {
    throw new Error('A backend scout job is already running.');
  }

  const startedAt = new Date().toISOString();
  schedulerState.running = true;
  try {
    const result = await executeDemandScout({
      mediaType: schedulerState.mediaType,
      region: schedulerState.region,
      query: schedulerState.focusQuery,
      ownerId,
    });
    const finishedAt = new Date().toISOString();
    const record: SchedulerRunRecord = {
      id: `run-${Date.now().toString(36)}`,
      trigger,
      startedAt,
      finishedAt,
      status: 'completed',
      discoveredCount: result.opportunities.length,
      titles: result.opportunities.map((o) => o.title),
      sources: result.sources,
    };

    const existingTitles = new Set(schedulerState.latestOpportunities.map((o) => o.title.toLowerCase()));
    const fresh = result.opportunities.filter((o) => !existingTitles.has(o.title.toLowerCase()));
    schedulerState.latestOpportunities = [...fresh, ...schedulerState.latestOpportunities].slice(0, 24);
    schedulerState.history = [record, ...schedulerState.history].slice(0, 20);
    schedulerState.lastRunAt = finishedAt;
    schedulerState.nextRunAt = computeNextRunAt(
      schedulerState.enabled,
      schedulerState.intervalHours,
      schedulerState.lastRunAt
    );
    return record;
  } catch (err) {
    const finishedAt = new Date().toISOString();
    const message = err instanceof Error ? err.message : String(err);
    const record: SchedulerRunRecord = {
      id: `run-${Date.now().toString(36)}`,
      trigger,
      startedAt,
      finishedAt,
      status: 'failed',
      discoveredCount: 0,
      titles: [],
      sources: [],
      error: message,
    };
    schedulerState.history = [record, ...schedulerState.history].slice(0, 20);
    schedulerState.lastRunAt = finishedAt;
    schedulerState.nextRunAt = computeNextRunAt(
      schedulerState.enabled,
      schedulerState.intervalHours,
      schedulerState.lastRunAt
    );
    return record;
  } finally {
    schedulerState.running = false;
    persistSchedulerState();
  }
}

// Check every 15 minutes whether a real daily backend job is due
setInterval(() => {
  if (
    process.env.GEMINI_API_KEY &&
    isSchedulerRunDue({
      enabled: schedulerState.enabled,
      running: schedulerState.running,
      intervalHours: schedulerState.intervalHours,
      lastRunAt: schedulerState.lastRunAt,
    })
  ) {
    void runDailySchedulerJob('daily').catch((err) => {
      console.error('Daily scheduler job error:', err);
    });
  }
}, 15 * 60 * 1000);

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    acceptRanges: true,
    dotfiles: 'deny',
    maxAge: '1h',
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.vtt')) {
        res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      } else if (filePath.endsWith('.srt')) {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  })
);

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// Admin-only persistent streaming file upload for authorized videos, subtitles, and artwork
app.post('/api/admin/upload', async (req: Request, res: Response) => {
  const admin = await verifyAdminRequest(req, res);
  if (!admin) return;

  const rawName = String(req.headers['x-file-name'] || 'upload.mp4');
  const decodedName = (() => {
    try {
      return decodeURIComponent(rawName);
    } catch {
      return rawName;
    }
  })();
  const baseName = path.basename(decodedName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(baseName).toLowerCase();

  if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
    res.status(400).json({
      error: `Unsupported file type (${ext || 'unknown'}). Allowed: mp4, webm, mov, m4v, vtt, srt, jpg, png, webp.`,
    });
    return;
  }

  const safeStem = path.basename(baseName, ext).slice(0, 48) || 'media';
  const finalName = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${safeStem}${ext}`;
  const destPath = path.resolve(UPLOADS_DIR, finalName);

  // Path traversal defense
  if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload destination path.' });
    return;
  }

  let receivedBytes = 0;
  let aborted = false;
  const writeStream = fs.createWriteStream(destPath);

  const cleanupFile = () => {
    try {
      if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
    } catch {
      // Ignore cleanup errors
    }
  };

  req.on('data', (chunk: Buffer) => {
    if (aborted) return;
    receivedBytes += chunk.length;
    if (receivedBytes > MAX_UPLOAD_BYTES) {
      aborted = true;
      writeStream.destroy();
      cleanupFile();
      res.status(413).json({ error: 'File exceeds the 500 MB upload limit.' });
    }
  });

  req.on('aborted', () => {
    aborted = true;
    writeStream.destroy();
    cleanupFile();
  });

  writeStream.on('error', () => {
    if (aborted) return;
    aborted = true;
    cleanupFile();
    res.status(500).json({ error: 'Could not save uploaded file to server.' });
  });

  writeStream.on('finish', () => {
    if (aborted) return;
    res.json({
      url: `/uploads/${finalName}`,
      fileName: baseName,
      bytes: receivedBytes,
    });
  });

  req.pipe(writeStream);
});

// Admin-only backend daily scheduler endpoints
app.get('/api/admin/scheduler', async (req: Request, res: Response) => {
  const admin = await verifyAdminRequest(req, res);
  if (!admin) return;
  schedulerState.nextRunAt = computeNextRunAt(
    schedulerState.enabled,
    schedulerState.intervalHours,
    schedulerState.lastRunAt
  );
  res.json(schedulerState);
});

app.post('/api/admin/scheduler/config', async (req: Request, res: Response) => {
  const admin = await verifyAdminRequest(req, res);
  if (!admin) return;

  if (typeof req.body?.enabled === 'boolean') {
    schedulerState.enabled = req.body.enabled;
  }
  if (req.body?.intervalHours !== undefined) {
    const num = Number(req.body.intervalHours);
    if (Number.isFinite(num) && num >= 1 && num <= 168) {
      schedulerState.intervalHours = Math.round(num);
    }
  }
  if (req.body?.mediaType === 'all' || req.body?.mediaType === 'anime' || req.body?.mediaType === 'donghua') {
    schedulerState.mediaType = req.body.mediaType;
  }
  if (typeof req.body?.region === 'string' && req.body.region.trim()) {
    schedulerState.region = req.body.region.trim().slice(0, 80);
  }
  if (typeof req.body?.focusQuery === 'string') {
    schedulerState.focusQuery = req.body.focusQuery.trim().slice(0, 200);
  }

  schedulerState.nextRunAt = computeNextRunAt(
    schedulerState.enabled,
    schedulerState.intervalHours,
    schedulerState.lastRunAt
  );
  persistSchedulerState();
  res.json(schedulerState);
});

app.post('/api/admin/scheduler/run-now', async (req: Request, res: Response) => {
  const admin = await verifyAdminRequest(req, res);
  if (!admin) return;
  if (!ensureApiKey(res)) return;

  try {
    const run = await runDailySchedulerJob('manual', admin.uid);
    res.json({ run, state: schedulerState });
  } catch (err) {
    const info = getApiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 1. Admin Demand Scout Agent (Google Search Grounding)
app.post('/api/agents/scout', async (req: Request, res: Response) => {
  const admin = await verifyAdminRequest(req, res);
  if (!admin) return;
  if (!ensureApiKey(res)) return;

  const mediaType =
    req.body?.mediaType === 'anime' || req.body?.mediaType === 'donghua'
      ? req.body.mediaType
      : 'all';
  const focusQuery = safeString(req.body?.query || '', 240);
  const region = safeString(req.body?.region || 'India & Global South Asia', 80);

  try {
    const result = await executeDemandScout({
      mediaType,
      region,
      query: focusQuery,
      ownerId: admin.uid,
    });
    res.json(result);
  } catch (err) {
    const info = getApiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 2. Admin Script & Lip-Sync Adaptation Agent
app.post('/api/agents/adapt-script', async (req: Request, res: Response) => {
  const admin = await verifyAdminRequest(req, res);
  if (!admin) return;
  if (!ensureApiKey(res)) return;

  const seriesTitle = safeString(req.body?.seriesTitle, 140);
  const episodeTitle = safeString(req.body?.episodeTitle, 140);
  const toneNote = safeString(req.body?.toneNote, 200);
  const rawLines = Array.isArray(req.body?.lines) ? req.body.lines.slice(0, 30) : [];

  if (rawLines.length === 0) {
    res.status(400).json({ error: 'Provide at least one dialogue line to adapt.' });
    return;
  }

  const normalizedLines = rawLines.map((line: Record<string, unknown>, idx: number) => {
    const startSec = Number.isFinite(Number(line.startSec)) ? Number(line.startSec) : idx * 4;
    const endSec = Number.isFinite(Number(line.endSec)) ? Number(line.endSec) : startSec + 3.2;
    const duration = Math.max(0.6, endSec - startSec);
    const targetSyllables =
      Number.isFinite(Number(line.targetSyllables)) && Number(line.targetSyllables) > 0
        ? Math.round(Number(line.targetSyllables))
        : Math.max(3, Math.round(duration * 4.2));
    return {
      id: safeString(line.id, 80) || `line-${idx + 1}`,
      characterName: safeString(line.characterName, 80) || 'Speaker',
      startSec,
      endSec,
      targetSyllables,
      sourceText: safeString(line.sourceText, 400),
    };
  });

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        `Adapt the following anime/donghua episode dialogue lines for "${seriesTitle}" (${episodeTitle}) into lip-synced Hindi (natural spoken Devanagari script, keeping iconic terms natural) AND crisp natural English dub lines.`,
        toneNote ? `Tone & studio direction: ${toneNote}` : '',
        `CRITICAL LIP-SYNC RULE: Match each line's targetSyllables closely (±15%) so voice actors can match original mouth flaps without rushing or awkward pauses.`,
        `Lines to adapt:\n${JSON.stringify(normalizedLines, null, 2)}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      system_instruction:
        'You are a senior anime and donghua ADR (Automated Dialogue Replacement) lip-sync script adapter fluent in Hindi and English. Adapt dialogue for natural mouth-flap timing, emotional beat, and spoken cadence rather than stiff literal translation.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            adaptedLines: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  hindiText: {
                    type: 'string',
                    description: 'Natural spoken Hindi line in Devanagari matched to target syllables.',
                  },
                  englishText: {
                    type: 'string',
                    description: 'Natural spoken English dub line matched to target syllables.',
                  },
                  directionStyle: {
                    type: 'string',
                    description: 'Concise acting cue for the voice actor (3-6 words).',
                  },
                },
                required: ['id', 'hindiText', 'englishText', 'directionStyle'],
              },
            },
          },
          required: ['adaptedLines'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"adaptedLines":[]}');
    res.json(parsed);
  } catch (err) {
    const info = getApiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 3. Single-Line Dub Take Synthesis (Locked Character Voice) — used in player & studio
app.post('/api/agents/synthesize-line', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  const text = safeString(req.body?.text, 600);
  const voice = safeString(req.body?.voice, 24);
  const language = req.body?.language === 'hindi' ? 'hindi' : 'english';
  const style = safeString(req.body?.style, 180) || 'Natural anime voice acting performance';

  if (!text) {
    res.status(400).json({ error: 'Dialogue line text is required for synthesis.' });
    return;
  }

  const chosenVoice = VALID_VOICES.has(voice) ? voice : 'Kore';
  const langTag = language === 'hindi' ? 'hi-IN' : 'en-US';

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              style:
                language === 'hindi'
                  ? `${style}. Clear natural Hindi anime dubbing cadence with expressive mouth-flap pacing.`
                  : `${style}. Clear natural English anime dubbing cadence with expressive pacing.`,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: langTag,
            voice: chosenVoice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Voice synthesis did not return audio data.' });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
      voice: chosenVoice,
      language,
    });
  } catch (err) {
    const info = getApiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 4. Admin Multi-Speaker Scene Synthesis (Consistent Locked Cast)
app.post('/api/agents/synthesize-scene', async (req: Request, res: Response) => {
  const admin = await verifyAdminRequest(req, res);
  if (!admin) return;
  if (!ensureApiKey(res)) return;

  const language = req.body?.language === 'hindi' ? 'hindi' : 'english';
  const rawTurns = Array.isArray(req.body?.turns) ? req.body.turns.slice(0, 12) : [];

  if (rawTurns.length === 0) {
    res.status(400).json({ error: 'At least one dialogue turn is required.' });
    return;
  }

  const speakerVoiceMap = new Map<string, string>();
  const validTurns = rawTurns
    .map((t: Record<string, unknown>) => {
      const speaker = safeString(t.characterName, 60) || 'Speaker';
      const text = safeString(t.text, 400);
      const voiceCandidate = safeString(t.voice, 24);
      const voice = VALID_VOICES.has(voiceCandidate) ? voiceCandidate : 'Kore';
      const style = safeString(t.style, 160) || 'Expressive anime dubbing performance';
      if (text && !speakerVoiceMap.has(speaker)) {
        speakerVoiceMap.set(speaker, voice);
      }
      return { speaker, text, style };
    })
    .filter((t: { text: string }) => t.text.length > 0);

  if (validTurns.length === 0) {
    res.status(400).json({ error: 'No non-empty dialogue lines provided.' });
    return;
  }

  const speakersConfig = Array.from(speakerVoiceMap.entries()).map(([speaker, voice]) => ({
    speaker,
    voice,
  }));

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-tts',
      input: validTurns.map((t: { speaker: string; text: string; style: string }) => ({
        type: 'text',
        text: `${t.speaker}: ${t.text}`,
        annotations: [
          {
            type: 'speech_metadata',
            speaker: t.speaker,
            style:
              language === 'hindi'
                ? `${t.style}. Spoken Hindi anime dubbing performance.`
                : `${t.style}. Spoken English anime dubbing performance.`,
          },
        ],
      })),
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: {
          speakers: speakersConfig,
        },
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Multi-speaker scene synthesis did not return audio data.' });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
      speakers: speakersConfig,
      language,
    });
  } catch (err) {
    const info = getApiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 5. Admin SEO & Discovery Metadata Agent
app.post('/api/agents/generate-seo', async (req: Request, res: Response) => {
  const admin = await verifyAdminRequest(req, res);
  if (!admin) return;
  if (!ensureApiKey(res)) return;

  const title = safeString(req.body?.title, 140);
  const mediaType = req.body?.mediaType === 'donghua' ? 'donghua' : 'anime';
  const synopsis = safeString(req.body?.synopsis, 600);
  const languages = Array.isArray(req.body?.languages)
    ? req.body.languages.map((l: unknown) => safeString(l, 20)).filter(Boolean)
    : ['Hindi', 'English'];
  const episodeNumber = req.body?.episodeNumber ? Number(req.body.episodeNumber) : undefined;
  const episodeTitle = safeString(req.body?.episodeTitle, 140);

  if (!title) {
    res.status(400).json({ error: 'Series title is required to generate SEO metadata.' });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        `Generate a high-ranking SEO package for the brand "AniVani" featuring the ${mediaType} series "${title}"${episodeNumber ? `, Episode ${episodeNumber}: "${episodeTitle}"` : ''}.`,
        `Available dubbed languages: ${languages.join(', ')}.`,
        `Synopsis: ${synopsis}`,
        `Target viewers searching for Hindi dub and English dub releases (e.g. "${title} Hindi dub", "${title} English dub", "${mediaType} in Hindi"). Keep seoTitle strictly 35-60 characters and seoDescription strictly 120-158 characters with a clear call to action.`,
      ].join('\n'),
      system_instruction:
        'You are a technical SEO strategist specializing in anime and donghua streaming discovery across India and global English audiences. Produce clean, search-intent-accurate titles, descriptions, bilingual keyword phrases, and helpful FAQ answers without clickbait.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            seoTitle: { type: 'string' },
            seoDescription: { type: 'string' },
            seoKeywords: {
              type: 'array',
              items: { type: 'string' },
            },
            ogTitle: { type: 'string' },
            ogDescription: { type: 'string' },
            episodeSummary: { type: 'string' },
            faqItems: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  answer: { type: 'string' },
                },
                required: ['question', 'answer'],
              },
            },
          },
          required: [
            'seoTitle',
            'seoDescription',
            'seoKeywords',
            'ogTitle',
            'ogDescription',
            'episodeSummary',
            'faqItems',
          ],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    res.json(parsed);
  } catch (err) {
    const info = getApiErrorMessage(err);
    res.status(info.status).json({ error: info.message });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AniVani server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
