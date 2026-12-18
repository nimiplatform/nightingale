import type {
  FinalVocalScore,
  KaraokeSong,
  LrcLine,
  PitchSampleResult,
  ScoreGrade,
  SingerRole,
  VocalScoreState,
} from './types';

export const MIN_KEY_SHIFT = -6;
export const MAX_KEY_SHIFT = 6;
export const MIN_TEMPO_PCT = 80;
export const MAX_TEMPO_PCT = 120;
export const MIN_VOCAL_MIDI = 45; // A2
export const MAX_VOCAL_MIDI = 88; // E6

const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

const NOTE_NAME_TO_SEMITONE: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  'E#': 5,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

export function clampKeyShift(semitones: number): number {
  if (!Number.isFinite(semitones)) return 0;
  return Math.max(MIN_KEY_SHIFT, Math.min(MAX_KEY_SHIFT, Math.round(semitones)));
}

export function clampTempoPercent(tempoPct: number): number {
  if (!Number.isFinite(tempoPct)) return 100;
  return Math.max(MIN_TEMPO_PCT, Math.min(MAX_TEMPO_PCT, Math.round(tempoPct)));
}

export function clampVocalMidi(midi: number): number {
  if (!Number.isFinite(midi)) return 64;
  return Math.max(MIN_VOCAL_MIDI, Math.min(MAX_VOCAL_MIDI, Math.round(midi)));
}

export function transposeMidi(midi: number, semitones: number): number {
  const shift = clampKeyShift(semitones);
  return Math.max(24, Math.min(108, midi + shift));
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function frequencyToMidi(frequencyHz: number): number {
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0) return 60;
  return 69 + 12 * Math.log2(frequencyHz / 440);
}

export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const pc = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${SHARP_NOTES[pc]}${octave}`;
}

export function parseNoteNameToMidi(note: string): number | null {
  const match = /^\s*([A-Ga-g])([#b]?)(-?\d)\s*$/u.exec(note);
  if (!match) return null;
  const letter = match[1]!.toUpperCase();
  const accidental = match[2] ?? '';
  const octave = Number(match[3]);
  const semitone = NOTE_NAME_TO_SEMITONE[`${letter}${accidental}`];
  if (semitone === undefined || !Number.isFinite(octave)) return null;
  return clampVocalMidi((octave + 1) * 12 + semitone);
}

export function parseKeyRootAndMode(keyName: string): {
  readonly rootSemitone: number;
  readonly isMinor: boolean;
  readonly prefersFlats: boolean;
} {
  const match = /^\s*([A-Ga-g])([#b]?)(?:\s*(major|minor|maj|min|m))?\b/iu.exec(keyName);
  if (!match) {
    return { rootSemitone: 0, isMinor: false, prefersFlats: false };
  }
  const letter = match[1]!.toUpperCase();
  const accidental = match[2] ?? '';
  const modeRaw = (match[3] ?? '').toLowerCase();
  const rootSemitone = NOTE_NAME_TO_SEMITONE[`${letter}${accidental}`] ?? 0;
  const isMinor = modeRaw === 'minor' || modeRaw === 'min' || modeRaw === 'm';
  const prefersFlats = accidental === 'b' || (!accidental && ['F'].includes(letter));
  return { rootSemitone, isMinor, prefersFlats };
}

export function transposeKeyName(keyName: string, semitones: number): string {
  const shift = clampKeyShift(semitones);
  const trimmed = keyName.trim();
  if (!trimmed) return 'C Major';
  if (shift === 0) return trimmed;

  const match = /^\s*([A-Ga-g])([#b]?)(.*)$/u.exec(trimmed);
  if (!match) return trimmed;
  const letter = match[1]!.toUpperCase();
  const accidental = match[2] ?? '';
  const suffix = match[3] ?? '';
  const basePc = NOTE_NAME_TO_SEMITONE[`${letter}${accidental}`];
  if (basePc === undefined) return trimmed;

  const targetPc = (((basePc + shift) % 12) + 12) % 12;
  const useFlats = accidental === 'b' && shift < 0;
  const targetNote = useFlats ? FLAT_NOTES[targetPc] : SHARP_NOTES[targetPc];
  return `${targetNote}${suffix}`.trim();
}

export function formatTimeClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Formats seconds into standard LRC timestamp `[mm:ss.xx]`.
 */
export function formatLrcTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalCentis = Math.round(safe * 100);
  const mins = Math.floor(totalCentis / 6000);
  const secs = Math.floor((totalCentis % 6000) / 100);
  const centis = totalCentis % 100;
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}]`;
}

