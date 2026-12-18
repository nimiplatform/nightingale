import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import {
  clampVocalMidi,
  normalizeSingerRole,
  parseLrcTimestamp,
  parseNoteNameToMidi,
} from '@/core/karaoke';
import type { KaraokeSong, Locale, LrcLine } from '@/core/types';
import {
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  requireNimiRuntime,
  type NimiRequireRuntimeBlockedResult,
  type RequireRuntimeFn,
} from './runtime';

export const VOCAL_COACH_SLOT_ID = 'vocal_coach';
export const COACH_MAX_TOKENS = 2400;

export const SAMPLE_SONG_PROMPT =
  'Write an upbeat 112 BPM synth-pop karaoke duet in G Major with timestamped LRC lines, target melody notes, and 2 vocal breath tips';

export interface AiKaraokeDraft {
  readonly title: string;
  readonly artist: string;
  readonly bpm: number;
  readonly key: string;
  readonly vocalTips: readonly string[];
  readonly lrcLines: readonly LrcLine[];
  readonly durationSec: number;
  readonly rawText: string;
}

export type VocalCoachOutcome =
  | { readonly status: 'completed'; readonly song: AiKaraokeDraft }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | {
      readonly status: 'connection-required';
      readonly blocked: NimiRequireRuntimeBlockedResult;
    }
  | {
      readonly status: 'failed';
      readonly message: string;
      readonly partialText: string;
    };

export interface VocalCoachRequestContext {
  readonly prompt: string;
  readonly activeSongTitle?: string;
  readonly activeSongKey?: string;
  readonly locale?: Locale;
}

export function buildVocalCoachMessages(
  context: VocalCoachRequestContext,
): readonly NimiLocalAppTextMessage[] {
  const langInstruction =
    context.locale === 'zh'
      ? 'Write the song title, karaoke lyrics, and vocalTips in natural Simplified Chinese (keep musical key names like G Major / A Minor standard).'
      : 'Write the song title, catchy singable karaoke lyrics, and vocalTips in crisp, natural English.';

  const systemText = [
    'You are Nightingale AI Karaoke Songwriter & Vocal Coach — a pop songwriter, duet arranger, and certified vocal coach.',
    'Compose an original, catchy, singable karaoke song with synchronized timestamped LRC lines, realistic vocal target MIDI pitches, and practical vocal breath tips.',
    langInstruction,
    'Use comfortable singing MIDI pitch numbers between 55 (G3) and 76 (E5), where Middle C = 60.',
    'Assign each line a singer role: "A", "B", or "All".',
    'Return ONLY a single valid JSON object matching this exact schema (no prose outside JSON):',
    '{',
    '  "title": "Neon Horizon",',
    '  "artist": "Nightingale AI Duet",',
    '  "bpm": 112,',
    '  "key": "G Major",',
    '  "vocalTips": [',
    '    "Take a relaxed diaphragmatic breath two beats before the chorus leap.",',
    '    "Keep vowels bright and open on high notes while blending harmony on All lines."',
    '  ],',
    '  "lrcLines": [',
    '    {',
    '      "timeSec": 2.0,',
    '      "text": "City lights shimmer across the midnight floor",',
    '      "targetMidi": 67,',
    '      "singer": "A"',
    '    }',
    '  ]',
    '}',
  ].join('\n');

  const userLines = [
    `Karaoke Song / Vocal Goal: ${context.prompt.trim()}`,
    ...(context.activeSongTitle
      ? [`Current Song on Stage: ${context.activeSongTitle} (${context.activeSongKey ?? 'G Major'})`]
      : []),
    'Include 8 to 14 well-paced lyric lines spaced every 2.8 to 4.2 seconds (starting near 2.0s) so it is immediately fun to sing on the Nightingale teleprompter.',
  ];

  return [
    { role: 'system', text: systemText },
    { role: 'user', text: userLines.join('\n') },
  ];
}

function extractBalancedJsonObject(raw: string): string | null {
  const fenceMatch = /```(?:json)?\s*(\{[\s\S]*?\})\s*```/iu.exec(raw);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1];
  }

  const start = raw.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return raw.slice(start, i + 1);
      }
    }
  }

  return null;
}

