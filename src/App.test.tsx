import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { NimiLocalAppTextTurnInput } from '@nimiplatform/sdk/app';
import { App } from './App';
import { createDefaultState } from './core/storage';
import type { NimiShellElement, RequireRuntimeFn } from './nimi/runtime';

function createMockShell(): NimiShellElement {
  const target = new EventTarget();
  return Object.assign(target, {
    scope: null,
  }) as unknown as NimiShellElement;
}

describe('Nightingale Nimi App UI, AI Vocal Coach Add-Song Flow & Transient Disconnect Retention', () => {
  it('opens local-first karaoke stage with zero login wall, zero permanent model pill, and live key/vocal-guide controls', () => {
    const initial = createDefaultState();
    const mockRequire = vi.fn() as unknown as RequireRuntimeFn;
    const mockShell = createMockShell();

    const { container } = render(
      <App initialState={initial} requireRuntimeFn={mockRequire} shell={mockShell} />,
    );

    // Zero startup runtime prompts
    expect(mockRequire).not.toHaveBeenCalled();

    // Required top-level stable hooks
    expect(screen.getByTestId('ng-stage-view')).toBeInTheDocument();
    expect(screen.getByTestId('ng-song-count')).toHaveTextContent('4');
    expect(screen.getByTestId('ng-open-ai-btn')).toBeInTheDocument();

    // Zero intrusive permanent `<nimi-model-pill>` outside the on-demand drawer
    expect(screen.queryByTestId('ng-ai-drawer')).not.toBeInTheDocument();
    expect(container.querySelector('nimi-model-pill')).toBeNull();

    // Transposing key up updates G Major -> G# Major (+1 st) immediately
    fireEvent.click(screen.getByRole('button', { name: 'Transpose key up' }));
    expect(screen.getByText(/G# Major \(\+1 st\)/u)).toBeInTheDocument();

    // Toggling Vocal Guide updates button label cleanly
    fireEvent.click(screen.getByRole('button', { name: /Vocal Guide On/u }));
    expect(screen.getByRole('button', { name: /Vocal Guide Off/u })).toBeInTheDocument();
  });

  it('generates a custom karaoke duet via vocal_coach and adds it to stage & queue (song count 4 -> 5)', async () => {
    const initial = createDefaultState();
    const mockShell = createMockShell();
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
                      title: 'Synthwave Starlight Duet',
                      artist: 'Nightingale AI Coach',
                      bpm: 112,
                      key: 'G Major',
                      vocalTips: [
                        'Take a relaxed breath before the chorus jump to D5.',
                        'Blend Singer A and Singer B evenly on the final refrain.',
                      ],
                      lrcLines: [
                        { timeSec: 2.0, text: 'Magenta spotlights sweep across the room', targetMidi: 67, singer: 'A' },
                        { timeSec: 5.4, text: 'Every synth chord starts to bloom', targetMidi: 71, singer: 'B' },
                        { timeSec: 8.8, text: 'Sing together in the G Major glow', targetMidi: 74, singer: 'All' },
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

    const { container } = render(
      <App initialState={initial} requireRuntimeFn={mockRequire} shell={mockShell} />,
    );

    // Open on-demand AI Vocal Coach drawer
    fireEvent.click(screen.getByTestId('ng-open-ai-btn'));
    expect(screen.getByTestId('ng-ai-drawer')).toBeInTheDocument();

    // `<nimi-model-pill slot-id="vocal_coach">` mounted ONLY inside the drawer
    const pill = container.querySelector('nimi-model-pill');
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute('slot-id')).toBe('vocal_coach');

    // Load sample prompt
    fireEvent.click(screen.getByTestId('ng-ai-sample-btn'));
    const input = screen.getByTestId('ng-ai-input') as HTMLTextAreaElement;
    expect(input.value).toContain('112 BPM');
    expect(input.value).toContain('G Major');

    // Generate song
    fireEvent.click(screen.getByTestId('ng-ai-generate-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('ng-ai-apply-btn')).toBeInTheDocument();
    });

    expect(mockRequire).toHaveBeenCalledWith(
      expect.objectContaining({
        feature: 'AI Vocal Coach',
        slotId: 'vocal_coach',
      }),
    );
    expect(capturedInput!.selection).toEqual({ slotId: 'vocal_coach' });
    expect(capturedInput!.maxTokens).toBe(2400);

    // 1-click Add Song to Stage & Queue increments ng-song-count 4 -> 5 and loads stage
    expect(screen.getByTestId('ng-song-count')).toHaveTextContent('4');
    fireEvent.click(screen.getByTestId('ng-ai-apply-btn'));
    expect(screen.getByTestId('ng-song-count')).toHaveTextContent('5');
    expect(screen.getByTestId('ng-stage-view').getAttribute('aria-label')).toContain(
      'Synthwave Starlight Duet',
    );
  });

  it('surfaces runtime AI failures cleanly inside ng-ai-error', async () => {
    const initial = createDefaultState();
    const mockShell = createMockShell();

    const mockRequire: RequireRuntimeFn = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: new AbortController().signal,
        client: {
          ai: {
            text: {
              streamTurn: async () => {
                async function* gen() {
                  yield {
                    type: 'failed',
                    reasonCode: 'MODEL_UNAVAILABLE',
                    actionHint: 'Select a model for vocal_coach in Nimi Center',
                  };
                }
                return Object.assign(gen(), { cancel: async () => undefined });
              },
            },
          },
        },
      },
    })) as unknown as RequireRuntimeFn;

    render(<App initialState={initial} requireRuntimeFn={mockRequire} shell={mockShell} />);

    fireEvent.click(screen.getByTestId('ng-open-ai-btn'));
    fireEvent.click(screen.getByTestId('ng-ai-sample-btn'));
    fireEvent.click(screen.getByTestId('ng-ai-generate-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('ng-ai-error')).toHaveTextContent(/MODEL_UNAVAILABLE/u);
    });
  });

  it('retains all local songs, active track, and queue across nimi:scope-change transient disconnect', () => {
    const initial = createDefaultState();
    const mockShell = createMockShell();

    render(<App initialState={initial} shell={mockShell} />);

    expect(screen.getByTestId('ng-song-count')).toHaveTextContent('4');
    fireEvent.click(screen.getByText('Tokyo Raindrop Groove'));
    expect(screen.getByTestId('ng-stage-view').getAttribute('aria-label')).toContain(
      'Tokyo Raindrop Groove',
    );

    act(() => {
      mockShell.dispatchEvent(
        new CustomEvent('nimi:scope-change', {
          detail: {
            scope: null,
            retained: true,
            reason: 'transient-disconnect',
          },
        }),
      );
    });

    expect(screen.getByTestId('ng-song-count')).toHaveTextContent('4');
    expect(screen.getByTestId('ng-stage-view').getAttribute('aria-label')).toContain(
      'Tokyo Raindrop Groove',
    );
  });
});