/**
 * Parses an LRC timestamp such as `[01:23.45]`, `[01:23.456]`, or `[01:23]` into seconds.
 */
export function parseLrcTimestamp(tag: string): number | null {
  const match = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]$/u.exec(tag.trim());
  if (!match) return null;
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || seconds >= 60) {
    return null;
  }
  let fraction = 0;
  if (match[3] !== undefined) {
    const rawFrac = match[3];
    if (rawFrac.length === 1) fraction = Number(rawFrac) / 10;
    else if (rawFrac.length === 2) fraction = Number(rawFrac) / 100;
    else fraction = Number(rawFrac.slice(0, 3)) / 1000;
  }
  return Math.round((minutes * 60 + seconds + fraction) * 1000) / 1000;
}

export function normalizeSingerRole(raw: unknown): SingerRole {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'b' || clean === 'singer b' || clean === '2') return 'B';
    if (clean === 'all' || clean === 'both' || clean === 'duet' || clean === 'chorus') return 'All';
    if (clean === 'a' || clean === 'singer a' || clean === '1') return 'A';
  }
  return 'A';
}

export interface ParsedLrcResult {
  readonly title: string;
  readonly artist: string;
  readonly album?: string;
  readonly bpm: number;
  readonly key: string;
  readonly offsetMs: number;
  readonly lines: readonly LrcLine[];
  readonly durationSec: number;
}

const DEFAULT_MELODY_ARC = [0, 2, 4, 7, 9, 7, 4, 2] as const;

function inferTargetMidiForLine(index: number, keyName: string): number {
  const { rootSemitone, isMinor } = parseKeyRootAndMode(keyName);
  const scale = isMinor ? [0, 2, 3, 5, 7, 8, 10, 12] : [0, 2, 4, 5, 7, 9, 11, 12];
  const baseC4 = 60 + rootSemitone;
  const degree = DEFAULT_MELODY_ARC[index % DEFAULT_MELODY_ARC.length]!;
  const offset = scale[degree % scale.length]!;
  return clampVocalMidi(baseC4 + offset);
}

/**
 * Parses standard `.lrc` text with `[mm:ss.xx]` timestamps, metadata tags (`[ti:]`, `[ar:]`,
 * `[bpm:]`, `[key:]`, `[offset:]`), multi-timestamp chorus lines, optional singer prefixes
 * (`[A]`, `[B]`, `[All]`), and optional inline `{midi:67}` target pitch annotations.
 */
