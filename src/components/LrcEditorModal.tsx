import { useEffect, useState } from 'react';
import { Clock, Download, Plus, Save, Trash2, X } from 'lucide-react';
import type { NightingaleStrings } from '@/core/i18n';
import {
  clampVocalMidi,
  formatLrcTimestamp,
  midiToNoteName,
  parseLrc,
  serializeLrc,
} from '@/core/karaoke';
import type { KaraokeSong, LrcLine, SingerRole } from '@/core/types';

export interface LrcEditorModalProps {
  readonly open: boolean;
  readonly song: KaraokeSong;
  readonly currentTimeSec: number;
  readonly strings: NightingaleStrings;
  readonly onClose: () => void;
  readonly onSaveSong: (updated: KaraokeSong) => void;
  readonly onExportLrc: (song: KaraokeSong) => void;
}

export function LrcEditorModal({
  open,
  song,
  currentTimeSec,
  strings,
  onClose,
  onSaveSong,
  onExportLrc,
}: LrcEditorModalProps) {
  const [mode, setMode] = useState<'table' | 'raw'>('table');
  const [lines, setLines] = useState<LrcLine[]>(() => [...song.lrcLines]);
  const [rawLrc, setRawLrc] = useState<string>(() => serializeLrc(song, { includePitchTags: true }));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setLines([...song.lrcLines]);
      setRawLrc(serializeLrc(song, { includePitchTags: true }));
      setError(null);
    }
  }, [open, song]);

  if (!open) return null;

  const updateLine = (idx: number, patch: Partial<LrcLine>) => {
    setLines((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const addLine = () => {
    const lastSec = lines.length > 0 ? lines[lines.length - 1]!.timeSec : 0;
    setLines((prev) => [
      ...prev,
      {
        id: `edit-${Date.now()}-${prev.length}`,
        timeSec: Math.round((lastSec + 3.2) * 100) / 100,
        text: 'New karaoke lyric line',
        targetMidi: 67,
        singer: 'A',
      },
    ]);
  };

  const removeLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = () => {
    if (mode === 'raw') {
      const parsed = parseLrc(rawLrc, {
        fallbackTitle: song.title,
        fallbackArtist: song.artist,
        fallbackBpm: song.bpm,
        fallbackKey: song.key,
        idPrefix: `edit-${song.id}`,
      });
      if (parsed.lines.length === 0) {
        setError('Add at least one timestamped [mm:ss.xx] lyric line before saving.');
        return;
      }
      onSaveSong({
        ...song,
        title: parsed.title,
        artist: parsed.artist,
        bpm: parsed.bpm,
        key: parsed.key,
        lrcLines: parsed.lines,
        durationSec: Math.max(song.durationSec, parsed.durationSec),
      });
      onClose();
      return;
    }

    const cleaned = lines
      .filter((l) => l.text.trim().length > 0)
      .map((l) => ({
        ...l,
        timeSec: Math.max(0, Math.round(l.timeSec * 100) / 100),
        targetMidi: clampVocalMidi(l.targetMidi),
        text: l.text.trim(),
      }))
      .sort((a, b) => a.timeSec - b.timeSec);

    if (cleaned.length === 0) {
      setError('Keep at least one lyric line before saving.');
      return;
    }
    const lastStart = cleaned[cleaned.length - 1]!.timeSec;
    onSaveSong({
      ...song,
      lrcLines: cleaned,
      durationSec: Math.max(song.durationSec, Math.ceil(lastStart + 4.5)),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        className="w-full max-w-3xl max-h-[84vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden"
        style={{
          backgroundColor: 'var(--ng-surface)',
          borderColor: 'var(--ng-border-strong)',
        }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2"
          style={{ borderColor: 'var(--ng-border)' }}
        >
          <div>
            <h2 className="text-sm font-bold m-0">{strings.lrcEditorTitle}</h2>
            <p className="text-xs text-[var(--ng-text-muted)] m-0 mt-0.5">
              {song.title} · {song.artist} ({song.key}, {song.bpm} BPM)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border p-0.5" style={{ borderColor: 'var(--ng-border-strong)' }}>
              <button
                type="button"
                onClick={() => setMode('table')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  mode === 'table' ? 'bg-violet-600 text-white' : 'text-[var(--ng-text-muted)]'
                }`}
              >
                Visual Timing
              </button>
              <button
                type="button"
                onClick={() => {
                  setRawLrc(serializeLrc({ ...song, lrcLines: lines }, { includePitchTags: true }));
                  setMode('raw');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  mode === 'raw' ? 'bg-violet-600 text-white' : 'text-[var(--ng-text-muted)]'
                }`}
              >
                Raw .lrc
              </button>
            </div>
            <button
              type="button"
              aria-label="Close LRC Editor"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[var(--ng-surface-hover)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto ng-scrollbar p-4 space-y-2">
          {error && (
            <div className="text-xs p-2.5 rounded-lg border bg-rose-500/15 border-rose-500/40 text-rose-300">
              {error}
            </div>
          )}

          {mode === 'raw' ? (
            <textarea
              rows={15}
              value={rawLrc}
              onChange={(e) => setRawLrc(e.target.value)}
              className="ng-input w-full p-3 text-xs ng-mono leading-relaxed"
            />
          ) : (
            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div
                  key={line.id}
                  className="grid grid-cols-[118px_68px_72px_1fr_auto] items-center gap-2 p-2 rounded-lg border"
                  style={{
                    backgroundColor: 'var(--ng-surface-muted)',
                    borderColor: 'var(--ng-border)',
                  }}
                >
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      value={line.timeSec}
                      onChange={(e) => updateLine(idx, { timeSec: Number(e.target.value) || 0 })}
                      className="ng-input w-16 px-1.5 py-1 text-xs ng-mono"
                    />
                    <button
                      type="button"
                      title={`${strings.stampTimeBtn} (${formatLrcTimestamp(currentTimeSec)})`}
                      onClick={() =>
                        updateLine(idx, { timeSec: Math.round(currentTimeSec * 100) / 100 })
                      }
                      className="p-1 rounded border cursor-pointer hover:border-fuchsia-400"
                      style={{ borderColor: 'var(--ng-border-strong)' }}
                    >
                      <Clock className="w-3 h-3 text-fuchsia-400" />
                    </button>
                  </div>

                  <select
                    value={line.singer}
                    onChange={(e) => updateLine(idx, { singer: e.target.value as SingerRole })}
                    className="ng-input px-1.5 py-1 text-xs"
                  >
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="All">All</option>
                  </select>

                  <input
                    type="number"
                    min={45}
                    max={88}
                    title={`Target pitch ${midiToNoteName(line.targetMidi)}`}
                    value={line.targetMidi}
                    onChange={(e) =>
                      updateLine(idx, { targetMidi: clampVocalMidi(Number(e.target.value) || 64) })
                    }
                    className="ng-input px-1.5 py-1 text-xs ng-mono"
                  />

                  <input
                    type="text"
                    value={line.text}
                    onChange={(e) => updateLine(idx, { text: e.target.value })}
                    className="ng-input px-2 py-1 text-xs"
                  />

                  <button
                    type="button"
                    aria-label="Delete lyric line"
                    onClick={() => removeLine(idx)}
                    className="p-1.5 rounded text-[var(--ng-text-subtle)] hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer hover:border-violet-400"
                style={{ borderColor: 'var(--ng-border-strong)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                Add Lyric Line
              </button>
            </div>
          )}
        </div>

        <div
          className="px-4 py-3 border-t flex items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--ng-surface-muted)',
            borderColor: 'var(--ng-border)',
          }}
        >
          <button
            type="button"
            onClick={() => onExportLrc({ ...song, lrcLines: lines })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer hover:border-fuchsia-400"
            style={{
              backgroundColor: 'var(--ng-surface)',
              borderColor: 'var(--ng-border-strong)',
            }}
          >
            <Download className="w-3.5 h-3.5 text-fuchsia-400" />
            {strings.exportLrcBtn}
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer"
            style={{
              background: 'linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%)',
            }}
          >
            <Save className="w-3.5 h-3.5" />
            {strings.saveLrcBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
