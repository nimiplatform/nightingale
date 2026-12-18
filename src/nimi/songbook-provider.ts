import {
  getNimiShell,
  requireNimiRuntime,
  waitForNimiShell,
  type NimiAppScope,
  type NimiRequireRuntimeResult,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import type {
  NimiAppIntegrationProvider,
  NimiIntegrationProviderOperation,
} from '@nimiplatform/sdk/app';
import { parseLrc } from '@/core/karaoke';
import { loadPersistedState, savePersistedState } from '@/core/storage';
import type { KaraokeSong, SongSource } from '@/core/types';
import { sanitizeKaraokeLrcLines } from './coach';

export const NIGHTINGALE_SONGBOOK_INTEGRATION_ID =
  'io.github.nimiplatform.nightingale.songbook.v1';
export const NIGHTINGALE_SONGBOOK_DISPLAY_NAME =
  'Nightingale · Karaoke Songbook & Stage Provider';
export const SONGBOOK_LIST_OP = 'songbook.list';
export const SONGBOOK_ADD_SONG_OP = 'songbook.add_song';

export interface SongbookSummaryItem {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly bpm: number;
  readonly key: string;
  readonly durationSec: number;
  readonly source: SongSource;
  readonly lineCount: number;
}

export interface SongbookListOutput {
  readonly activeSongId: string;
  readonly queueLength: number;
  readonly totalSongs: number;
  readonly songs: readonly SongbookSummaryItem[];
}

export interface SongbookAddSongOutput {
  readonly added: true;
  readonly totalSongs: number;
  readonly song: SongbookSummaryItem;
}

const SONGBOOK_LIST_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    source: { type: 'string', enum: ['builtin', 'local', 'ai'] },
    query: { type: 'string' },
    limit: { type: 'integer', minimum: 1, maximum: 200 },
  },
});

const SONGBOOK_SUMMARY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    artist: { type: 'string' },
    bpm: { type: 'integer' },
    key: { type: 'string' },
    durationSec: { type: 'number' },
    source: { type: 'string' },
    lineCount: { type: 'integer' },
  },
  required: ['id', 'title', 'artist', 'bpm', 'key', 'durationSec', 'source', 'lineCount'],
};

const SONGBOOK_LIST_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    activeSongId: { type: 'string' },
    queueLength: { type: 'integer' },
    totalSongs: { type: 'integer' },
    songs: {
      type: 'array',
      items: SONGBOOK_SUMMARY_SCHEMA,
    },
  },
  required: ['activeSongId', 'queueLength', 'totalSongs', 'songs'],
});

const SONGBOOK_ADD_SONG_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string', minLength: 1 },
    artist: { type: 'string' },
    bpm: { type: 'number', minimum: 50, maximum: 220 },
    key: { type: 'string' },
    vocalTips: { type: 'array', items: { type: 'string' } },
    lrcText: { type: 'string' },
    loadImmediately: { type: 'boolean' },
    enqueue: { type: 'boolean' },
    lrcLines: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          timeSec: { type: 'number', minimum: 0 },
          text: { type: 'string', minLength: 1 },
          targetMidi: { type: 'number', minimum: 45, maximum: 88 },
          singer: { type: 'string', enum: ['A', 'B', 'All'] },
        },
        required: ['timeSec', 'text'],
      },
    },
  },
  required: ['title'],
});

const SONGBOOK_ADD_SONG_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    added: { type: 'boolean' },
    totalSongs: { type: 'integer' },
    song: SONGBOOK_SUMMARY_SCHEMA,
  },
  required: ['added', 'totalSongs', 'song'],
});