export function parseLrc(
  lrcText: string,
  options: {
    readonly fallbackTitle?: string;
    readonly fallbackArtist?: string;
    readonly fallbackBpm?: number;
    readonly fallbackKey?: string;
    readonly idPrefix?: string;
  } = {},
): ParsedLrcResult {
  let title = options.fallbackTitle ?? 'Untitled Karaoke Track';
  let artist = options.fallbackArtist ?? 'Local Artist';
  let album: string | undefined;
  let bpm = options.fallbackBpm ?? 108;
  let key = options.fallbackKey ?? 'C Major';
  let offsetMs = 0;

  const rawEntries: Array<{
    timeSec: number;
    text: string;
    singer: SingerRole;
    explicitMidi: number | null;
  }> = [];

  const timeTagRegex = /\[(\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?)\]/gu;
  const metaTagRegex = /^\[([a-zA-Z]+):(.*)\]$/u;

  const splitLines = lrcText.replace(/\r\n?/gu, '\n').split('\n');
  for (const rawLine of splitLines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Collect all leading/inline timestamps on this line
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    timeTagRegex.lastIndex = 0;
    while ((match = timeTagRegex.exec(line)) !== null) {
      const sec = parseLrcTimestamp(match[0]);
      if (sec !== null) {
        timestamps.push(sec);
      }
    }

    if (timestamps.length === 0) {
      const meta = metaTagRegex.exec(line);
      if (meta) {
        const tag = meta[1]!.toLowerCase();
        const value = meta[2]!.trim();
        if (tag === 'ti' && value) title = value;
        else if (tag === 'ar' && value) artist = value;
        else if (tag === 'al' && value) album = value;
        else if (tag === 'bpm') {
          const parsedBpm = Number(value);
          if (Number.isFinite(parsedBpm) && parsedBpm >= 50 && parsedBpm <= 220) {
            bpm = Math.round(parsedBpm);
          }
        } else if (tag === 'key' && value) {
          key = value;
        } else if (tag === 'offset') {
          const parsedOffset = Number(value);
          if (Number.isFinite(parsedOffset)) {
            offsetMs = Math.round(parsedOffset);
          }
        }
      }
      continue;
    }

    let lyricBody = line.replace(timeTagRegex, '').trim();
    if (!lyricBody) continue;

    // Optional inline `{midi:67}` or `{note:G4}`
    let explicitMidi: number | null = null;
    const midiMatch = /\{midi\s*:\s*(\d{2,3})\}/iu.exec(lyricBody);
    if (midiMatch) {
      explicitMidi = clampVocalMidi(Number(midiMatch[1]));
      lyricBody = lyricBody.replace(midiMatch[0], '').trim();
    } else {
      const noteMatch = /\{note\s*:\s*([A-Ga-g][#b]?-?\d)\}/iu.exec(lyricBody);
      if (noteMatch) {
        explicitMidi = parseNoteNameToMidi(noteMatch[1]!);
        lyricBody = lyricBody.replace(noteMatch[0], '').trim();
      }
    }

    // Optional singer marker `[A]`, `[B]`, `[All]` or `A:`, `B:`, `All:`
    let singer: SingerRole = 'A';
    const bracketSinger = /^\[(A|B|All)\]\s*/iu.exec(lyricBody);
    if (bracketSinger) {
      singer = normalizeSingerRole(bracketSinger[1]);
      lyricBody = lyricBody.slice(bracketSinger[0].length).trim();
    } else {
      const colonSinger = /^(A|B|All):\s+/iu.exec(lyricBody);
      if (colonSinger) {
        singer = normalizeSingerRole(colonSinger[1]);
        lyricBody = lyricBody.slice(colonSinger[0].length).trim();
      }
    }

    if (!lyricBody) continue;

    for (const ts of timestamps) {
      rawEntries.push({
        timeSec: ts,
        text: lyricBody,
        singer,
        explicitMidi,
      });
    }
  }

  const offsetSec = offsetMs / 1000;
  rawEntries.sort((a, b) => a.timeSec - b.timeSec);

  const prefix = options.idPrefix ?? 'lrc';
  const lines: LrcLine[] = rawEntries.map((entry, idx) => {
    const adjusted = Math.max(0, Math.round((entry.timeSec + offsetSec) * 1000) / 1000);
    return {
      id: `${prefix}-${idx}-${Math.round(adjusted * 100)}`,
      timeSec: adjusted,
      text: entry.text,
      targetMidi: entry.explicitMidi ?? inferTargetMidiForLine(idx, key),
      singer: entry.singer,
    };
  });

  const lastStart = lines.length > 0 ? lines[lines.length - 1]!.timeSec : 0;
  const durationSec = Math.max(12, Math.ceil(lastStart + 4.5));

  return {
    title,
    artist,
    ...(album ? { album } : {}),
    bpm,
    key,
    offsetMs,
    lines,
    durationSec,
  };
}

/**
 * Serializes a karaoke song back into a standard `.lrc` file string with `[mm:ss.xx]` timestamps.
 */
export function serializeLrc(
  song: Pick<KaraokeSong, 'title' | 'artist' | 'bpm' | 'key' | 'lrcLines'>,
  options: { readonly includePitchTags?: boolean } = {},
): string {
  const header = [
    `[ti:${song.title}]`,
    `[ar:${song.artist}]`,
    `[bpm:${Math.round(song.bpm)}]`,
    `[key:${song.key}]`,
    `[by:Nightingale]`,
  ];

  const sorted = [...song.lrcLines].sort((a, b) => a.timeSec - b.timeSec);
  const body = sorted.map((line) => {
    const ts = formatLrcTimestamp(line.timeSec);
    const singerPrefix = line.singer !== 'A' ? `[${line.singer}] ` : '';
    const pitchSuffix = options.includePitchTags ? ` {midi:${Math.round(line.targetMidi)}}` : '';
    return `${ts}${singerPrefix}${line.text}${pitchSuffix}`;
  });

  return [...header, ...body].join('\n');
}

export function getLineEndSec(
  lines: readonly LrcLine[],
  index: number,
  durationSec: number,
): number {
  const current = lines[index];
  if (!current) return durationSec;
  if (typeof current.endSec === 'number' && current.endSec > current.timeSec) {
    return current.endSec;
  }
  const next = lines[index + 1];
  if (next && next.timeSec > current.timeSec) {
    return Math.min(next.timeSec, current.timeSec + 6.5);
  }
  return Math.max(current.timeSec + 3.2, Math.min(durationSec, current.timeSec + 4.8));
}

export interface ActiveLyricState {
  readonly activeIndex: number;
  readonly activeLine: LrcLine | null;
  readonly previousLine: LrcLine | null;
  readonly nextLine: LrcLine | null;
  readonly upcomingLines: readonly LrcLine[];
  readonly lineProgress: number; // 0..1
  readonly countdownSec: number | null;
}

export function getActiveLyricState(
  lines: readonly LrcLine[],
  currentTimeSec: number,
  durationSec: number,
): ActiveLyricState {
  if (lines.length === 0) {
    return {
      activeIndex: -1,
      activeLine: null,
      previousLine: null,
      nextLine: null,
      upcomingLines: [],
      lineProgress: 0,
      countdownSec: null,
    };
  }

  let activeIndex = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i]!.timeSec <= currentTimeSec + 0.04) {
      activeIndex = i;
    } else {
      break;
    }
  }

  if (activeIndex === -1) {
    const first = lines[0]!;
    const countdown = Math.max(0, first.timeSec - currentTimeSec);
    return {
      activeIndex: -1,
      activeLine: null,
      previousLine: null,
      nextLine: first,
      upcomingLines: lines.slice(0, 3),
      lineProgress: 0,
      countdownSec: countdown <= 4 ? Math.ceil(countdown) : null,
    };
  }

  const activeLine = lines[activeIndex]!;
  const endSec = getLineEndSec(lines, activeIndex, durationSec);
  const span = Math.max(0.4, endSec - activeLine.timeSec);
  const lineProgress = Math.max(0, Math.min(1, (currentTimeSec - activeLine.timeSec) / span));

  return {
    activeIndex,
    activeLine,
    previousLine: activeIndex > 0 ? lines[activeIndex - 1]! : null,
    nextLine: activeIndex + 1 < lines.length ? lines[activeIndex + 1]! : null,
    upcomingLines: lines.slice(activeIndex + 1, activeIndex + 4),
    lineProgress,
    countdownSec: null,
  };
}

