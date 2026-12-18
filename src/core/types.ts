export type Locale = 'en' | 'zh';
export type ThemePreference = 'auto' | 'dark' | 'light';
export type SingerRole = 'A' | 'B' | 'All';
export type SongSource = 'builtin' | 'local' | 'ai';
export type ScoreGrade = 'S' | 'A' | 'B' | 'C';
export type PitchJudgement = 'perfect' | 'good' | 'ok' | 'miss';
export type MicMode = 'practice' | 'mic';

export interface LrcLine {
  readonly id: string;
  readonly timeSec: number;
  readonly endSec?: number;
  readonly text: string;
  readonly targetMidi: number;
  readonly singer: SingerRole;
}

export interface KaraokeSong {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly bpm: number;
  readonly key: string;
  readonly durationSec: number;
  readonly source: SongSource;
  readonly genre?: string;
  readonly vocalTips?: readonly string[];
  readonly lrcLines: readonly LrcLine[];
  readonly createdAt: string;
  /** Session-only object URL for user-dropped local audio (never serialized to localStorage). */
  readonly audioUrl?: string;
  readonly audioFileName?: string;
}

export interface QueueItem {
  readonly id: string;
  readonly songId: string;
  readonly requestedBy: string;
  readonly keyShift: number;
}

export interface LeaderboardEntry {
  readonly id: string;
  readonly songId: string;
  readonly songTitle: string;
  readonly singerName: string;
  readonly score: number;
  readonly accuracyPct: number;
  readonly maxCombo: number;
  readonly grade: ScoreGrade;
  readonly keyShift: number;
  readonly tempoPct: number;
  readonly playedAt: string;
}

export interface StageSettings {
  readonly vocalGuide: boolean;
  readonly keyShift: number;
  readonly tempoPct: number;
  readonly micMode: MicMode;
  readonly volume: number;
}

export interface AppPersistedState {
  readonly version: 1;
  readonly locale: Locale;
  readonly theme: ThemePreference;
  readonly activeSongId: string;
  readonly songs: readonly KaraokeSong[];
  readonly queue: readonly QueueItem[];
  readonly leaderboard: readonly LeaderboardEntry[];
  readonly settings: StageSettings;
  readonly singerName: string;
}

export interface PitchSampleResult {
  readonly judgement: PitchJudgement;
  readonly semitoneError: number;
  readonly centsError: number;
  readonly accuracyWeight: number;
  readonly basePoints: number;
}

export interface VocalScoreState {
  readonly score: number;
  readonly totalSamples: number;
  readonly weightedHits: number;
  readonly perfectCount: number;
  readonly goodCount: number;
  readonly okCount: number;
  readonly missCount: number;
  readonly combo: number;
  readonly maxCombo: number;
  readonly lastJudgement: PitchJudgement | null;
}

export interface FinalVocalScore {
  readonly score: number;
  readonly accuracyPct: number;
  readonly maxCombo: number;
  readonly grade: ScoreGrade;
  readonly perfectCount: number;
  readonly goodCount: number;
  readonly okCount: number;
  readonly missCount: number;
}

export interface PitchTracePoint {
  readonly timeSec: number;
  readonly midi: number | null;
  readonly targetMidi: number | null;
  readonly judgement: PitchJudgement | null;
}
