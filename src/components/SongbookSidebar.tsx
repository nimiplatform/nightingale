import { useRef, useState, type DragEvent } from 'react';
import {
  ArrowUp,
  Download,
  ListMusic,
  Music2,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
import type { NightingaleStrings } from '@/core/i18n';
import { formatTimeClock, transposeKeyName } from '@/core/karaoke';
import type { KaraokeSong, LeaderboardEntry, QueueItem } from '@/core/types';

export type SidebarTab = 'songbook' | 'queue' | 'leaderboard';

export interface SongbookSidebarProps {
  readonly open: boolean;
  readonly activeTab: SidebarTab;
  readonly onTabChange: (tab: SidebarTab) => void;
  readonly songs: readonly KaraokeSong[];
  readonly activeSongId: string;
  readonly queue: readonly QueueItem[];
  readonly leaderboard: readonly LeaderboardEntry[];
  readonly singerName: string;
  readonly onSingerNameChange: (name: string) => void;
  readonly strings: NightingaleStrings;
  readonly importFeedback: string | null;
  readonly onSelectSong: (songId: string) => void;
  readonly onEnqueueSong: (songId: string) => void;
  readonly onDeleteSong: (songId: string) => void;
  readonly onPlayQueueItem: (queueItemId: string) => void;
  readonly onMoveQueueItemUp: (queueItemId: string) => void;
  readonly onRemoveQueueItem: (queueItemId: string) => void;
  readonly onImportMediaFiles: (files: FileList | readonly File[]) => void;
  readonly onExportSongbookJson: () => void;
  readonly onImportSongbookJson: (file: File) => void;
  readonly onClearLeaderboard: () => void;
}

function gradeBadgeClass(grade: LeaderboardEntry['grade']): string {
  if (grade === 'S') return 'bg-amber-400/20 text-amber-300 border-amber-400/50';
  if (grade === 'A') return 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-400/50';
  if (grade === 'B') return 'bg-sky-500/20 text-sky-300 border-sky-400/50';
  return 'bg-slate-500/20 text-slate-300 border-slate-400/40';
}

export function SongbookSidebar({
  open,
  activeTab,
  onTabChange,
  songs,
  activeSongId,
  queue,
  leaderboard,
  singerName,
  onSingerNameChange,
  strings,
  importFeedback,
  onSelectSong,
  onEnqueueSong,
  onDeleteSong,
  onPlayQueueItem,
  onMoveQueueItemUp,
  onRemoveQueueItem,
  onImportMediaFiles,
  onExportSongbookJson,
  onImportSongbookJson,
  onClearLeaderboard,
}: SongbookSidebarProps) {
  const [search, setSearch] = useState('');
  const [dragging, setDragging] = useState(false);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const query = search.trim().toLowerCase();
  const filteredSongs = songs.filter((song) => {
    if (!query) return true;
    return `${song.title} ${song.artist} ${song.key} ${song.genre ?? ''}`
      .toLowerCase()
      .includes(query);
  });

  const songById = new Map(songs.map((s) => [s.id, s]));

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = () => {
    setDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onImportMediaFiles(e.dataTransfer.files);
    }
  };

  return (
    <aside
      className="w-[310px] shrink-0 h-full flex flex-col border-r"
      style={{
        backgroundColor: 'var(--ng-surface)',
        borderColor: 'var(--ng-border)',
      }}
    >
      {/* Tabs */}
      <div
        className="grid grid-cols-3 p-1.5 gap-1 border-b"
        style={{
          backgroundColor: 'var(--ng-surface-muted)',
          borderColor: 'var(--ng-border)',
        }}
      >
        <button
          type="button"
          onClick={() => onTabChange('songbook')}
          className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'songbook'
              ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-sm'
              : 'text-[var(--ng-text-muted)] hover:bg-[var(--ng-surface-hover)]'
          }`}
        >
          <Music2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{strings.songbookTab}</span>
          <span
            data-testid="ng-song-count"
            className={`px-1.5 py-0.2 rounded-full text-[10px] ng-mono ${
              activeTab === 'songbook'
                ? 'bg-white/20 text-white'
                : 'bg-purple-500/15 text-purple-400'
            }`}
          >
            {songs.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('queue')}
          className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'queue'
              ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-sm'
              : 'text-[var(--ng-text-muted)] hover:bg-[var(--ng-surface-hover)]'
          }`}
        >
          <ListMusic className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{strings.queueTab}</span>
          {queue.length > 0 && (
            <span className="px-1.5 rounded-full text-[10px] ng-mono bg-fuchsia-500/20 text-fuchsia-300">
              {queue.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onTabChange('leaderboard')}
          className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'leaderboard'
              ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-sm'
              : 'text-[var(--ng-text-muted)] hover:bg-[var(--ng-surface-hover)]'
          }`}
        >
          <Trophy className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{strings.leaderboardTab}</span>
        </button>
      </div>

      {/* Songbook Panel */}
      {activeTab === 'songbook' && (
        <div
          className="flex-1 flex flex-col min-h-0"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {/* Search + Drop Zone */}
          <div className="p-3 space-y-2 border-b" style={{ borderColor: 'var(--ng-border)' }}>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ng-text-subtle)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={strings.searchPlaceholder}
                className="ng-input w-full pl-8 pr-2.5 py-1.5 text-xs"
              />
            </div>

            <div
              className={`rounded-lg border border-dashed px-2.5 py-2 text-center transition-colors ${
                dragging
                  ? 'border-fuchsia-400 bg-fuchsia-500/15'
                  : 'border-[var(--ng-border-strong)] bg-[var(--ng-surface-muted)]'
              }`}
            >
              <p className="text-[11px] text-[var(--ng-text-muted)] m-0 mb-1.5">
                {strings.dropHint}
              </p>
              <div className="flex items-center justify-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => mediaInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer hover:border-fuchsia-400 transition-colors"
                  style={{
                    backgroundColor: 'var(--ng-surface)',
                    borderColor: 'var(--ng-border-strong)',
                  }}
                >
                  <Upload className="w-3 h-3 text-fuchsia-400" />
                  {strings.importFilesBtn}
                </button>
                <button
                  type="button"
                  onClick={onExportSongbookJson}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer hover:border-violet-400 transition-colors"
                  style={{
                    backgroundColor: 'var(--ng-surface)',
                    borderColor: 'var(--ng-border-strong)',
                  }}
                >
                  <Download className="w-3 h-3 text-violet-400" />
                  {strings.exportSongbookBtn}
                </button>
                <button
                  type="button"
                  onClick={() => jsonInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer hover:border-sky-400 transition-colors"
                  style={{
                    backgroundColor: 'var(--ng-surface)',
                    borderColor: 'var(--ng-border-strong)',
                  }}
                >
                  <Upload className="w-3 h-3 text-sky-400" />
                  {strings.importSongbookBtn}
                </button>
              </div>
              <input
                ref={mediaInputRef}
                type="file"
                multiple
                accept=".lrc,.mp3,.wav,.ogg,audio/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onImportMediaFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onImportSongbookJson(f);
                    e.target.value = '';
                  }
                }}
              />
            </div>

            {importFeedback && (
              <div className="text-[11px] px-2.5 py-1.5 rounded-md bg-violet-500/15 border border-violet-500/35 text-violet-300">
                {importFeedback}
              </div>
            )}
          </div>

          {/* Song List */}
          <div className="flex-1 overflow-y-auto ng-scrollbar p-2 space-y-1.5">
            {filteredSongs.map((song) => {
              const isActive = song.id === activeSongId;
              return (
                <div
                  key={song.id}
                  className={`rounded-xl border p-2.5 transition-all ${
                    isActive
                      ? 'border-fuchsia-500/70 bg-gradient-to-br from-violet-600/18 to-fuchsia-600/12 shadow-sm'
                      : 'border-[var(--ng-border)] hover:bg-[var(--ng-surface-hover)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectSong(song.id)}
                      className="text-left min-w-0 flex-1 cursor-pointer bg-transparent border-0 p-0 text-inherit"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold truncate">{song.title}</span>
                        {song.source === 'ai' && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-semibold bg-fuchsia-500/20 text-fuchsia-300 shrink-0">
                            <Sparkles className="w-2.5 h-2.5" />
                            AI
                          </span>
                        )}
                        {song.source === 'local' && (
                          <span className="px-1.5 py-0.2 rounded-full text-[9px] font-semibold bg-sky-500/20 text-sky-300 shrink-0">
                            LRC
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--ng-text-muted)] truncate mt-0.5">
                        {song.artist}
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[10px] ng-mono text-[var(--ng-text-subtle)]">
                        <span>{song.key}</span>
                        <span>·</span>
                        <span>{song.bpm} BPM</span>
                        <span>·</span>
                        <span>{formatTimeClock(song.durationSec)}</span>
                      </div>
                    </button>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEnqueueSong(song.id)}
                        className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer hover:border-fuchsia-400 text-fuchsia-400"
                        style={{
                          backgroundColor: 'var(--ng-surface-muted)',
                          borderColor: 'var(--ng-border-strong)',
                        }}
                      >
                        <Plus className="w-3 h-3" />
                        Queue
                      </button>
                      {song.source !== 'builtin' && (
                        <button
                          type="button"
                          aria-label={`Remove ${song.title}`}
                          onClick={() => onDeleteSong(song.id)}
                          className="p-1 rounded text-[var(--ng-text-subtle)] hover:text-rose-400 cursor-pointer bg-transparent border-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Party Queue Panel */}
      {activeTab === 'queue' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-3 border-b space-y-1.5" style={{ borderColor: 'var(--ng-border)' }}>
            <label htmlFor="ng-singer-name" className="text-[11px] font-semibold text-[var(--ng-text-muted)]">
              Next Singer Name
            </label>
            <input
              id="ng-singer-name"
              type="text"
              value={singerName}
              onChange={(e) => onSingerNameChange(e.target.value)}
              placeholder="Guest Star"
              className="ng-input w-full px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="flex-1 overflow-y-auto ng-scrollbar p-2.5 space-y-2">
            {queue.length === 0 ? (
              <p className="text-xs text-[var(--ng-text-muted)] text-center py-8 px-3 m-0">
                {strings.queueEmpty}
              </p>
            ) : (
              queue.map((item, idx) => {
                const song = songById.get(item.songId);
                if (!song) return null;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border p-2.5 flex items-center justify-between gap-2"
                    style={{
                      backgroundColor: 'var(--ng-surface-muted)',
                      borderColor: 'var(--ng-border)',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] ng-mono text-fuchsia-400 font-semibold">
                        #{idx + 1} · {item.requestedBy}
                      </div>
                      <div className="text-xs font-bold truncate">{song.title}</div>
                      <div className="text-[10px] text-[var(--ng-text-subtle)] ng-mono">
                        {transposeKeyName(song.key, item.keyShift)} · {song.bpm} BPM
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="Sing now"
                        onClick={() => onPlayQueueItem(item.id)}
                        className="p-1.5 rounded-lg bg-fuchsia-600 text-white hover:bg-fuchsia-500 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                      </button>
                      {idx > 0 && (
                        <button
                          type="button"
                          title="Move up"
                          onClick={() => onMoveQueueItemUp(item.id)}
                          className="p-1.5 rounded-lg border cursor-pointer hover:bg-[var(--ng-surface-hover)]"
                          style={{ borderColor: 'var(--ng-border-strong)' }}
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Remove from queue"
                        onClick={() => onRemoveQueueItem(item.id)}
                        className="p-1.5 rounded-lg border cursor-pointer hover:text-rose-400"
                        style={{ borderColor: 'var(--ng-border-strong)' }}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Local Leaderboard Panel */}
      {activeTab === 'leaderboard' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto ng-scrollbar p-2.5 space-y-2">
            {leaderboard.length === 0 ? (
              <p className="text-xs text-[var(--ng-text-muted)] text-center py-8 px-3 m-0">
                {strings.leaderboardEmpty}
              </p>
            ) : (
              leaderboard.map((entry, idx) => (
                <div
                  key={entry.id}
                  className="rounded-xl border p-2.5 flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--ng-surface-muted)',
                    borderColor: 'var(--ng-border)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] ng-mono text-[var(--ng-text-subtle)]">
                        #{idx + 1}
                      </span>
                      <span className="text-xs font-bold truncate">{entry.singerName}</span>
                    </div>
                    <div className="text-[11px] text-[var(--ng-text-muted)] truncate">
                      {entry.songTitle}
                    </div>
                    <div className="text-[10px] ng-mono text-[var(--ng-text-subtle)] mt-0.5">
                      {entry.score.toLocaleString()} pts · {entry.accuracyPct}% · {entry.maxCombo}x
                    </div>
                  </div>
                  <span
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center text-sm font-black ng-mono shrink-0 ${gradeBadgeClass(entry.grade)}`}
                  >
                    {entry.grade}
                  </span>
                </div>
              ))
            )}
          </div>
          {leaderboard.length > 0 && (
            <div className="p-2.5 border-t" style={{ borderColor: 'var(--ng-border)' }}>
              <button
                type="button"
                onClick={onClearLeaderboard}
                className="w-full py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer hover:text-rose-400"
                style={{ borderColor: 'var(--ng-border-strong)' }}
              >
                Clear Local Leaderboard
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