/**
 * Returns the active transposed vocal target MIDI note at `currentTimeSec`, or `null` during instrumental breaks.
 */
export function getTargetMidiAtTime(
  lines: readonly LrcLine[],
  currentTimeSec: number,
  durationSec: number,
  keyShift: number,
): number | null {
  const state = getActiveLyricState(lines, currentTimeSec, durationSec);
  if (!state.activeLine) return null;
  const endSec = getLineEndSec(lines, state.activeIndex, durationSec);
  if (currentTimeSec > endSec) return null;
  return transposeMidi(state.activeLine.targetMidi, keyShift);
}

/**
 * Real normalized autocorrelation pitch estimator for human vocals (75 Hz .. 1050 Hz).
 * Uses RMS silence gating, normalized difference clarity, and parabolic lag refinement.
 */
export function detectPitchAutocorrelation(
  buffer: Float32Array,
  sampleRate: number,
): { readonly frequency: number; readonly midi: number; readonly clarity: number } | null {
  const n = buffer.length;
  if (n < 256 || !Number.isFinite(sampleRate) || sampleRate < 8000) {
    return null;
  }

  // 1. RMS energy gate to ignore room noise/silence
  let sumSq = 0;
  for (let i = 0; i < n; i += 1) {
    const v = buffer[i]!;
    sumSq += v * v;
  }
  const rms = Math.sqrt(sumSq / n);
  if (rms < 0.012) {
    return null;
  }

  const minLag = Math.max(2, Math.floor(sampleRate / 1050)); // ~1050 Hz (C6)
  const maxLag = Math.min(Math.floor(n / 2), Math.ceil(sampleRate / 75)); // ~75 Hz (D2)
  if (maxLag <= minLag + 2) {
    return null;
  }

  // 2. Compute normalized autocorrelation r(lag) in [-1, 1]
  const corr = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let dot = 0;
    let normA = 0;
    let normB = 0;
    const limit = n - lag;
    for (let i = 0; i < limit; i += 1) {
      const a = buffer[i]!;
      const b = buffer[i + lag]!;
      dot += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB);
    corr[lag] = denom > 1e-9 ? dot / denom : 0;
  }

  // 3. Pick the first strong local peak above threshold to avoid octave-halving errors
  let globalBestLag = -1;
  let globalBestVal = -1;
  for (let lag = minLag + 1; lag < maxLag; lag += 1) {
    const val = corr[lag]!;
    if (val > globalBestVal) {
      globalBestVal = val;
      globalBestLag = lag;
    }
  }

  if (globalBestLag === -1 || globalBestVal < 0.58) {
    return null;
  }

  let bestLag = globalBestLag;
  let bestVal = globalBestVal;
  const peakFloor = Math.max(0.65, globalBestVal * 0.92);
  for (let lag = minLag + 1; lag < maxLag; lag += 1) {
    const prev = corr[lag - 1]!;
    const curr = corr[lag]!;
    const next = corr[lag + 1]!;
    if (curr >= peakFloor && curr >= prev && curr >= next) {
      bestLag = lag;
      bestVal = curr;
      break;
    }
  }

  // 4. Parabolic interpolation for sub-sample frequency accuracy
  const y1 = corr[bestLag - 1]!;
  const y2 = corr[bestLag]!;
  const y3 = corr[bestLag + 1]!;
  const denom = 2 * (y1 - 2 * y2 + y3);
  const delta = Math.abs(denom) > 1e-9 ? (y1 - y3) / denom : 0;
  const refinedLag = bestLag + Math.max(-0.5, Math.min(0.5, delta));

  const frequency = sampleRate / refinedLag;
  if (!Number.isFinite(frequency) || frequency < 70 || frequency > 1100) {
    return null;
  }

  return {
    frequency: Math.round(frequency * 100) / 100,
    midi: Math.round(frequencyToMidi(frequency) * 100) / 100,
    clarity: Math.round(bestVal * 1000) / 1000,
  };
}

