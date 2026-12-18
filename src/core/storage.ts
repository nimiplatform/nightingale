import {
  BUILTIN_KARAOKE_SONGS,
  clampKeyShift,
  clampTempoPercent,
  clampVocalMidi,
  normalizeSingerRole,
} from './karaoke';
import type {
  AppPersistedState,
  KaraokeSong,
  LeaderboardEntry,
  Locale,
  LrcLine,
  QueueItem,
  ScoreGrade,
  SongSource,
  ThemePreference,
} from './types';

export const STORAGE_KEY = 'nightingale.nimi.state.v1';

export function createDefaultState(): AppPersistedState {
  return {
    version: 1,
    locale: 'en',
    theme: 'auto',
    activeSongId: BUILTIN_KARAOKE_SONGS[0]!.id,
    songs: [...BUILTIN_KARAOKE_SONGS],
    queue: [
      {
        id: 'queue-starter-1',
        songId: BUILTIN_KARAOKE_SONGS[2]!.id,
        requestedBy: 'Stage Host',
        keyShift: 0,
      },
    ],
    leaderboard: [],
    settings: {
      vocalGuide: true,
      keyShift: 0,
      tempoPct: 100,
      micMode: 'practice',
      volume: 0.72,
    },
    singerName: 'Guest Star',
  };
}

function sanitizeLines(raw: unknown, prefix: string): LrcLine[] {
  if (!Array.isArray(raw)) return [];
  const out: LrcLine[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const text = typeof rec.text === 'string' ? rec.text.trim() : '';
    const timeSec =
      typeof rec.timeSec === 'number' && Number.isFinite(rec.timeSec)
        ? Math.max(0, Math.round(rec.timeSec * 1000) / 1000)
        : Number.NaN;
    if (!text || !Number.isFinite(timeSec)) return;
    const targetMidi =
      typeof rec.targetMidi === 'number' && Number.isFinite(rec.targetMidi)
        ? clampVocalMidi(rec.targetMidi)
        : 64;
    out.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id : `${prefix}-${idx}`,
      timeSec,
      text: text.slice(0, 180),
      targetMidi,
      singer: normalizeSingerRole(rec.singer),
    });
  });
  out.sort((a, b) => a.timeSec - b.timeSec);
  return out;
}

function sanitizeSource(raw: unknown): SongSource {
  if (raw === 'builtin' || raw === 'local' || raw === 'ai') return raw;
  return 'local';
}

function sanitizeSong(raw: unknown, idx: number): KaraokeSong | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `song-${idx}`;
  const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : '';
  if (!title) return null;
  const lrcLines = sanitizeLines(rec.lrcLines, id);
  if (lrcLines.length === 0) return null;

  const bpm =
    typeof rec.bpm === 'number' && Number.isFinite(rec.bpm)
      ? Math.max(50, Math.min(220, Math.round(rec.bpm)))
      : 108;
  const lastStart = lrcLines[lrcLines.length - 1]!.timeSec;
  const durationSec =
    typeof rec.durationSec === 'number' && Number.isFinite(rec.durationSec) && rec.durationSec > 5
      ? Math.max(Math.ceil(lastStart + 3), Math.round(rec.durationSec))
      : Math.max(12, Math.ceil(lastStart + 4.5));

  const vocalTips = Array.isArray(rec.vocalTips)
    ? rec.vocalTips.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : undefined;

  return {
    id,
    title: title.slice(0, 96),
    artist:
      typeof rec.artist === 'string' && rec.artist.trim()
        ? rec.artist.trim().slice(0, 64)
        : 'Nightingale Artist',
    bpm,
    key: typeof rec.key === 'string' && rec.key.trim() ? rec.key.trim().slice(0, 24) : 'C Major',
    durationSec,
    source: sanitizeSource(rec.source),
    ...(typeof rec.genre === 'string' && rec.genre.trim() ? { genre: rec.genre.trim() } : {}),
    ...(vocalTips && vocalTips.length > 0 ? { vocalTips } : {}),
    lrcLines,
    createdAt:
      typeof rec.createdAt === 'string' && rec.createdAt.trim()
        ? rec.createdAt
        : new Date().toISOString(),
  };
}

function sanitizeGrade(raw: unknown): ScoreGrade {
  if (raw === 'S' || raw === 'A' || raw === 'B' || raw === 'C') return raw;
  return 'B';
}

function sanitizeLeaderboard(raw: unknown): LeaderboardEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: LeaderboardEntry[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    if (typeof rec.songId !== 'string' || typeof rec.songTitle !== 'string') return;
    out.push({
      id: typeof rec.id === 'string' ? rec.id : `lb-${idx}`,
      songId: rec.songId,
      songTitle: rec.songTitle,
      singerName: typeof rec.singerName === 'string' && rec.singerName.trim() ? rec.singerName.trim() : 'Guest Star',
      score: typeof rec.score === 'number' && Number.isFinite(rec.score) ? Math.max(0, Math.round(rec.score)) : 0,
      accuracyPct:
        typeof rec.accuracyPct === 'number' && Number.isFinite(rec.accuracyPct)
          ? Math.max(0, Math.min(100, Math.round(rec.accuracyPct)))
          : 0,
      maxCombo:
        typeof rec.maxCombo === 'number' && Number.isFinite(rec.maxCombo)
          ? Math.max(0, Math.round(rec.maxCombo))
          : 0,
      grade: sanitizeGrade(rec.grade),
      keyShift: clampKeyShift(typeof rec.keyShift === 'number' ? rec.keyShift : 0),
      tempoPct: clampTempoPercent(typeof rec.tempoPct === 'number' ? rec.tempoPct : 100),
      playedAt: typeof rec.playedAt === 'string' ? rec.playedAt : new Date().toISOString(),
    });
  });
  return out.slice(0, 50);
}