function normalizeTimeSec(raw: unknown, fallbackIndex: number): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.round(raw * 1000) / 1000);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric)) {
      return Math.max(0, Math.round(numeric * 1000) / 1000);
    }
    const bracketed = trimmed.startsWith('[') ? trimmed : `[${trimmed}]`;
    const parsedTs = parseLrcTimestamp(bracketed);
    if (parsedTs !== null) return parsedTs;
  }
  if (fallbackIndex >= 0) {
    return Math.round((2 + fallbackIndex * 3.4) * 100) / 100;
  }
  return null;
}

function normalizeTargetMidi(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return clampVocalMidi(raw);
  }
  if (typeof raw === 'string') {
    const numeric = Number(raw.trim());
    if (Number.isFinite(numeric)) {
      return clampVocalMidi(numeric);
    }
    const parsed = parseNoteNameToMidi(raw);
    if (parsed !== null) return parsed;
  }
  return 67;
}

export function sanitizeKaraokeLrcLines(rawLines: unknown, idPrefix: string = 'ai-line'): LrcLine[] {
  if (!Array.isArray(rawLines)) return [];
  const out: LrcLine[] = [];

  rawLines.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const text =
      typeof rec.text === 'string'
        ? rec.text.trim()
        : typeof rec.lyric === 'string'
          ? rec.lyric.trim()
          : '';
    if (!text) return;

    const timeSec = normalizeTimeSec(rec.timeSec ?? rec.time ?? rec.timestamp, index);
    if (timeSec === null) return;

    const targetMidi = normalizeTargetMidi(rec.targetMidi ?? rec.midi ?? rec.note);
    const singer = normalizeSingerRole(rec.singer ?? rec.part);

    out.push({
      id: `${idPrefix}-${index}-${Math.round(timeSec * 100)}`,
      timeSec,
      text: text.slice(0, 180),
      targetMidi,
      singer,
    });
  });

  out.sort((a, b) => a.timeSec - b.timeSec);
  return out;
}

/**
 * Parses and sanitizes the AI Vocal Coach JSON response into a playable `AiKaraokeDraft`.
 * Clamps BPM to [50, 220], vocal target MIDI pitches to [45, 88], normalizes singer parts
 * (`A` | `B` | `All`), and rejects responses with invalid JSON or no lyric lines.
 */
export function parseAiKaraokeResponse(rawText: string): AiKaraokeDraft {
  const trimmed = rawText.trim();
  const jsonBlock = extractBalancedJsonObject(trimmed);
  if (!jsonBlock) {
    throw new Error('AI_SONG_INVALID_JSON');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonBlock);
  } catch {
    throw new Error('AI_SONG_INVALID_JSON');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI_SONG_INVALID_JSON');
  }

  const rec = parsed as Record<string, unknown>;
  const lrcLines = sanitizeKaraokeLrcLines(rec.lrcLines ?? rec.lines, 'ai-lrc');
  if (lrcLines.length === 0) {
    throw new Error('AI_SONG_NO_LINES');
  }

  const title =
    typeof rec.title === 'string' && rec.title.trim()
      ? rec.title.trim().slice(0, 96)
      : 'AI Custom Karaoke Track';
  const artist =
    typeof rec.artist === 'string' && rec.artist.trim()
      ? rec.artist.trim().slice(0, 64)
      : 'Nightingale AI Coach';
  const bpm =
    typeof rec.bpm === 'number' && Number.isFinite(rec.bpm)
      ? Math.max(50, Math.min(220, Math.round(rec.bpm)))
      : 112;
  const key =
    typeof rec.key === 'string' && rec.key.trim()
      ? rec.key.trim().slice(0, 28)
      : typeof rec.keySignature === 'string' && rec.keySignature.trim()
        ? rec.keySignature.trim().slice(0, 28)
        : 'G Major';

  const tipsRaw = Array.isArray(rec.vocalTips) ? rec.vocalTips : [];
  const vocalTips = tipsRaw
    .filter((tip): tip is string => typeof tip === 'string' && tip.trim().length > 0)
    .map((tip) => tip.trim())
    .slice(0, 6);

  const lastStart = lrcLines[lrcLines.length - 1]!.timeSec;
  const durationSec = Math.max(16, Math.ceil(lastStart + 4.5));

  return {
    title,
    artist,
    bpm,
    key,
    vocalTips:
      vocalTips.length > 0
        ? vocalTips
        : ['Warm up with two gentle lip-trill scales before taking the first chorus.'],
    lrcLines,
    durationSec,
    rawText: trimmed,
  };
}

