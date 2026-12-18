import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Lightbulb,
  Loader2,
  Mic2,
  PlayCircle,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type { NightingaleStrings } from '@/core/i18n';
import { formatLrcTimestamp, midiToNoteName } from '@/core/karaoke';
import type { KaraokeSong, Locale } from '@/core/types';
import {
  composeKaraokeSongWithAi,
  karaokeDraftToSong,
  SAMPLE_SONG_PROMPT,
  VOCAL_COACH_SLOT_ID,
  type AiKaraokeDraft,
} from '@/nimi/coach';
import type { RequireRuntimeFn } from '@/nimi/runtime';

export interface AiVocalCoachDrawerProps {
  readonly open: boolean;
  readonly activeSong: KaraokeSong;
  readonly locale: Locale;
  readonly strings: NightingaleStrings;
  readonly requireRuntimeFn?: RequireRuntimeFn;
  readonly onClose: () => void;
  readonly onApplySong: (song: KaraokeSong) => void;
}

export function AiVocalCoachDrawer({
  open,
  activeSong,
  locale,
  strings,
  requireRuntimeFn,
  onClose,
  onApplySong,
}: AiVocalCoachDrawerProps) {
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamPreview, setStreamPreview] = useState('');
  const [draft, setDraft] = useState<AiKaraokeDraft | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open && abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setIsGenerating(false);
    }
  }, [open]);

  if (!open) return null;

  const handleLoadSample = () => {
    setPrompt(SAMPLE_SONG_PROMPT);
    setErrorMessage(null);
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsGenerating(false);
  };

  const handleGenerate = async () => {
    const trimmed = prompt.trim();
    if (!trimmed) {
      setErrorMessage('Enter a karaoke song theme or click "Load Sample Prompt" first.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsGenerating(true);
    setErrorMessage(null);
    setStreamPreview('');
    setDraft(null);
    setApplied(false);

    const outcome = await composeKaraokeSongWithAi({
      context: {
        prompt: trimmed,
        activeSongTitle: activeSong.title,
        activeSongKey: activeSong.key,
        locale,
      },
      signal: controller.signal,
      onDelta: (_delta, accumulated) => {
        setStreamPreview(accumulated);
      },
      ...(requireRuntimeFn ? { requireRuntimeFn } : {}),
    });

    if (abortRef.current === controller) {
      abortRef.current = null;
    }
    setIsGenerating(false);

    if (outcome.status === 'completed') {
      setDraft(outcome.song);
      setErrorMessage(null);
    } else if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
    } else if (outcome.status === 'connection-required') {
      // `<nimi-shell>` slides open Nimi Center on demand; keep drawer non-intrusive.
      setErrorMessage(null);
    }
  };

  const handleApply = () => {
    if (!draft) return;
    const song = karaokeDraftToSong(draft);
    onApplySong(song);
    setApplied(true);
  };

  return (
    <div
      data-testid="ng-ai-drawer"
      className="fixed inset-y-0 right-0 z-40 w-full max-w-[440px] flex flex-col border-l shadow-2xl"
      style={{
        backgroundColor: 'var(--ng-surface)',
        borderColor: 'var(--ng-border-strong)',
      }}
    >
      {/* Header */}
      <div
        className="px-4 py-3 border-b flex items-start justify-between gap-3"
        style={{ borderColor: 'var(--ng-border)' }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-fuchsia-400 shrink-0" />
            <h2 className="text-sm font-bold m-0 truncate">{strings.aiDrawerTitle}</h2>
          </div>
          <p className="text-xs text-[var(--ng-text-muted)] mt-0.5 mb-0">
            {strings.aiDrawerSubtitle}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close AI Vocal Coach"
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-[var(--ng-surface-hover)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* ONLY place `<nimi-model-pill>` is mounted in Nightingale */}
      <div
        className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
        style={{
          backgroundColor: 'var(--ng-surface-muted)',
          borderColor: 'var(--ng-border)',
        }}
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ng-text-muted)] ng-mono">
          {strings.aiModelSlotLabel}
        </span>
        <nimi-model-pill slot-id={VOCAL_COACH_SLOT_ID}></nimi-model-pill>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto ng-scrollbar p-4 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="ng-ai-goal-input" className="text-xs font-semibold">
              {strings.aiGoalLabel}
            </label>
            <button
              type="button"
              data-testid="ng-ai-sample-btn"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors hover:border-fuchsia-400 text-fuchsia-400"
              style={{
                backgroundColor: 'var(--ng-surface-muted)',
                borderColor: 'var(--ng-border-strong)',
              }}
            >
              <Wand2 className="w-3 h-3" />
              {strings.aiSampleBtn}
            </button>
          </div>

          <textarea
            id="ng-ai-goal-input"
            data-testid="ng-ai-input"
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={strings.aiGoalPlaceholder}
            className="ng-input w-full p-2.5 text-xs leading-relaxed resize-none"
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="ng-ai-generate-btn"
              disabled={isGenerating}
              onClick={() => void handleGenerate()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-60 transition-opacity"
              style={{
                background: 'linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%)',
              }}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {strings.aiGeneratingBtn}
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {strings.aiGenerateBtn}
                </>
              )}
            </button>

            {isGenerating && (
              <button
                type="button"
                onClick={handleCancel}
                className="px-3 py-2 rounded-lg text-xs font-medium border cursor-pointer"
                style={{ borderColor: 'var(--ng-border-strong)' }}
              >
                {strings.aiCancelBtn}
              </button>
            )}
          </div>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div
            data-testid="ng-ai-error"
            role="alert"
            className="flex items-start gap-2 p-3 rounded-lg border bg-rose-500/12 border-rose-500/40 text-rose-400 text-xs"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="leading-snug">{errorMessage}</div>
          </div>
        )}

        {/* Live Stream Preview */}
        {isGenerating && streamPreview && (
          <div
            className="rounded-lg border p-2.5 text-[11px] ng-mono max-h-36 overflow-y-auto ng-scrollbar text-[var(--ng-text-muted)]"
            style={{
              backgroundColor: 'var(--ng-surface-muted)',
              borderColor: 'var(--ng-border)',
            }}
          >
            {streamPreview.slice(-420)}
          </div>
        )}

        {/* Structured Karaoke Chart Preview */}
        {draft && (
          <div
            className="rounded-xl border p-3.5 space-y-3"
            style={{
              backgroundColor: 'var(--ng-surface-muted)',
              borderColor: 'var(--ng-border-strong)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-fuchsia-400">
                  {strings.aiPreviewHeading}
                </div>
                <h3 className="text-sm font-bold m-0 mt-0.5">{draft.title}</h3>
                <div className="text-xs text-[var(--ng-text-muted)]">{draft.artist}</div>
              </div>
              <Mic2 className="w-4 h-4 text-violet-400 shrink-0 mt-1" />
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-[11px] ng-mono">
              <div
                className="rounded-md px-2 py-1.5 border text-center"
                style={{
                  backgroundColor: 'var(--ng-surface)',
                  borderColor: 'var(--ng-border)',
                }}
              >
                <div className="font-bold text-fuchsia-400">{draft.bpm} BPM</div>
                <div className="text-[10px] text-[var(--ng-text-subtle)]">{draft.key}</div>
              </div>
              <div
                className="rounded-md px-2 py-1.5 border text-center"
                style={{
                  backgroundColor: 'var(--ng-surface)',
                  borderColor: 'var(--ng-border)',
                }}
              >
                <div className="font-bold text-violet-400">
                  {draft.lrcLines.length} {strings.linesUnit}
                </div>
                <div className="text-[10px] text-[var(--ng-text-subtle)]">
                  {draft.durationSec}s
                </div>
              </div>
              <div
                className="rounded-md px-2 py-1.5 border text-center"
                style={{
                  backgroundColor: 'var(--ng-surface)',
                  borderColor: 'var(--ng-border)',
                }}
              >
                <div className="font-bold text-sky-400">
                  {new Set(draft.lrcLines.map((l) => l.singer)).size > 1 ? 'Duet' : 'Solo'}
                </div>
                <div className="text-[10px] text-[var(--ng-text-subtle)]">A / B / All</div>
              </div>
            </div>

            {/* Miniature Pitch Contour Preview */}
            <div className="rounded-lg overflow-hidden border border-[#2f1f56] bg-[#0c071b] p-2">
              <svg viewBox="0 0 320 58" className="w-full h-14 block" aria-hidden="true">
                {draft.lrcLines.map((line, i) => {
                  const x = (line.timeSec / Math.max(1, draft.durationSec)) * 310 + 4;
                  const nextTime = draft.lrcLines[i + 1]?.timeSec ?? draft.durationSec;
                  const w = Math.max(8, ((nextTime - line.timeSec) / Math.max(1, draft.durationSec)) * 296);
                  const norm = Math.max(0, Math.min(1, (line.targetMidi - 52) / 28));
                  const y = 50 - norm * 42;
                  const color =
                    line.singer === 'B' ? '#38bdf8' : line.singer === 'All' ? '#c084fc' : '#f43f8e';
                  return <rect key={line.id} x={x} y={y} width={w} height={5} rx={2.5} fill={color} />;
                })}
              </svg>
            </div>

            {/* Sample LRC lines */}
            <div
              className="rounded-lg border p-2 max-h-28 overflow-y-auto ng-scrollbar space-y-1 text-[11px]"
              style={{
                backgroundColor: 'var(--ng-surface)',
                borderColor: 'var(--ng-border)',
              }}
            >
              {draft.lrcLines.slice(0, 5).map((line) => (
                <div key={line.id} className="flex items-baseline gap-1.5">
                  <span className="ng-mono text-[10px] text-[var(--ng-text-subtle)] shrink-0">
                    {formatLrcTimestamp(line.timeSec)}
                  </span>
                  <span
                    className={`text-[9px] font-bold px-1 rounded shrink-0 ${
                      line.singer === 'B'
                        ? 'bg-sky-500/20 text-sky-400'
                        : line.singer === 'All'
                          ? 'bg-violet-500/20 text-violet-300'
                          : 'bg-pink-500/20 text-pink-400'
                    }`}
                  >
                    {line.singer}
                  </span>
                  <span className="truncate">{line.text}</span>
                  <span className="ng-mono text-[9px] text-[var(--ng-text-subtle)] ml-auto shrink-0">
                    {midiToNoteName(line.targetMidi)}
                  </span>
                </div>
              ))}
            </div>

            {/* Vocal Tips */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-400">
                <Lightbulb className="w-3.5 h-3.5" />
                <span>{strings.aiVocalTipsHeading}</span>
              </div>
              <ul className="space-y-1 text-xs text-[var(--ng-text-muted)] list-disc pl-4 m-0">
                {draft.vocalTips.map((tip, idx) => (
                  <li key={idx} className="leading-snug">
                    {tip}
                  </li>
                ))}
              </ul>
            </div>

            {/* 1-Click Add Song to Stage & Queue */}
            <button
              type="button"
              data-testid="ng-ai-apply-btn"
              onClick={handleApply}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold text-white cursor-pointer transition-opacity hover:opacity-95"
              style={{
                background: 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)',
              }}
            >
              {applied ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  {strings.aiAppliedBadge}
                </>
              ) : (
                <>
                  <PlayCircle className="w-4 h-4" />
                  {strings.aiApplyBtn}
                </>
              )}
            </button>
          </div>
        )}

        <p className="text-[11px] text-[var(--ng-text-subtle)] leading-snug m-0">
          {strings.aiNotice}
        </p>
      </div>
    </div>
  );
}