/**
 * Evaluates a singer's detected pitch against the active target MIDI pitch.
 * Octave-aware across ±1 octave so baritone/soprano singers singing cleanly in an
 * adjacent octave are scored fairly while off-key singing is penalized accurately.
 */
export function evaluatePitchSample(
  detectedMidi: number | null,
  targetMidi: number,
): PitchSampleResult {
  if (detectedMidi === null || !Number.isFinite(detectedMidi)) {
    return {
      judgement: 'miss',
      semitoneError: 12,
      centsError: 1200,
      accuracyWeight: 0,
      basePoints: 0,
    };
  }

  const candidates = [
    detectedMidi - targetMidi,
    detectedMidi + 12 - targetMidi,
    detectedMidi - 12 - targetMidi,
  ];
  let signedError = candidates[0]!;
  for (const diff of candidates) {
    if (Math.abs(diff) < Math.abs(signedError)) {
      signedError = diff;
    }
  }

  const absError = Math.abs(signedError);
  const centsError = Math.round(signedError * 100);

  if (absError <= 0.65) {
    return {
      judgement: 'perfect',
      semitoneError: Math.round(signedError * 100) / 100,
      centsError,
      accuracyWeight: 1.0,
      basePoints: 120,
    };
  }
  if (absError <= 1.35) {
    return {
      judgement: 'good',
      semitoneError: Math.round(signedError * 100) / 100,
      centsError,
      accuracyWeight: 0.75,
      basePoints: 75,
    };
  }
  if (absError <= 2.2) {
    return {
      judgement: 'ok',
      semitoneError: Math.round(signedError * 100) / 100,
      centsError,
      accuracyWeight: 0.4,
      basePoints: 30,
    };
  }

  return {
    judgement: 'miss',
    semitoneError: Math.round(signedError * 100) / 100,
    centsError,
    accuracyWeight: 0,
    basePoints: 0,
  };
}