export const NIGHTINGALE_SONGBOOK_OPERATIONS: readonly NimiIntegrationProviderOperation[] =
  Object.freeze([
    {
      name: SONGBOOK_LIST_OP,
      displayName: 'List karaoke songs in Nightingale songbook',
      description:
        'Lists built-in backing tracks, local .lrc imports, and AI-written karaoke songs in Nightingale with optional source, query, and limit filters.',
      inputSchemaJson: SONGBOOK_LIST_INPUT_SCHEMA,
      outputSchemaJson: SONGBOOK_LIST_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
    {
      name: SONGBOOK_ADD_SONG_OP,
      displayName: 'Add playable karaoke song to Nightingale songbook',
      description:
        'Validates and inserts a structured karaoke song (title, artist, BPM, key, vocalTips, and timestamped lrcLines or .lrc text) into Nightingale and optionally loads or queues it on stage.',
      inputSchemaJson: SONGBOOK_ADD_SONG_INPUT_SCHEMA,
      outputSchemaJson: SONGBOOK_ADD_SONG_OUTPUT_SCHEMA,
      effect: 'write',
      supportsCancel: false,
      retryPolicy: 'none',
    },
  ]);

export interface NightingaleSongbookStoreAdapter {
  readonly readSongbook: () => {
    readonly songs: readonly KaraokeSong[];
    readonly activeSongId: string;
    readonly queueLength: number;
  };
  readonly addSong: (
    song: KaraokeSong,
    options: { readonly loadImmediately: boolean; readonly enqueue: boolean },
  ) => number;
}

function toSongbookSummary(song: KaraokeSong): SongbookSummaryItem {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    bpm: song.bpm,
    key: song.key,
    durationSec: song.durationSec,
    source: song.source,
    lineCount: song.lrcLines.length,
  };
}

