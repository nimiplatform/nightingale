import { describe, expect, it, vi } from 'vitest';
import type { NimiAppIntegrationProvider } from '@nimiplatform/sdk/app';
import { BUILTIN_KARAOKE_SONGS } from '@/core/karaoke';
import type { KaraokeSong } from '@/core/types';
import {
  dispatchNightingaleSongbookOperation,
  NIGHTINGALE_SONGBOOK_INTEGRATION_ID,
  NIGHTINGALE_SONGBOOK_OPERATIONS,
  resolveNightingaleIntegrationProvider,
  serveNightingaleSongbookScope,
  SONGBOOK_ADD_SONG_OP,
  SONGBOOK_LIST_OP,
  type NightingaleSongbookStoreAdapter,
} from './songbook-provider';
import type { NimiAppScope } from './runtime';

function createMemoryStore(): {
  songs: KaraokeSong[];
  activeSongId: string;
  queueLength: number;
  adapter: NightingaleSongbookStoreAdapter;
} {
  const state = {
    songs: [...BUILTIN_KARAOKE_SONGS],
    activeSongId: BUILTIN_KARAOKE_SONGS[0]!.id,
    queueLength: 1,
  };
  return {
    get songs() {
      return state.songs;
    },
    get activeSongId() {
      return state.activeSongId;
    },
    get queueLength() {
      return state.queueLength;
    },
    adapter: {
      readSongbook: () => ({
        songs: state.songs,
        activeSongId: state.activeSongId,
        queueLength: state.queueLength,
      }),
      addSong: (song, { loadImmediately, enqueue }) => {
        state.songs = [...state.songs, song];
        if (loadImmediately) state.activeSongId = song.id;
        if (enqueue) state.queueLength += 1;
        return state.songs.length;
      },
    },
  };
}

describe('Nightingale Songbook Integration Provider (io.github.nimiplatform.nightingale.songbook.v1)', () => {
  it('declares songbook.list and songbook.add_song with retryPolicy none and supportsCancel false', () => {
    expect(NIGHTINGALE_SONGBOOK_INTEGRATION_ID).toBe(
      'io.github.nimiplatform.nightingale.songbook.v1',
    );
    expect(NIGHTINGALE_SONGBOOK_OPERATIONS).toHaveLength(2);
    for (const op of NIGHTINGALE_SONGBOOK_OPERATIONS) {
      expect(op.retryPolicy).toBe('none');
      expect(op.supportsCancel).toBe(false);
    }
    expect(NIGHTINGALE_SONGBOOK_OPERATIONS.map((o) => o.name)).toEqual([
      SONGBOOK_LIST_OP,
      SONGBOOK_ADD_SONG_OP,
    ]);
  });

  it('lists songs with query/source filters and adds songs from structured lrcLines or raw lrcText', () => {
    const store = createMemoryStore();

    const listAll = dispatchNightingaleSongbookOperation(store.adapter, SONGBOOK_LIST_OP, '{}');
    expect('songs' in listAll && listAll.totalSongs).toBe(4);

    const filtered = dispatchNightingaleSongbookOperation(
      store.adapter,
      SONGBOOK_LIST_OP,
      JSON.stringify({ query: 'tokyo', limit: 5 }),
    );
    expect('songs' in filtered && filtered.songs).toHaveLength(1);
    expect('songs' in filtered && filtered.songs[0]!.title).toBe('Tokyo Raindrop Groove');

    const addedStructured = dispatchNightingaleSongbookOperation(
      store.adapter,
      SONGBOOK_ADD_SONG_OP,
      JSON.stringify({
        title: 'Starlight Duet',
        artist: 'Partner App',
        bpm: 118,
        key: 'E Major',
        lrcLines: [
          { timeSec: 2, text: 'Hold the mic up to the sky', targetMidi: 68, singer: 'A' },
          { timeSec: 5.5, text: 'Watch the purple spotlights fly', targetMidi: 71, singer: 'All' },
        ],
      }),
    );
    expect('added' in addedStructured && addedStructured.added).toBe(true);
    expect('totalSongs' in addedStructured && addedStructured.totalSongs).toBe(5);

    const addedRawLrc = dispatchNightingaleSongbookOperation(
      store.adapter,
      SONGBOOK_ADD_SONG_OP,
      JSON.stringify({
        title: 'Raw LRC Track',
        lrcText: '[00:02.00][A] Singing from raw LRC text {midi:64}',
      }),
    );
    expect('totalSongs' in addedRawLrc && addedRawLrc.totalSongs).toBe(6);

    expect(() =>
      dispatchNightingaleSongbookOperation(
        store.adapter,
        SONGBOOK_ADD_SONG_OP,
        JSON.stringify({ title: 'No Lyrics' }),
      ),
    ).toThrow('NIGHTINGALE_INVALID_LYRICS');
  });

  it('resolves scope.client.integration directly and serves register -> poll -> complete -> unregister', async () => {
    const store = createMemoryStore();
    const controller = new AbortController();
    const completeCalls: Array<{ callId: string; resultJson: string; errorCode: string }> = [];
    let pollCount = 0;

    const mockProvider: NimiAppIntegrationProvider = {
      registerProvider: vi.fn(async () => ({ targetRef: 'target-ng-1' })),
      unregisterProvider: vi.fn(async () => undefined),
      pollProvider: vi.fn(async () => {
        pollCount += 1;
        if (pollCount === 1) {
          return {
            calls: [
              {
                callId: 'call-list-1',
                targetRef: 'target-ng-1',
                operation: SONGBOOK_LIST_OP,
                inputJson: '{}',
              },
            ],
          };
        }
        controller.abort();
        return { calls: [] };
      }),
      completeProvider: vi.fn(async (req) => {
        completeCalls.push(req);
      }),
    } as unknown as NimiAppIntegrationProvider;

    const resolved = resolveNightingaleIntegrationProvider({
      signal: controller.signal,
      client: { integration: mockProvider },
    } as unknown as NimiAppScope);
    expect(resolved).toBe(mockProvider);

    await serveNightingaleSongbookScope(mockProvider, store.adapter, controller.signal);

    expect(mockProvider.registerProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationId: NIGHTINGALE_SONGBOOK_INTEGRATION_ID,
      }),
    );
    expect(completeCalls).toHaveLength(1);
    expect(completeCalls[0]!.errorCode).toBe('');
    const result = JSON.parse(completeCalls[0]!.resultJson) as { totalSongs: number };
    expect(result.totalSongs).toBe(4);
    expect(mockProvider.unregisterProvider).toHaveBeenCalledWith({
      targetRef: 'target-ng-1',
    });
  });
});