export function computeComboMultiplier(combo: number): number {
  if (combo >= 30) return 4;
  if (combo >= 15) return 3;
  if (combo >= 5) return 2;
  return 1;
}

export function computeVocalGrade(accuracyPct: number): ScoreGrade {
  if (accuracyPct >= 90) return 'S';
  if (accuracyPct >= 75) return 'A';
  if (accuracyPct >= 55) return 'B';
  return 'C';
}

export function createEmptyScoreState(): VocalScoreState {
  return {
    score: 0,
    totalSamples: 0,
    weightedHits: 0,
    perfectCount: 0,
    goodCount: 0,
    okCount: 0,
    missCount: 0,
    combo: 0,
    maxCombo: 0,
    lastJudgement: null,
  };
}

export function applyPitchSampleToScore(
  prev: VocalScoreState,
  sample: PitchSampleResult,
): VocalScoreState {
  const hit = sample.judgement !== 'miss';
  const nextCombo = hit ? prev.combo + 1 : 0;
  const multiplier = computeComboMultiplier(nextCombo);
  const gained = sample.basePoints * multiplier;

  return {
    score: prev.score + gained,
    totalSamples: prev.totalSamples + 1,
    weightedHits: prev.weightedHits + sample.accuracyWeight,
    perfectCount: prev.perfectCount + (sample.judgement === 'perfect' ? 1 : 0),
    goodCount: prev.goodCount + (sample.judgement === 'good' ? 1 : 0),
    okCount: prev.okCount + (sample.judgement === 'ok' ? 1 : 0),
    missCount: prev.missCount + (sample.judgement === 'miss' ? 1 : 0),
    combo: nextCombo,
    maxCombo: Math.max(prev.maxCombo, nextCombo),
    lastJudgement: sample.judgement,
  };
}

export function finalizeVocalScore(state: VocalScoreState): FinalVocalScore {
  const accuracyPct =
    state.totalSamples > 0
      ? Math.round((state.weightedHits / state.totalSamples) * 100)
      : 0;
  return {
    score: state.score,
    accuracyPct,
    maxCombo: state.maxCombo,
    grade: computeVocalGrade(accuracyPct),
    perfectCount: state.perfectCount,
    goodCount: state.goodCount,
    okCount: state.okCount,
    missCount: state.missCount,
  };
}

/**
 * Generates a realistic simulated practice vocal pitch with gentle musical vibrato
 * plus user-controlled semitone offset when singing without a microphone connected.
 */
export function simulatePracticeVocalMidi(
  targetMidi: number,
  currentTimeSec: number,
  practiceOffsetSemitones: number,
): number {
  const vibrato = Math.sin(currentTimeSec * 2 * Math.PI * 5.2) * 0.14;
  const humanDrift = Math.sin(currentTimeSec * 1.7) * 0.18;
  return Math.round((targetMidi + practiceOffsetSemitones + vibrato + humanDrift) * 100) / 100;
}

/**
 * Four curated, 100% original built-in karaoke tracks synthesized live via Web Audio API.
 */