function sanitizeQueue(raw: unknown, validSongIds: Set<string>): QueueItem[] {
  if (!Array.isArray(raw)) return [];
  const out: QueueItem[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    if (typeof rec.songId !== 'string' || !validSongIds.has(rec.songId)) return;
    out.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id : `q-${idx}`,
      songId: rec.songId,
      requestedBy:
        typeof rec.requestedBy === 'string' && rec.requestedBy.trim()
          ? rec.requestedBy.trim().slice(0, 32)
          : 'Guest Star',
      keyShift: clampKeyShift(typeof rec.keyShift === 'number' ? rec.keyShift : 0),
    });
  });
  return out.slice(0, 100);
}

export function loadPersistedState(): AppPersistedState {
  const defaults = createDefaultState();
  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppPersistedState>;
    if (!parsed || typeof parsed !== 'object') return defaults;

    const loadedSongs = Array.isArray(parsed.songs)
      ? parsed.songs
          .map((s, i) => sanitizeSong(s, i))
          .filter((s): s is KaraokeSong => s !== null)
      : [];

    // Always ensure built-in songs exist if user cleared everything
    const songs = loadedSongs.length > 0 ? loadedSongs : [...BUILTIN_KARAOKE_SONGS];
    const validIds = new Set(songs.map((s) => s.id));
    const activeSongId =
      typeof parsed.activeSongId === 'string' && validIds.has(parsed.activeSongId)
        ? parsed.activeSongId
        : songs[0]!.id;

    const locale: Locale = parsed.locale === 'zh' ? 'zh' : 'en';
    const theme: ThemePreference =
      parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : 'auto';
    const rawSettings = parsed.settings ?? defaults.settings;

    return {
      version: 1,
      locale,
      theme,
      activeSongId,
      songs,
      queue: sanitizeQueue(parsed.queue, validIds),
      leaderboard: sanitizeLeaderboard(parsed.leaderboard),
      settings: {
        vocalGuide: rawSettings.vocalGuide !== false,
        keyShift: clampKeyShift(rawSettings.keyShift ?? 0),
        tempoPct: clampTempoPercent(rawSettings.tempoPct ?? 100),
        micMode: rawSettings.micMode === 'mic' ? 'mic' : 'practice',
        volume:
          typeof rawSettings.volume === 'number' && Number.isFinite(rawSettings.volume)
            ? Math.max(0, Math.min(1, rawSettings.volume))
            : 0.72,
      },
      singerName:
        typeof parsed.singerName === 'string' && parsed.singerName.trim()
          ? parsed.singerName.trim().slice(0, 32)
          : defaults.singerName,
    };
  } catch {
    return defaults;
  }
}

export function savePersistedState(state: AppPersistedState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    // Strip transient session object URLs before saving
    const serializable: AppPersistedState = {
      ...state,
      songs: state.songs.map((song) => {
        const { audioUrl: _omitUrl, audioFileName: _omitName, ...rest } = song;
        return rest;
      }),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // Best-effort local persistence
  }
}

export function exportSongbookJson(state: AppPersistedState): string {
  const payload = {
    app: 'nightingale',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    songs: state.songs.map((s) => {
      const { audioUrl: _omitUrl, audioFileName: _omitName, ...rest } = s;
      return rest;
    }),
    queue: state.queue,
    leaderboard: state.leaderboard,
  };
  return JSON.stringify(payload, null, 2);
}

export function importSongbookJson(
  rawJson: string,
  current: AppPersistedState,
): { readonly ok: true; readonly nextState: AppPersistedState; readonly importedCount: number } | { readonly ok: false; readonly message: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, message: 'Invalid JSON file. Choose a Nightingale songbook .json export.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, message: 'Songbook JSON must be an object with a songs array.' };
  }

  const rec = parsed as Record<string, unknown>;
  const rawSongs = Array.isArray(rec.songs) ? rec.songs : [];
  const sanitized = rawSongs
    .map((s, i) => sanitizeSong(s, i))
    .filter((s): s is KaraokeSong => s !== null);

  if (sanitized.length === 0) {
    return { ok: false, message: 'No valid karaoke songs with LRC lines found in JSON.' };
  }

  const byId = new Map<string, KaraokeSong>();
  for (const s of current.songs) byId.set(s.id, s);
  let importedCount = 0;
  for (const s of sanitized) {
    if (!byId.has(s.id)) importedCount += 1;
    byId.set(s.id, s);
  }

  const mergedSongs = [...byId.values()];
  const validIds = new Set(mergedSongs.map((s) => s.id));
  const extraQueue = sanitizeQueue(rec.queue, validIds);
  const extraLb = sanitizeLeaderboard(rec.leaderboard);

  return {
    ok: true,
    importedCount: importedCount || sanitized.length,
    nextState: {
      ...current,
      songs: mergedSongs,
      queue: extraQueue.length > 0 ? extraQueue : current.queue,
      leaderboard:
        extraLb.length > 0
          ? [...extraLb, ...current.leaderboard].slice(0, 50)
          : current.leaderboard,
    },
  };
}