export function karaokeDraftToSong(draft: AiKaraokeDraft): KaraokeSong {
  return {
    id: `ai-song-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: draft.title,
    artist: draft.artist,
    bpm: draft.bpm,
    key: draft.key,
    durationSec: draft.durationSec,
    source: 'ai',
    genre: 'AI Karaoke Chart',
    vocalTips: [...draft.vocalTips],
    lrcLines: [...draft.lrcLines],
    createdAt: new Date().toISOString(),
  };
}

/**
 * Invokes the on-demand `vocal_coach` text slot through Nimi Runtime using
 * `requireNimiRuntime({ feature: 'AI Vocal Coach', slotId: 'vocal_coach' })`.
 */
export async function composeKaraokeSongWithAi(options: {
  readonly context: VocalCoachRequestContext;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<VocalCoachOutcome> {
  if (!options.context.prompt.trim()) {
    return {
      status: 'failed',
      message: 'Enter a karaoke theme or vocal range goal before generating a song.',
      partialText: '',
    };
  }

  const messages = buildVocalCoachMessages(options.context);
  const requireFn = options.requireRuntimeFn ?? requireNimiRuntime;
  const runtime = await requireFn({
    feature: 'AI Vocal Coach',
    slotId: VOCAL_COACH_SLOT_ID,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
    return { status: 'connection-required', blocked: runtime };
  }

  const { scope } = runtime;
  if (scope.signal.aborted || options.signal?.aborted) {
    return { status: 'cancelled', partialText: '' };
  }

  let cancelled = false;
  let cancelStreamFn: (() => Promise<void>) | null = null;
  const triggerCancel = () => {
    if (cancelled) return;
    cancelled = true;
    void cancelStreamFn?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(triggerCancel);
  options.signal?.addEventListener('abort', triggerCancel, { once: true });
  scope.signal.addEventListener('abort', triggerCancel, { once: true });

  let accumulated = '';
  try {
    const turnInput: NimiLocalAppTextTurnInput = {
      selection: { slotId: VOCAL_COACH_SLOT_ID },
      messages: [...messages],
      maxTokens: COACH_MAX_TOKENS,
      temperature: 0.55,
    };

    const stream = await scope.client.ai.text.streamTurn(turnInput);
    cancelStreamFn = () => stream.cancel();

    if (cancelled || scope.signal.aborted || options.signal?.aborted) {
      await stream.cancel().catch(() => undefined);
      return { status: 'cancelled', partialText: accumulated };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (cancelled || scope.signal.aborted || options.signal?.aborted) {
        await stream.cancel().catch(() => undefined);
        return { status: 'cancelled', partialText: accumulated };
      }

      if (event.type === 'delta' && event.text) {
        accumulated += event.text;
        options.onDelta?.(event.text, accumulated);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'AI Vocal Coach failed'}${hint}`,
          partialText: accumulated,
        };
      } else if (event.type === 'completed') {
        const clean = accumulated.trim();
        if (!clean) {
          return {
            status: 'failed',
            message: 'Model returned an empty karaoke chart. Please try again.',
            partialText: '',
          };
        }
        try {
          return {
            status: 'completed',
            song: parseAiKaraokeResponse(clean),
          };
        } catch (parseErr) {
          return {
            status: 'failed',
            message:
              parseErr instanceof Error
                ? `Could not parse playable karaoke JSON (${parseErr.message}).`
                : 'Could not parse playable karaoke JSON.',
            partialText: clean,
          };
        }
      }
    }

    if (cancelled) {
      return { status: 'cancelled', partialText: accumulated };
    }

    const finalClean = accumulated.trim();
    if (!finalClean) {
      return {
        status: 'failed',
        message: 'Model finished without returning a karaoke song.',
        partialText: '',
      };
    }

    try {
      return {
        status: 'completed',
        song: parseAiKaraokeResponse(finalClean),
      };
    } catch (parseErr) {
      return {
        status: 'failed',
        message:
          parseErr instanceof Error
            ? `Could not parse playable karaoke JSON (${parseErr.message}).`
            : 'Could not parse playable karaoke JSON.',
        partialText: finalClean,
      };
    }
  } catch (error) {
    if (cancelled || scope.signal.aborted || options.signal?.aborted) {
      return { status: 'cancelled', partialText: accumulated };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      partialText: accumulated,
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', triggerCancel);
    scope.signal.removeEventListener('abort', triggerCancel);
  }
}
