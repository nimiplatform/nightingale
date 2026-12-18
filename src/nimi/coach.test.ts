import { describe, expect, it, vi } from 'vitest';
import type { NimiLocalAppTextTurnInput } from '@nimiplatform/sdk/app';
import {
  COACH_MAX_TOKENS,
  composeKaraokeSongWithAi,
  parseAiKaraokeResponse,
  SAMPLE_SONG_PROMPT,
  VOCAL_COACH_SLOT_ID,
} from './coach';
import { NIMI_CONNECTION_REQUIRED_REASON_CODE, type RequireRuntimeFn } from './runtime';

describe('AI Karaoke Songwriter & Vocal Coach (vocal_coach)', () => {
  it('parses fenced JSON with timestamp strings, note names, and clamps out-of-range values', () => {
    const fenced = [
      'Here is your custom duet chart:',
      '```json',
      JSON.stringify({
        title: 'Neon Horizon Duet',
        artist: 'Nightingale AI Studio',
        bpm: 999,
        key: 'G Major',
        vocalTips: [
          'Take a quiet rib-expanding breath two beats before the chorus.',
          'Keep Singer B bright and crisp on the upper harmony.',
        ],
        lrcLines: [
          { timeSec: '00:08.50', text: 'Together in the violet stage glow', targetMidi: 'D5', singer: 'All' },
          { timeSec: 2.0, text: 'Midnight synths begin to rise', targetMidi: 67, singer: 'A' },
          { timeSec: 5.2, text: 'Answering under starry skies', targetMidi: 71, singer: 'B' },
        ],
      }),
      '```',
    ].join('\n');

    const draft = parseAiKaraokeResponse(fenced);
    expect(draft.title).toBe('Neon Horizon Duet');
    expect(draft.bpm).toBe(220); // clamped from 999
    expect(draft.key).toBe('G Major');
    expect(draft.vocalTips).toHaveLength(2);
    expect(draft.lrcLines).toHaveLength(3);
    // Chronologically sorted
    expect(draft.lrcLines[0]!.timeSec).toBe(2);
    expect(draft.lrcLines[0]!.singer).toBe('A');
    expect(draft.lrcLines[2]!.timeSec).toBe(8.5);
    expect(draft.lrcLines[2]!.targetMidi).toBe(74); // D5
    expect(draft.lrcLines[2]!.singer).toBe('All');
  });

  it('rejects malformed JSON and empty lrcLines explicitly', () => {
    expect(() => parseAiKaraokeResponse('not json at all')).toThrow('AI_SONG_INVALID_JSON');
    expect(() =>
      parseAiKaraokeResponse(JSON.stringify({ title: 'Empty', lrcLines: [] })),
    ).toThrow('AI_SONG_NO_LINES');
  });

  it('calls requireNimiRuntime with vocal_coach and maxTokens 2400 and streams structured output', async () => {
    let capturedInput: NimiLocalAppTextTurnInput | null = null;
    const mockRequire: RequireRuntimeFn = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: new AbortController().signal,
        client: {
          ai: {
            text: {
              streamTurn: async (input: NimiLocalAppTextTurnInput) => {
                capturedInput = input;
                async function* gen() {
                  yield {
                    type: 'delta',
                    text: JSON.stringify({
                      title: 'Electric Encore',
                      artist: 'Nightingale AI',
                      bpm: 112,
                      key: 'G Major',
                      vocalTips: ['Breathe low before bar 5.'],
                      lrcLines: [
                        { timeSec: 2, text: 'Lights up on the stage', targetMidi: 67, singer: 'A' },
                        { timeSec: 5.5, text: 'Sing the neon chorus', targetMidi: 71, singer: 'All' },
                      ],
                    }),
                  };
                  yield { type: 'completed' };
                }
                return Object.assign(gen(), { cancel: async () => undefined });
              },
            },
          },
        },
      },
    })) as unknown as RequireRuntimeFn;

    const deltas: string[] = [];
    const outcome = await composeKaraokeSongWithAi({
      context: { prompt: SAMPLE_SONG_PROMPT, locale: 'en' },
      onDelta: (d) => deltas.push(d),
      requireRuntimeFn: mockRequire,
    });

    expect(mockRequire).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: 'AI Vocal Coach',
        slotId: VOCAL_COACH_SLOT_ID,
      }),
    );
    expect(capturedInput!.selection).toEqual({ slotId: 'vocal_coach' });
    expect(capturedInput!.maxTokens).toBe(COACH_MAX_TOKENS);
    expect(deltas.length).toBeGreaterThan(0);
    expect(outcome.status).toBe('completed');
    if (outcome.status === 'completed') {
      expect(outcome.song.title).toBe('Electric Encore');
      expect(outcome.song.lrcLines).toHaveLength(2);
    }
  });

  it('returns connection-required cleanly when runtime is disconnected or slot unconfigured', async () => {
    const mockRequire: RequireRuntimeFn = vi.fn(async () => ({
      ok: false as const,
      reason: 'Connect Nimi PC to run AI Vocal Coach',
      reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
      prompted: true,
    })) as unknown as RequireRuntimeFn;

    const outcome = await composeKaraokeSongWithAi({
      context: { prompt: SAMPLE_SONG_PROMPT },
      requireRuntimeFn: mockRequire,
    });

    expect(outcome.status).toBe('connection-required');
  });
});