export function dispatchNightingaleSongbookOperation(
  store: NightingaleSongbookStoreAdapter,
  operation: string,
  inputJson: string,
): SongbookListOutput | SongbookAddSongOutput {
  let parsedInput: Record<string, unknown> = {};
  if (inputJson && inputJson.trim()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(inputJson);
    } catch {
      throw new Error('NIGHTINGALE_INVALID_INPUT');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('NIGHTINGALE_INVALID_INPUT');
    }
    parsedInput = parsed as Record<string, unknown>;
  }

  if (operation === SONGBOOK_LIST_OP) {
    const library = store.readSongbook();
    const sourceFilter = parsedInput.source;
    if (
      sourceFilter !== undefined &&
      sourceFilter !== 'builtin' &&
      sourceFilter !== 'local' &&
      sourceFilter !== 'ai'
    ) {
      throw new Error('NIGHTINGALE_INVALID_INPUT');
    }

    const query = typeof parsedInput.query === 'string' ? parsedInput.query.trim().toLowerCase() : '';
    const limit =
      typeof parsedInput.limit === 'number' && Number.isFinite(parsedInput.limit) && parsedInput.limit > 0
        ? Math.min(200, Math.floor(parsedInput.limit))
        : 50;

    const filtered = library.songs.filter((song) => {
      if (sourceFilter && song.source !== sourceFilter) return false;
      if (query) {
        const hay = `${song.title} ${song.artist} ${song.key} ${song.genre ?? ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    return {
      activeSongId: library.activeSongId,
      queueLength: library.queueLength,
      totalSongs: library.songs.length,
      songs: filtered.slice(0, limit).map(toSongbookSummary),
    };
  }

  if (operation === SONGBOOK_ADD_SONG_OP) {
    const title = typeof parsedInput.title === 'string' ? parsedInput.title.trim() : '';
    if (!title) {
      throw new Error('NIGHTINGALE_INVALID_INPUT');
    }

    let lrcLines = sanitizeKaraokeLrcLines(parsedInput.lrcLines, 'ext-lrc');
    let parsedFromText: ReturnType<typeof parseLrc> | null = null;
    if (lrcLines.length === 0 && typeof parsedInput.lrcText === 'string' && parsedInput.lrcText.trim()) {
      parsedFromText = parseLrc(parsedInput.lrcText, {
        fallbackTitle: title,
        idPrefix: 'ext-lrc',
      });
      lrcLines = [...parsedFromText.lines];
    }

    if (lrcLines.length === 0) {
      throw new Error('NIGHTINGALE_INVALID_LYRICS');
    }

    const artist =
      typeof parsedInput.artist === 'string' && parsedInput.artist.trim()
        ? parsedInput.artist.trim()
        : parsedFromText?.artist || 'Nimi Integration Song';
    const bpm =
      typeof parsedInput.bpm === 'number' && Number.isFinite(parsedInput.bpm)
        ? Math.max(50, Math.min(220, Math.round(parsedInput.bpm)))
        : parsedFromText?.bpm ?? 112;
    const key =
      typeof parsedInput.key === 'string' && parsedInput.key.trim()
        ? parsedInput.key.trim()
        : parsedFromText?.key || 'G Major';
    const vocalTips = Array.isArray(parsedInput.vocalTips)
      ? parsedInput.vocalTips.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : undefined;
    const loadImmediately = parsedInput.loadImmediately !== false;
    const enqueue = parsedInput.enqueue !== false;

    const lastStart = lrcLines[lrcLines.length - 1]!.timeSec;
    const newSong: KaraokeSong = {
      id: `song-int-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.slice(0, 96),
      artist: artist.slice(0, 64),
      bpm,
      key: key.slice(0, 28),
      durationSec: Math.max(16, Math.ceil(lastStart + 4.5)),
      source: 'ai',
      genre: 'Integration Chart',
      ...(vocalTips && vocalTips.length > 0 ? { vocalTips } : {}),
      lrcLines,
      createdAt: new Date().toISOString(),
    };

    const totalSongs = store.addSong(newSong, { loadImmediately, enqueue });
    return {
      added: true,
      totalSongs,
      song: toSongbookSummary(newSong),
    };
  }

  throw new Error('NIGHTINGALE_UNSUPPORTED_OPERATION');
}

/**
 * Resolves the integration provider directly from `scope.client.integration`
 * without importing runtime code from `@nimiplatform/sdk`.
 */
export function resolveNightingaleIntegrationProvider(
  scope: NimiAppScope,
): NimiAppIntegrationProvider | null {
  const candidate = (
    scope.client as { integration?: Partial<NimiAppIntegrationProvider> }
  ).integration;
  if (
    candidate &&
    typeof candidate.registerProvider === 'function' &&
    typeof candidate.unregisterProvider === 'function' &&
    typeof candidate.pollProvider === 'function' &&
    typeof candidate.completeProvider === 'function'
  ) {
    return candidate as NimiAppIntegrationProvider;
  }
  return null;
}

/**
 * On-demand runtime check helper for integration setup, intentionally omitting `action`
 * because `NimiRequireRuntimeAction` does not include an integration action.
 */
export async function requireNightingaleIntegrationRuntime(
  options: {
    readonly silent?: boolean;
    readonly signal?: AbortSignal;
  } = {},
): Promise<NimiRequireRuntimeResult> {
  return requireNimiRuntime({
    feature: 'Nightingale Songbook Integration',
    ...(options.silent !== undefined ? { silent: options.silent } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

export async function serveNightingaleSongbookScope(
  provider: NimiAppIntegrationProvider,
  store: NightingaleSongbookStoreAdapter,
  signal: AbortSignal,
): Promise<void> {
  const target = await provider.registerProvider({
    integrationId: NIGHTINGALE_SONGBOOK_INTEGRATION_ID,
    displayName: NIGHTINGALE_SONGBOOK_DISPLAY_NAME,
    skill:
      'List karaoke songs in Nightingale and add custom timestamped .lrc karaoke songs with target melody pitches directly onto the stage and party queue.',
    operations: [...NIGHTINGALE_SONGBOOK_OPERATIONS],
  });

  try {
    while (!signal.aborted) {
      let batch;
      try {
        batch = await provider.pollProvider({ waitMs: 25_000 });
      } catch {
        if (signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      for (const call of batch.calls) {
        if (signal.aborted) return;
        let resultJson = '';
        let errorCode = '';
        try {
          if (call.targetRef !== target.targetRef) {
            throw new Error('NIGHTINGALE_TARGET_MISMATCH');
          }
          const payload = dispatchNightingaleSongbookOperation(
            store,
            call.operation,
            call.inputJson,
          );
          resultJson = JSON.stringify(payload);
        } catch (cause) {
          resultJson = '';
          errorCode =
            cause instanceof Error && /^NIGHTINGALE_[A-Z_]+$/u.test(cause.message)
              ? cause.message
              : 'NIGHTINGALE_OPERATION_FAILED';
        }

        if (!signal.aborted) {
          await provider
            .completeProvider({
              callId: call.callId,
              resultJson,
              errorCode,
            })
            .catch(() => undefined);
        }
      }
    }
  } finally {
    await provider
      .unregisterProvider({ targetRef: target.targetRef })
      .catch(() => undefined);
  }
}

/**
 * Passively attaches to `<nimi-shell>` and registers `io.github.nimiplatform.nightingale.songbook.v1`
 * whenever a connected Runtime scope provides `scope.client.integration`.
 */
export function attachNightingaleSongbookProvider(
  options: {
    readonly shell?: NimiShellElement | null;
    readonly store?: NightingaleSongbookStoreAdapter;
  } = {},
): () => void {
  const store: NightingaleSongbookStoreAdapter = options.store ?? {
    readSongbook: () => {
      const state = loadPersistedState();
      return {
        songs: state.songs,
        activeSongId: state.activeSongId,
        queueLength: state.queue.length,
      };
    },
    addSong: (song, { loadImmediately, enqueue }) => {
      const state = loadPersistedState();
      const nextSongs = [...state.songs, song];
      const nextQueue = enqueue
        ? [
            ...state.queue,
            {
              id: `queue-int-${Date.now()}`,
              songId: song.id,
              requestedBy: 'Nimi Integration',
              keyShift: 0,
            },
          ]
        : state.queue;
      savePersistedState({
        ...state,
        songs: nextSongs,
        queue: nextQueue,
        activeSongId: loadImmediately ? song.id : state.activeSongId,
      });
      return nextSongs.length;
    },
  };

  let disposed = false;
  let activeController: AbortController | null = null;
  let activeScopeRef: NimiAppScope | null = null;
  let boundShell: NimiShellElement | null = null;

  const stopCurrent = (): void => {
    activeController?.abort();
    activeController = null;
    activeScopeRef = null;
  };

  const startForScope = (scope: NimiAppScope | null | undefined): void => {
    if (disposed) return;
    if (!scope || scope.signal.aborted) {
      stopCurrent();
      return;
    }
    if (activeScopeRef === scope) return;
    stopCurrent();

    const provider = resolveNightingaleIntegrationProvider(scope);
    if (!provider) return;

    const controller = new AbortController();
    activeController = controller;
    activeScopeRef = scope;

    const onScopeAbort = () => controller.abort();
    scope.signal.addEventListener('abort', onScopeAbort, { once: true });

    void serveNightingaleSongbookScope(provider, store, controller.signal)
      .catch(() => {
        // Provider unavailable or integration.provide not active on this session.
      })
      .finally(() => {
        scope.signal.removeEventListener('abort', onScopeAbort);
        if (activeController === controller) {
          activeController = null;
          activeScopeRef = null;
        }
      });
  };

  const onScopeChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ scope?: NimiAppScope | null }>).detail;
    startForScope(detail?.scope ?? null);
  };

  const onDisconnected = (): void => {
    stopCurrent();
  };

  const onRevoked = (): void => {
    stopCurrent();
  };

  const bind = (shell: NimiShellElement): void => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:disconnected', onDisconnected);
    shell.addEventListener('nimi:revoked', onRevoked);
    startForScope(shell.scope);
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 15_000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    stopCurrent();
    if (boundShell) {
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:disconnected', onDisconnected);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}