export const BUILTIN_KARAOKE_SONGS: readonly KaraokeSong[] = Object.freeze([
  {
    id: 'builtin-neon-skyline',
    title: 'Neon Midnight Skyline',
    artist: 'Nightingale Synth Collective',
    bpm: 112,
    key: 'G Major',
    durationSec: 36,
    source: 'builtin',
    genre: 'Synth-Pop Duet',
    vocalTips: [
      'Keep your jaw relaxed on the rising chorus phrases so the high B4 stays effortless.',
      'For the Singer B counter-lines, enter crisp on the downbeat with bright forward resonance.',
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    lrcLines: [
      { id: 'ns-1', timeSec: 2.0, text: 'Violet neon paints the midnight avenue', targetMidi: 67, singer: 'A' },
      { id: 'ns-2', timeSec: 5.4, text: 'Every window humming with a silver tune', targetMidi: 69, singer: 'A' },
      { id: 'ns-3', timeSec: 8.8, text: 'Step into the spotlight, catch the city glow', targetMidi: 71, singer: 'B' },
      { id: 'ns-4', timeSec: 12.2, text: 'We turn the quiet rooftops to a stereo', targetMidi: 72, singer: 'B' },
      { id: 'ns-5', timeSec: 15.6, text: 'Sing it out across the neon skyline tonight', targetMidi: 74, singer: 'All' },
      { id: 'ns-6', timeSec: 19.2, text: 'Hold the harmony until the stars ignite', targetMidi: 71, singer: 'All' },
      { id: 'ns-7', timeSec: 22.8, text: 'Magenta reflections dancing on the rain', targetMidi: 69, singer: 'A' },
      { id: 'ns-8', timeSec: 26.2, text: 'Two voices rising in a bright refrain', targetMidi: 71, singer: 'B' },
      { id: 'ns-9', timeSec: 29.6, text: 'Sing it out across the neon skyline tonight', targetMidi: 74, singer: 'All' },
      { id: 'ns-10', timeSec: 32.8, text: 'Every heartbeat glowing in the stage spotlight', targetMidi: 67, singer: 'All' },
    ],
  },
  {
    id: 'builtin-starlight-coffeehouse',
    title: 'Starlight Coffeehouse',
    artist: 'Velvet Acoustic Trio',
    bpm: 88,
    key: 'C Major',
    durationSec: 38,
    source: 'builtin',
    genre: 'Acoustic Ballad',
    vocalTips: [
      'Use warm, steady breath support to connect the long sustained vowels.',
      'Aim for gentle crescendo into the middle bridge before softening on the final cadence.',
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    lrcLines: [
      { id: 'sc-1', timeSec: 2.2, text: 'Amber lamplight steaming on a wooden cup', targetMidi: 60, singer: 'A' },
      { id: 'sc-2', timeSec: 5.8, text: 'Raindrops tapping rhythm as the chords wake up', targetMidi: 62, singer: 'A' },
      { id: 'sc-3', timeSec: 9.4, text: 'Open up the songbook to our favorite page', targetMidi: 64, singer: 'A' },
      { id: 'sc-4', timeSec: 13.0, text: 'Even little rooms become a golden stage', targetMidi: 67, singer: 'A' },
      { id: 'sc-5', timeSec: 16.6, text: 'Softly now the melody begins to climb', targetMidi: 69, singer: 'A' },
      { id: 'sc-6', timeSec: 20.4, text: 'Floating through the evening one warm note at a time', targetMidi: 67, singer: 'A' },
      { id: 'sc-7', timeSec: 24.2, text: 'Every whispered chorus finds its way back home', targetMidi: 65, singer: 'A' },
      { id: 'sc-8', timeSec: 27.8, text: 'Underneath the starlight we are not alone', targetMidi: 64, singer: 'A' },
      { id: 'sc-9', timeSec: 31.4, text: 'Hold the final shimmer as the embers fade', targetMidi: 62, singer: 'A' },
      { id: 'sc-10', timeSec: 34.6, text: 'Home is every harmony that we have made', targetMidi: 60, singer: 'A' },
    ],
  },
  {
    id: 'builtin-tokyo-raindrop',
    title: 'Tokyo Raindrop Groove',
    artist: 'Shibuya Cassette Club',
    bpm: 108,
    key: 'A Minor',
    durationSec: 36,
    source: 'builtin',
    genre: 'City Pop Duet',
    vocalTips: [
      'Keep consonants bouncy and rhythmic to lock into the 108 BPM pocket.',
      'Transpose down 2 semitones if you prefer a deeper alto/baritone groove.',
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    lrcLines: [
      { id: 'tr-1', timeSec: 2.0, text: 'Train doors chime along the midnight expressway', targetMidi: 69, singer: 'A' },
      { id: 'tr-2', timeSec: 5.4, text: 'Vinyl spinning velvet in a downtown cafe', targetMidi: 67, singer: 'A' },
      { id: 'tr-3', timeSec: 8.8, text: 'Umbrella colors bloom across the crosswalk line', targetMidi: 64, singer: 'B' },
      { id: 'tr-4', timeSec: 12.2, text: 'Bassline bouncing steady right on pocket time', targetMidi: 67, singer: 'B' },
      { id: 'tr-5', timeSec: 15.6, text: 'Dancing in the Tokyo raindrop groove with you', targetMidi: 72, singer: 'All' },
      { id: 'tr-6', timeSec: 19.2, text: 'Electric skies are turning indigo and blue', targetMidi: 71, singer: 'All' },
      { id: 'tr-7', timeSec: 22.8, text: 'Pass the microphone and take the chorus lead', targetMidi: 69, singer: 'A' },
      { id: 'tr-8', timeSec: 26.2, text: 'Syncopated shimmer is the spark we need', targetMidi: 67, singer: 'B' },
      { id: 'tr-9', timeSec: 29.6, text: 'Dancing in the Tokyo raindrop groove tonight', targetMidi: 72, singer: 'All' },
      { id: 'tr-10', timeSec: 32.8, text: 'Spin the record back under the harbor light', targetMidi: 69, singer: 'All' },
    ],
  },
  {
    id: 'builtin-velvet-encore',
    title: 'Velvet Encore Anthem',
    artist: 'Nightingale Arena Band',
    bpm: 124,
    key: 'D Major',
    durationSec: 34,
    source: 'builtin',
    genre: 'Arena Chorus',
    vocalTips: [
      'Take a quick, deep catch-breath before each driving chorus line at 124 BPM.',
      'Open your vowels slightly wider on the peak A4 and B4 notes for full projection.',
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    lrcLines: [
      { id: 've-1', timeSec: 1.8, text: 'Count it in four beats and raise the ceiling high', targetMidi: 62, singer: 'All' },
      { id: 've-2', timeSec: 5.0, text: 'Hands up to the rafters as the spotlight flies', targetMidi: 66, singer: 'All' },
      { id: 've-3', timeSec: 8.2, text: 'Every friend together singing word for word', targetMidi: 69, singer: 'A' },
      { id: 've-4', timeSec: 11.4, text: 'Loudest home encore the neighborhood has heard', targetMidi: 71, singer: 'B' },
      { id: 've-5', timeSec: 14.6, text: 'Whoa-oh, turn the tempo up and let it shine', targetMidi: 74, singer: 'All' },
      { id: 've-6', timeSec: 17.8, text: 'Hit the golden note right on the rhythm line', targetMidi: 73, singer: 'All' },
      { id: 've-7', timeSec: 21.0, text: 'Stack the combo higher, never miss a beat', targetMidi: 71, singer: 'All' },
      { id: 've-8', timeSec: 24.2, text: 'Living room arena jumping to its feet', targetMidi: 69, singer: 'All' },
      { id: 've-9', timeSec: 27.4, text: 'Whoa-oh, one more chorus for the velvet night', targetMidi: 74, singer: 'All' },
      { id: 've-10', timeSec: 30.6, text: 'Take a final bow beneath the neon light', targetMidi: 62, singer: 'All' },
    ],
  },
]);
