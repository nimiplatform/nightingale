import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileEdit,
  Flame,
  Gauge,
  Languages,
  Mic,
  MicOff,
  Moon,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AiVocalCoachDrawer } from '@/components/AiVocalCoachDrawer';
import { LrcEditorModal } from '@/components/LrcEditorModal';
import { PitchRibbonCanvas } from '@/components/PitchRibbonCanvas';
import { SongbookSidebar, type SidebarTab } from '@/components/SongbookSidebar';
import { KaraokeAudioEngine } from '@/core/audioEngine';
import { getStrings } from '@/core/i18n';
import {
  applyPitchSampleToScore,
  clampKeyShift,
  clampTempoPercent,
  computeComboMultiplier,
  computeVocalGrade,
  createEmptyScoreState,
  evaluatePitchSample,
  finalizeVocalScore,
  formatTimeClock,
  getActiveLyricState,
  getTargetMidiAtTime,
  MAX_KEY_SHIFT,
  MAX_TEMPO_PCT,
  MIN_KEY_SHIFT,
  MIN_TEMPO_PCT,
  parseLrc,
  serializeLrc,
  simulatePracticeVocalMidi,
  transposeKeyName,
} from '@/core/karaoke';
import {
  exportSongbookJson,
  importSongbookJson,
  loadPersistedState,
  savePersistedState,
} from '@/core/storage';
import type {
  AppPersistedState,
  FinalVocalScore,
  KaraokeSong,
  LeaderboardEntry,
  PitchTracePoint,
  SingerRole,
  ThemePreference,
  VocalScoreState,
} from '@/core/types';
import {
  attachPassiveNimiLifecycle,
  type NimiShellElement,
  type RequireRuntimeFn,
} from '@/nimi/runtime';
import { attachNightingaleSongbookProvider } from '@/nimi/songbook-provider';

export interface AppProps {
  readonly initialState?: AppPersistedState;
  readonly requireRuntimeFn?: RequireRuntimeFn;
  readonly shell?: NimiShellElement | null;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function singerChipStyle(singer: SingerRole): { label: string; className: string; sweepFrom: string; sweepTo: string } {
  if (singer === 'B') {
    return {
      label: 'Singer B',
      className: 'bg-sky-500/20 border-sky-400/50 text-sky-200',
      sweepFrom: '#38bdf8',
      sweepTo: '#c084fc',
    };
  }
  if (singer === 'All') {
    return {
      label: 'All Together',
      className: 'bg-violet-500/25 border-violet-400/55 text-violet-100',
      sweepFrom: '#e879f9',
      sweepTo: '#a855f7',
    };
  }
  return {
    label: 'Singer A',
    className: 'bg-pink-500/22 border-pink-400/55 text-pink-100',
    sweepFrom: '#f43f8e',
    sweepTo: '#f472b6',
  };
}

export function App({ initialState, requireRuntimeFn, shell }: AppProps = {}) {
  const [persisted, setPersisted] = useState<AppPersistedState>(
    () => initialState ?? loadPersistedState(),
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('songbook');
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [lrcEditorOpen, setLrcEditorOpen] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [muted, setMuted] = useState(false);
  const [practiceOffset, setPracticeOffset] = useState(0);
  const [micActive, setMicActive] = useState(false);
  const [micStatusMessage, setMicStatusMessage] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const [detectedMidi, setDetectedMidi] = useState<number | null>(null);
  const [pitchTrace, setPitchTrace] = useState<PitchTracePoint[]>([]);
  const [scoreState, setScoreState] = useState<VocalScoreState>(() => createEmptyScoreState());
  const [finalScore, setFinalScore] = useState<FinalVocalScore | null>(null);
  const [scoreSaved, setScoreSaved] = useState(false);

  const audioEngineRef = useRef<KaraokeAudioEngine | null>(null);
  if (!audioEngineRef.current) {
    audioEngineRef.current = new KaraokeAudioEngine();
  }
  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);

  const persistedRef = useRef(persisted);
  persistedRef.current = persisted;

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const currentTimeRef = useRef(currentTimeSec);
  currentTimeRef.current = currentTimeSec;

  const practiceOffsetRef = useRef(practiceOffset);
  practiceOffsetRef.current = practiceOffset;

  const micActiveRef = useRef(micActive);
  micActiveRef.current = micActive;

  const scoreStateRef = useRef(scoreState);
  scoreStateRef.current = scoreState;

  const strings = getStrings(persisted.locale);

  const activeSong = useMemo<KaraokeSong>(
    () => persisted.songs.find((s) => s.id === persisted.activeSongId) ?? persisted.songs[0]!,
    [persisted.songs, persisted.activeSongId],
  );
  const activeSongRef = useRef(activeSong);
  activeSongRef.current = activeSong;

  const { settings } = persisted;
  const transposedKey = useMemo(
    () => transposeKeyName(activeSong.key, settings.keyShift),
    [activeSong.key, settings.keyShift],
  );

  const lyricState = useMemo(
    () => getActiveLyricState(activeSong.lrcLines, currentTimeSec, activeSong.durationSec),
    [activeSong.lrcLines, currentTimeSec, activeSong.durationSec],
  );

  const targetMidi = useMemo(
    () =>
      getTargetMidiAtTime(
        activeSong.lrcLines,
        currentTimeSec,
        activeSong.durationSec,
        settings.keyShift,
      ),
    [activeSong.lrcLines, currentTimeSec, activeSong.durationSec, settings.keyShift],
  );

  const liveAccuracyPct = useMemo(
    () =>
      scoreState.totalSamples > 0
        ? Math.round((scoreState.weightedHits / scoreState.totalSamples) * 100)
        : 100,
    [scoreState.totalSamples, scoreState.weightedHits],
  );

  const liveGrade = useMemo(() => computeVocalGrade(liveAccuracyPct), [liveAccuracyPct]);
  const liveMultiplier = useMemo(() => computeComboMultiplier(scoreState.combo), [scoreState.combo]);

  // Apply theme preference to root for `surface_tone: auto` + manual toggle
  useEffect(() => {
    const root = document.documentElement;
    if (persisted.theme === 'dark') {
      root.setAttribute('data-theme', 'dark');
    } else if (persisted.theme === 'light') {
      root.setAttribute('data-theme', 'light');
    } else {
      root.removeAttribute('data-theme');
    }
  }, [persisted.theme]);

  // Persist local songbook, party queue, leaderboard, and settings
  useEffect(() => {
    savePersistedState(persisted);
  }, [persisted]);

  // Sync audio volume & playbackRate
  useEffect(() => {
    const vol = muted ? 0 : settings.volume;
    audioEngineRef.current?.setVolume(vol);
    if (htmlAudioRef.current) {
      htmlAudioRef.current.volume = vol;
      htmlAudioRef.current.playbackRate = settings.tempoPct / 100;
    }
  }, [muted, settings.volume, settings.tempoPct]);

  // Dispose Web Audio engine on unmount
  useEffect(() => {
    return () => {
      audioEngineRef.current?.dispose();
    };
  }, []);

  // Passive Nimi lifecycle: NEVER prompts on startup; retains all local songs, queue, scores on disconnect
  useEffect(() => {
    return attachPassiveNimiLifecycle({
      shell: shell ?? null,
    });
  }, [shell]);

  // Passive Songbook integration provider: `io.github.nimiplatform.nightingale.songbook.v1`
  useEffect(() => {
    return attachNightingaleSongbookProvider({
      shell: shell ?? null,
      store: {
        readSongbook: () => ({
          songs: persistedRef.current.songs,
          activeSongId: persistedRef.current.activeSongId,
          queueLength: persistedRef.current.queue.length,
        }),
        addSong: (song, { loadImmediately, enqueue }) => {
          let total = persistedRef.current.songs.length + 1;
          setPersisted((prev) => {
            const nextSongs = [...prev.songs, song];
            total = nextSongs.length;
            const nextQueue = enqueue
              ? [
                  ...prev.queue,
                  {
                    id: `queue-int-${Date.now()}`,
                    songId: song.id,
                    requestedBy: 'Nimi Integration',
                    keyShift: 0,
                  },
                ]
              : prev.queue;
            return {
              ...prev,
              songs: nextSongs,
              queue: nextQueue,
              activeSongId: loadImmediately ? song.id : prev.activeSongId,
            };
          });
          if (loadImmediately) {
            setIsPlaying(false);
            setCurrentTimeSec(0);
            setPitchTrace([]);
            setScoreState(createEmptyScoreState());
            setFinalScore(null);
            setScoreSaved(false);
          }
          return total;
        },
      },
    });
  }, [shell]);

  const resetStageTransport = useCallback(() => {
    setIsPlaying(false);
    setCurrentTimeSec(0);
    setDetectedMidi(null);
    setPitchTrace([]);
    setScoreState(createEmptyScoreState());
    setFinalScore(null);
    setScoreSaved(false);
    audioEngineRef.current?.resetBeatClock();
    if (htmlAudioRef.current) {
      htmlAudioRef.current.pause();
      htmlAudioRef.current.currentTime = 0;
    }
  }, []);

  const handleSelectSong = useCallback(
    (songId: string, overrideKeyShift?: number) => {
      resetStageTransport();
      setPersisted((prev) => ({
        ...prev,
        activeSongId: songId,
        settings:
          overrideKeyShift !== undefined
            ? { ...prev.settings, keyShift: clampKeyShift(overrideKeyShift) }
            : prev.settings,
      }));
    },
    [resetStageTransport],
  );

  // Playback loop (60fps animation frame for teleprompter, Web Audio backing synth, and pitch scoring)
  useEffect(() => {
    if (!isPlaying) {
      audioEngineRef.current?.silenceVocalGuide();
      htmlAudioRef.current?.pause();
      return;
    }

    const song = activeSongRef.current;
    if (song.audioUrl && htmlAudioRef.current) {
      htmlAudioRef.current.playbackRate = persistedRef.current.settings.tempoPct / 100;
      void htmlAudioRef.current.play().catch(() => undefined);
    }

    let rafId = 0;
    let lastTs = performance.now();
    let lastSampleAcc = 0;

    const step = (now: number) => {
      if (!isPlayingRef.current) return;
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const curSong = activeSongRef.current;
      const curSettings = persistedRef.current.settings;
      let nextTime = currentTimeRef.current;

      if (curSong.audioUrl && htmlAudioRef.current && Number.isFinite(htmlAudioRef.current.currentTime)) {
        nextTime = htmlAudioRef.current.currentTime;
      } else {
        nextTime = currentTimeRef.current + dt * (curSettings.tempoPct / 100);
      }

      if (nextTime >= curSong.durationSec) {
        setCurrentTimeSec(curSong.durationSec);
        setIsPlaying(false);
        audioEngineRef.current?.silenceVocalGuide();
        setFinalScore(finalizeVocalScore(scoreStateRef.current));
        return;
      }

      currentTimeRef.current = nextTime;
      setCurrentTimeSec(nextTime);

      const curTarget = getTargetMidiAtTime(
        curSong.lrcLines,
        nextTime,
        curSong.durationSec,
        curSettings.keyShift,
      );

      // Drive Web Audio synthesized backing track when no external local audio file is attached
      if (!curSong.audioUrl) {
        audioEngineRef.current?.tickBackingTrack({
          currentTimeSec: nextTime,
          bpm: curSong.bpm,
          keyName: curSong.key,
          keyShift: curSettings.keyShift,
          tempoPct: curSettings.tempoPct,
          vocalGuide: curSettings.vocalGuide,
          targetMidi: curTarget,
        });
      }

      // Sample pitch every ~120ms for smooth contour trace and accurate scoring
      lastSampleAcc += dt;
      if (lastSampleAcc >= 0.12) {
        lastSampleAcc = 0;
        let sampledMidi: number | null = null;
        if (micActiveRef.current) {
          const detected = audioEngineRef.current?.sampleMicrophonePitch();
          sampledMidi = detected ? detected.midi : null;
        } else if (curTarget !== null) {
          sampledMidi = simulatePracticeVocalMidi(curTarget, nextTime, practiceOffsetRef.current);
        }

        setDetectedMidi(sampledMidi);

        if (curTarget !== null) {
          const sample = evaluatePitchSample(sampledMidi, curTarget);
          setScoreState((prev) => applyPitchSampleToScore(prev, sample));
          setPitchTrace((prev) => {
            const next: PitchTracePoint = {
              timeSec: nextTime,
              midi: sampledMidi,
              targetMidi: curTarget,
              judgement: sample.judgement,
            };
            const cutoff = nextTime - 4.5;
            const trimmed = prev.filter((p) => p.timeSec >= cutoff);
            return [...trimmed, next];
          });
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isPlaying]);

  // Spacebar toggles Play/Pause when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      if (finalScore) {
        resetStageTransport();
        setIsPlaying(true);
      } else {
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finalScore, resetStageTransport]);

  const handleTogglePlay = () => {
    if (finalScore) {
      resetStageTransport();
      setIsPlaying(true);
      return;
    }
    if (currentTimeSec >= activeSong.durationSec - 0.1) {
      resetStageTransport();
      setIsPlaying(true);
      return;
    }
    setIsPlaying((p) => !p);
  };

  const handleSeek = (nextSec: number) => {
    const clamped = Math.max(0, Math.min(activeSong.durationSec, nextSec));
    currentTimeRef.current = clamped;
    setCurrentTimeSec(clamped);
    setFinalScore(null);
    audioEngineRef.current?.resetBeatClock();
    if (htmlAudioRef.current) {
      htmlAudioRef.current.currentTime = clamped;
    }
  };

  const handleToggleMic = async () => {
    if (micActive) {
      audioEngineRef.current?.disableMicrophone();
      setMicActive(false);
      setMicStatusMessage(null);
      setPersisted((prev) => ({
        ...prev,
        settings: { ...prev.settings, micMode: 'practice' },
      }));
      return;
    }
    const res = await audioEngineRef.current?.enableMicrophone();
    if (res && res.ok) {
      setMicActive(true);
      setMicStatusMessage(null);
      setPersisted((prev) => ({
        ...prev,
        settings: { ...prev.settings, micMode: 'mic' },
      }));
    } else {
      setMicActive(false);
      setMicStatusMessage(res?.message ?? 'Microphone unavailable. Using Practice Mode.');
    }
  };

  const handleEnqueueSong = (songId: string) => {
    setPersisted((prev) => ({
      ...prev,
      queue: [
        ...prev.queue,
        {
          id: `queue-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          songId,
          requestedBy: prev.singerName.trim() || 'Guest Star',
          keyShift: prev.settings.keyShift,
        },
      ],
    }));
  };

  const handlePlayQueueItem = (queueItemId: string) => {
    const item = persisted.queue.find((q) => q.id === queueItemId);
    if (!item) return;
    setPersisted((prev) => ({
      ...prev,
      queue: prev.queue.filter((q) => q.id !== queueItemId),
      activeSongId: item.songId,
      settings: { ...prev.settings, keyShift: item.keyShift },
    }));
    resetStageTransport();
    setIsPlaying(true);
  };

  const handlePlayNextInQueue = () => {
    const next = persisted.queue[0];
    if (next) {
      handlePlayQueueItem(next.id);
    }
  };

  const handleMoveQueueItemUp = (queueItemId: string) => {
    setPersisted((prev) => {
      const idx = prev.queue.findIndex((q) => q.id === queueItemId);
      if (idx <= 0) return prev;
      const nextQueue = [...prev.queue];
      const [moved] = nextQueue.splice(idx, 1);
      nextQueue.splice(idx - 1, 0, moved!);
      return { ...prev, queue: nextQueue };
    });
  };

  const handleRemoveQueueItem = (queueItemId: string) => {
    setPersisted((prev) => ({
      ...prev,
      queue: prev.queue.filter((q) => q.id !== queueItemId),
    }));
  };

  const handleDeleteSong = (songId: string) => {
    setPersisted((prev) => {
      const nextSongs = prev.songs.filter((s) => s.id !== songId);
      if (nextSongs.length === 0) return prev;
      const nextActive = prev.activeSongId === songId ? nextSongs[0]!.id : prev.activeSongId;
      return {
        ...prev,
        songs: nextSongs,
        activeSongId: nextActive,
        queue: prev.queue.filter((q) => q.songId !== songId),
      };
    });
  };

  const handleApplyAiSong = (song: KaraokeSong) => {
    resetStageTransport();
    setPersisted((prev) => ({
      ...prev,
      songs: [...prev.songs, song],
      activeSongId: song.id,
      queue: [
        ...prev.queue,
        {
          id: `queue-ai-${Date.now()}`,
          songId: song.id,
          requestedBy: prev.singerName.trim() || 'AI Showcase',
          keyShift: 0,
        },
      ],
    }));
  };

  const handleSaveEditedSong = (updated: KaraokeSong) => {
    setPersisted((prev) => ({
      ...prev,
      songs: prev.songs.map((s) => (s.id === updated.id ? updated : s)),
    }));
  };

  const handleExportLrc = (song: KaraokeSong) => {
    const text = serializeLrc(song, { includePitchTags: true });
    const safeName = song.title.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '') || 'track';
    triggerBlobDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${safeName}.lrc`);
  };

  const handleImportMediaFiles = async (fileList: FileList | readonly File[]) => {
    const files = Array.from(fileList);
    const lrcFiles = files.filter((f) => f.name.toLowerCase().endsWith('.lrc'));
    const audioFiles = files.filter((f) => /\.(mp3|wav|ogg|m4a|flac)$/iu.test(f.name) || f.type.startsWith('audio/'));

    if (lrcFiles.length === 0 && audioFiles.length === 0) {
      setImportFeedback('Drop .lrc lyrics and/or .mp3/.wav/.ogg audio files.');
      return;
    }

    const audioFile = audioFiles[0];
    const audioUrl = audioFile ? URL.createObjectURL(audioFile) : undefined;

    if (lrcFiles.length > 0) {
      const lrcFile = lrcFiles[0]!;
      const text = await lrcFile.text();
      const baseTitle = lrcFile.name.replace(/\.lrc$/iu, '');
      const parsed = parseLrc(text, {
        fallbackTitle: baseTitle,
        fallbackArtist: 'Local Track',
        idPrefix: `local-${Date.now()}`,
      });
      if (parsed.lines.length === 0) {
        setImportFeedback(`No timestamped [mm:ss.xx] lyrics found in ${lrcFile.name}.`);
        return;
      }
      const newSong: KaraokeSong = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: parsed.title,
        artist: parsed.artist,
        bpm: parsed.bpm,
        key: parsed.key,
        durationSec: parsed.durationSec,
        source: 'local',
        genre: audioFile ? 'Local Audio + LRC' : 'Local LRC Chart',
        lrcLines: parsed.lines,
        createdAt: new Date().toISOString(),
        ...(audioUrl ? { audioUrl, audioFileName: audioFile.name } : {}),
      };
      resetStageTransport();
      setPersisted((prev) => ({
        ...prev,
        songs: [...prev.songs, newSong],
        activeSongId: newSong.id,
      }));
      setImportFeedback(`Loaded "${newSong.title}" (${newSong.lrcLines.length} LRC lines).`);
      return;
    }

    // Audio-only file dropped: attach audio to active song for instant backing playback
    if (audioFile && audioUrl) {
      setPersisted((prev) => ({
        ...prev,
        songs: prev.songs.map((s) =>
          s.id === prev.activeSongId ? { ...s, audioUrl, audioFileName: audioFile.name } : s,
        ),
      }));
      setImportFeedback(`Attached local audio "${audioFile.name}" to "${activeSong.title}".`);
    }
  };

  const handleExportSongbookJson = () => {
    const json = exportSongbookJson(persisted);
    triggerBlobDownload(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      'nightingale-songbook.json',
    );
  };

  const handleImportSongbookJson = async (file: File) => {
    const text = await file.text();
    const res = importSongbookJson(text, persisted);
    if (!res.ok) {
      setImportFeedback(res.message);
      return;
    }
    setPersisted(res.nextState);
    setImportFeedback(`Imported ${res.importedCount} song(s) into your Nightingale songbook.`);
  };

  const handleSaveScore = () => {
    if (!finalScore || scoreSaved) return;
    const entry: LeaderboardEntry = {
      id: `score-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      songId: activeSong.id,
      songTitle: activeSong.title,
      singerName: persisted.singerName.trim() || 'Guest Star',
      score: finalScore.score,
      accuracyPct: finalScore.accuracyPct,
      maxCombo: finalScore.maxCombo,
      grade: finalScore.grade,
      keyShift: settings.keyShift,
      tempoPct: settings.tempoPct,
      playedAt: new Date().toISOString(),
    };
    setPersisted((prev) => ({
      ...prev,
      leaderboard: [entry, ...prev.leaderboard]
        .sort((a, b) => b.score - a.score)
        .slice(0, 50),
    }));
    setScoreSaved(true);
  };

  const cycleTheme = () => {
    const order: readonly ThemePreference[] = ['auto', 'dark', 'light'];
    const idx = order.indexOf(persisted.theme);
    const next = order[(idx + 1) % order.length]!;
    setPersisted((prev) => ({ ...prev, theme: next }));
  };

  const activeChip = lyricState.activeLine ? singerChipStyle(lyricState.activeLine.singer) : null;
  const sweepPct = Math.round(lyricState.lineProgress * 100);

  return (
    <div
      className="h-full w-full flex flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--ng-bg)', color: 'var(--ng-text)' }}
    >
      {/* Hidden HTML5 audio element for local user-dropped `.mp3`/`.wav`/`.ogg` tracks */}
      {activeSong.audioUrl && (
        <audio
          ref={htmlAudioRef}
          src={activeSong.audioUrl}
          onLoadedMetadata={(e) => {
            const dur = e.currentTarget.duration;
            if (Number.isFinite(dur) && dur > 5) {
              setPersisted((prev) => ({
                ...prev,
                songs: prev.songs.map((s) =>
                  s.id === activeSong.id ? { ...s, durationSec: Math.ceil(dur) } : s,
                ),
              }));
            }
          }}
        />
      )}

      {/* Clean Top Toolbar — Zero permanent Nimi status bars or badges */}
      <header
        className="h-13 shrink-0 px-3 border-b flex items-center justify-between gap-3"
        style={{
          backgroundColor: 'var(--ng-chrome)',
          borderColor: 'var(--ng-border)',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            aria-label={sidebarOpen ? 'Hide Songbook Sidebar' : 'Show Songbook Sidebar'}
            onClick={() => setSidebarOpen((o) => !o)}
            className="p-1.5 rounded-lg border cursor-pointer hover:bg-[var(--ng-surface-hover)]"
            style={{
              backgroundColor: 'var(--ng-surface)',
              borderColor: 'var(--ng-border-strong)',
            }}
          >
            {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shadow-sm"
              style={{
                background: 'linear-gradient(135deg, #7c3aed 0%, #ec4899 100%)',
              }}
            >
              <Mic className="w-4 h-4 text-white" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-extrabold tracking-tight flex items-center gap-1.5">
                <span>{strings.appTitle}</span>
              </div>
              <div className="text-[10px] text-[var(--ng-text-muted)]">{strings.appSubtitle}</div>
            </div>
          </div>

          <div
            className="hidden md:flex items-center gap-2 ml-2 px-3 py-1 rounded-full border text-xs min-w-0"
            style={{
              backgroundColor: 'var(--ng-surface)',
              borderColor: 'var(--ng-border)',
            }}
          >
            <Music className="w-3.5 h-3.5 text-fuchsia-400 shrink-0" />
            <span className="font-semibold truncate max-w-[200px]">{activeSong.title}</span>
            <span className="text-[var(--ng-text-subtle)] ng-mono text-[11px] shrink-0">
              {transposedKey} · {Math.round((activeSong.bpm * settings.tempoPct) / 100)} BPM
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLrcEditorOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer hover:border-violet-400 transition-colors"
            style={{
              backgroundColor: 'var(--ng-surface)',
              borderColor: 'var(--ng-border-strong)',
            }}
          >
            <FileEdit className="w-3.5 h-3.5 text-violet-400" />
            <span className="hidden sm:inline">{strings.lrcEditorBtn}</span>
          </button>

          <button
            type="button"
            title={`Theme: ${persisted.theme}`}
            onClick={cycleTheme}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border cursor-pointer hover:bg-[var(--ng-surface-hover)]"
            style={{
              backgroundColor: 'var(--ng-surface)',
              borderColor: 'var(--ng-border-strong)',
            }}
          >
            {persisted.theme === 'light' ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-violet-400" />
            )}
            <span className="text-[10px] uppercase ng-mono hidden sm:inline">{persisted.theme}</span>
          </button>

          <button
            type="button"
            title="Switch Language"
            onClick={() =>
              setPersisted((prev) => ({
                ...prev,
                locale: prev.locale === 'en' ? 'zh' : 'en',
              }))
            }
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border cursor-pointer hover:bg-[var(--ng-surface-hover)]"
            style={{
              backgroundColor: 'var(--ng-surface)',
              borderColor: 'var(--ng-border-strong)',
            }}
          >
            <Languages className="w-3.5 h-3.5 text-fuchsia-400" />
            <span className="text-[10px] uppercase ng-mono">{persisted.locale}</span>
          </button>

          {/* Clean on-demand AI Vocal Coach button */}
          <button
            type="button"
            data-testid="ng-open-ai-btn"
            onClick={() => setAiDrawerOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer shadow-sm transition-opacity hover:opacity-95"
            style={{
              background: 'linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%)',
            }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{strings.openAiBtn}</span>
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <SongbookSidebar
          open={sidebarOpen}
          activeTab={sidebarTab}
          onTabChange={setSidebarTab}
          songs={persisted.songs}
          activeSongId={activeSong.id}
          queue={persisted.queue}
          leaderboard={persisted.leaderboard}
          singerName={persisted.singerName}
          onSingerNameChange={(name) => setPersisted((prev) => ({ ...prev, singerName: name }))}
          strings={strings}
          importFeedback={importFeedback}
          onSelectSong={handleSelectSong}
          onEnqueueSong={handleEnqueueSong}
          onDeleteSong={handleDeleteSong}
          onPlayQueueItem={handlePlayQueueItem}
          onMoveQueueItemUp={handleMoveQueueItemUp}
          onRemoveQueueItem={handleRemoveQueueItem}
          onImportMediaFiles={(files) => void handleImportMediaFiles(files)}
          onExportSongbookJson={handleExportSongbookJson}
          onImportSongbookJson={(f) => void handleImportSongbookJson(f)}
          onClearLeaderboard={() => setPersisted((prev) => ({ ...prev, leaderboard: [] }))}
        />

        {/* Center Karaoke Stage */}
        <main
          data-testid="ng-stage-view"
          aria-label={`Karaoke stage performing ${activeSong.title}`}
          className="flex-1 min-w-0 flex flex-col overflow-hidden"
        >
          {/* Neon Stage Viewport */}
          <div className="flex-1 min-h-0 ng-stage-backdrop text-white p-4 flex flex-col justify-between gap-3 relative overflow-y-auto ng-scrollbar">
            {/* Stage HUD: Track Info + Live Score / Combo / Grade */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg sm:text-xl font-black tracking-tight m-0 text-white">
                    {activeSong.title}
                  </h1>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-fuchsia-500/25 border border-fuchsia-400/45 text-fuchsia-200 ng-mono">
                    {transposedKey}
                    {settings.keyShift !== 0
                      ? ` (${settings.keyShift > 0 ? '+' : ''}${settings.keyShift} st)`
                      : ''}
                  </span>
                  {activeSong.audioFileName && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/20 border border-sky-400/40 text-sky-200">
                      Audio: {activeSong.audioFileName}
                    </span>
                  )}
                </div>
                <p className="text-xs text-purple-200/80 m-0 mt-0.5">
                  {activeSong.artist} · {activeSong.genre ?? 'Karaoke Track'} ·{' '}
                  {activeSong.lrcLines.length} LRC lines
                </p>
              </div>

              {/* Score / Combo / Pitch Accuracy / Grade HUD */}
              <div className="flex items-center gap-2 text-xs ng-mono">
                <div className="px-2.5 py-1.5 rounded-xl bg-white/6 border border-purple-400/25 text-center min-w-[74px]">
                  <div className="text-[9px] uppercase text-purple-300/80">{strings.scoreLabel}</div>
                  <div className="text-sm font-black text-white">
                    {scoreState.score.toLocaleString()}
                  </div>
                </div>
                <div className="px-2.5 py-1.5 rounded-xl bg-white/6 border border-fuchsia-400/30 text-center min-w-[66px]">
                  <div className="text-[9px] uppercase text-fuchsia-300/80">{strings.comboLabel}</div>
                  <div className="text-sm font-black text-amber-300 flex items-center justify-center gap-0.5">
                    <Flame className="w-3.5 h-3.5 text-fuchsia-400" />
                    {scoreState.combo}
                    <span className="text-[10px] text-fuchsia-300 ml-0.5">{liveMultiplier}x</span>
                  </div>
                </div>
                <div className="px-2.5 py-1.5 rounded-xl bg-white/6 border border-emerald-400/30 text-center min-w-[62px]">
                  <div className="text-[9px] uppercase text-emerald-300/80">{strings.accuracyLabel}</div>
                  <div className="text-sm font-black text-emerald-300">{liveAccuracyPct}%</div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600/50 to-fuchsia-600/50 border border-fuchsia-400/60 flex items-center justify-center text-lg font-black text-amber-300">
                  {liveGrade}
                </div>
              </div>
            </div>

            {/* Live Pitch Contour Ribbon */}
            <PitchRibbonCanvas
              song={activeSong}
              currentTimeSec={currentTimeSec}
              keyShift={settings.keyShift}
              detectedMidi={detectedMidi}
              targetMidi={targetMidi}
              pitchTrace={pitchTrace}
            />

            {/* Synchronized Karaoke Lyric Teleprompter */}
            <div className="flex-1 min-h-[152px] flex flex-col items-center justify-center text-center px-3 py-2 relative">
              {lyricState.countdownSec !== null && (
                <div className="mb-2 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-fuchsia-500/25 border border-fuchsia-400/50 text-xs font-bold text-fuchsia-200 ng-mono">
                  Get ready · {lyricState.countdownSec}
                </div>
              )}

              {/* Previous Line Ghost */}
              <div className="text-xs sm:text-sm text-purple-300/40 h-5 truncate max-w-2xl">
                {lyricState.previousLine?.text ?? ''}
              </div>

              {/* Active Lyric Line with Gradient Sweep */}
              <div className="my-2.5 max-w-3xl">
                {activeChip && (
                  <div className="mb-1.5">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${activeChip.className}`}
                    >
                      {activeChip.label}
                    </span>
                  </div>
                )}

                {lyricState.activeLine ? (
                  <div
                    className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight leading-snug ng-lyric-sweep"
                    style={{
                      backgroundImage: `linear-gradient(90deg, ${activeChip?.sweepFrom ?? '#f43f8e'} 0%, ${activeChip?.sweepTo ?? '#c084fc'} ${sweepPct}%, rgba(245, 240, 255, 0.35) ${Math.min(100, sweepPct + 4)}%, rgba(245, 240, 255, 0.35) 100%)`,
                    }}
                  >
                    {lyricState.activeLine.text}
                  </div>
                ) : (
                  <div className="text-xl sm:text-2xl font-bold text-purple-200/80">
                    {lyricState.nextLine
                      ? lyricState.nextLine.text
                      : 'Press Play to take the Nightingale stage'}
                  </div>
                )}
              </div>

              {/* Upcoming Lyric Preview */}
              <div className="space-y-1 max-w-2xl mt-1">
                {lyricState.nextLine && lyricState.activeLine && (
                  <div className="text-sm sm:text-base font-semibold text-purple-200/75">
                    {lyricState.nextLine.text}
                  </div>
                )}
                {lyricState.upcomingLines[1] && (
                  <div className="text-xs text-purple-300/45">
                    {lyricState.upcomingLines[1].text}
                  </div>
                )}
              </div>

              {/* Active Song Vocal Tip */}
              {activeSong.vocalTips && activeSong.vocalTips.length > 0 && (
                <div className="mt-3 max-w-2xl px-3 py-1 rounded-full bg-purple-950/70 border border-purple-500/30 text-[11px] text-purple-200/85">
                  Tip: {activeSong.vocalTips[0]}
                </div>
              )}
            </div>

            {/* End-of-Song Vocal Score Overlay */}
            {finalScore && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
                <div className="w-full max-w-md rounded-2xl border border-fuchsia-500/50 bg-[#150d2d] p-5 text-center space-y-4 shadow-2xl">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/40 text-xs font-bold text-fuchsia-200">
                    <Trophy className="w-3.5 h-3.5 text-amber-300" />
                    {strings.stageCompleteHeading}
                  </div>

                  <div>
                    <div className="text-6xl font-black ng-mono bg-gradient-to-br from-amber-300 via-fuchsia-400 to-violet-400 ng-lyric-sweep">
                      {finalScore.grade}
                    </div>
                    <div className="text-sm font-bold text-white mt-1">{activeSong.title}</div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 ng-mono text-xs">
                    <div className="rounded-xl p-2 bg-white/5 border border-purple-500/30">
                      <div className="text-[10px] text-purple-300">Score</div>
                      <div className="text-base font-black text-white">
                        {finalScore.score.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-xl p-2 bg-white/5 border border-emerald-500/30">
                      <div className="text-[10px] text-emerald-300">Accuracy</div>
                      <div className="text-base font-black text-emerald-300">
                        {finalScore.accuracyPct}%
                      </div>
                    </div>
                    <div className="rounded-xl p-2 bg-white/5 border border-amber-500/30">
                      <div className="text-[10px] text-amber-300">Max Combo</div>
                      <div className="text-base font-black text-amber-300">
                        {finalScore.maxCombo}x
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={persisted.singerName}
                      onChange={(e) =>
                        setPersisted((prev) => ({ ...prev, singerName: e.target.value }))
                      }
                      aria-label="Singer name for leaderboard"
                      className="flex-1 rounded-lg px-2.5 py-1.5 text-xs bg-white/10 border border-purple-400/40 text-white outline-none"
                    />
                    <button
                      type="button"
                      disabled={scoreSaved}
                      onClick={handleSaveScore}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 cursor-pointer"
                    >
                      {scoreSaved ? 'Saved!' : strings.saveScoreBtn}
                    </button>
                  </div>

                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        resetStageTransport();
                        setIsPlaying(true);
                      }}
                      className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-violet-600 hover:bg-violet-500 cursor-pointer"
                    >
                      {strings.singAgainBtn}
                    </button>
                    {persisted.queue.length > 0 && (
                      <button
                        type="button"
                        onClick={handlePlayNextInQueue}
                        className="inline-flex items-center gap-1 px-4 py-2 rounded-lg text-xs font-bold text-white bg-fuchsia-600 hover:bg-fuchsia-500 cursor-pointer"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        {strings.nextInQueueBtn}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Stage Control Deck */}
          <section
            className="shrink-0 border-t px-4 py-3 space-y-2.5"
            style={{
              backgroundColor: 'var(--ng-surface)',
              borderColor: 'var(--ng-border)',
            }}
          >
            {/* Row 1: Play / Restart / Seek Bar / Volume */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label={isPlaying ? 'Pause stage' : 'Play stage'}
                onClick={handleTogglePlay}
                className="w-10 h-10 rounded-full flex items-center justify-center text-white shadow-md cursor-pointer shrink-0 transition-transform active:scale-95"
                style={{
                  background: 'linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%)',
                }}
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>

              <button
                type="button"
                aria-label="Restart song"
                onClick={resetStageTransport}
                className="p-2 rounded-lg border cursor-pointer hover:bg-[var(--ng-surface-hover)] shrink-0"
                style={{ borderColor: 'var(--ng-border-strong)' }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              {persisted.queue.length > 0 && (
                <button
                  type="button"
                  title={strings.nextInQueueBtn}
                  onClick={handlePlayNextInQueue}
                  className="p-2 rounded-lg border cursor-pointer hover:border-fuchsia-400 shrink-0"
                  style={{ borderColor: 'var(--ng-border-strong)' }}
                >
                  <SkipForward className="w-3.5 h-3.5 text-fuchsia-400" />
                </button>
              )}

              <div className="flex-1 flex items-center gap-2 min-w-0">
                <span className="text-[11px] ng-mono text-[var(--ng-text-muted)] w-10 text-right shrink-0">
                  {formatTimeClock(currentTimeSec)}
                </span>
                <input
                  type="range"
                  aria-label="Seek timeline"
                  min={0}
                  max={activeSong.durationSec}
                  step={0.1}
                  value={Math.min(currentTimeSec, activeSong.durationSec)}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  className="flex-1 ng-range cursor-pointer"
                />
                <span className="text-[11px] ng-mono text-[var(--ng-text-muted)] w-10 shrink-0">
                  {formatTimeClock(activeSong.durationSec)}
                </span>
              </div>

              <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  onClick={() => setMuted((m) => !m)}
                  className="p-1.5 rounded-lg hover:bg-[var(--ng-surface-hover)] cursor-pointer bg-transparent border-0"
                >
                  {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  aria-label="Master volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : settings.volume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setMuted(v === 0);
                    setPersisted((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, volume: v },
                    }));
                  }}
                  className="w-20 ng-range cursor-pointer"
                />
              </div>
            </div>

            {/* Row 2: Vocal Guide, Key Transpose (-6..+6), Tempo (80..120%), Live Mic / Practice */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {/* Vocal Guide Toggle */}
                <button
                  type="button"
                  onClick={() =>
                    setPersisted((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, vocalGuide: !prev.settings.vocalGuide },
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-semibold border cursor-pointer transition-colors ${
                    settings.vocalGuide
                      ? 'bg-violet-500/18 border-violet-400/60 text-violet-400'
                      : 'border-[var(--ng-border-strong)] text-[var(--ng-text-muted)]'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>{settings.vocalGuide ? strings.vocalGuideOn : strings.vocalGuideOff}</span>
                </button>

                {/* Key Transpose -6..+6 */}
                <div
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border"
                  style={{
                    backgroundColor: 'var(--ng-surface-muted)',
                    borderColor: 'var(--ng-border-strong)',
                  }}
                >
                  <SlidersHorizontal className="w-3 h-3 text-fuchsia-400" />
                  <span className="text-[11px] font-semibold text-[var(--ng-text-muted)]">
                    {strings.keyLabel}
                  </span>
                  <button
                    type="button"
                    aria-label="Transpose key down"
                    disabled={settings.keyShift <= MIN_KEY_SHIFT}
                    onClick={() =>
                      setPersisted((prev) => ({
                        ...prev,
                        settings: {
                          ...prev.settings,
                          keyShift: clampKeyShift(prev.settings.keyShift - 1),
                        },
                      }))
                    }
                    className="w-6 h-6 rounded border text-xs font-bold cursor-pointer disabled:opacity-40"
                    style={{ borderColor: 'var(--ng-border-strong)' }}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    title="Reset key shift to 0"
                    onClick={() =>
                      setPersisted((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, keyShift: 0 },
                      }))
                    }
                    className="px-1.5 text-[11px] font-bold ng-mono cursor-pointer bg-transparent border-0 text-inherit min-w-[34px]"
                  >
                    {settings.keyShift > 0 ? `+${settings.keyShift}` : `${settings.keyShift}`}
                  </button>
                  <button
                    type="button"
                    aria-label="Transpose key up"
                    disabled={settings.keyShift >= MAX_KEY_SHIFT}
                    onClick={() =>
                      setPersisted((prev) => ({
                        ...prev,
                        settings: {
                          ...prev.settings,
                          keyShift: clampKeyShift(prev.settings.keyShift + 1),
                        },
                      }))
                    }
                    className="w-6 h-6 rounded border text-xs font-bold cursor-pointer disabled:opacity-40"
                    style={{ borderColor: 'var(--ng-border-strong)' }}
                  >
                    +
                  </button>
                </div>

                {/* Tempo 80..120% */}
                <div
                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border"
                  style={{
                    backgroundColor: 'var(--ng-surface-muted)',
                    borderColor: 'var(--ng-border-strong)',
                  }}
                >
                  <Gauge className="w-3.5 h-3.5 text-sky-400" />
                  <span className="text-[11px] font-semibold text-[var(--ng-text-muted)]">
                    {strings.tempoLabel}
                  </span>
                  <input
                    type="range"
                    aria-label="Tempo percentage"
                    min={MIN_TEMPO_PCT}
                    max={MAX_TEMPO_PCT}
                    step={5}
                    value={settings.tempoPct}
                    onChange={(e) =>
                      setPersisted((prev) => ({
                        ...prev,
                        settings: {
                          ...prev.settings,
                          tempoPct: clampTempoPercent(Number(e.target.value)),
                        },
                      }))
                    }
                    className="w-20 ng-range cursor-pointer"
                  />
                  <span className="text-[11px] font-bold ng-mono w-9 text-right">
                    {settings.tempoPct}%
                  </span>
                </div>
              </div>

              {/* Live Mic vs Practice Mode */}
              <div className="flex flex-wrap items-center gap-2">
                {!micActive && (
                  <div
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border"
                    style={{
                      backgroundColor: 'var(--ng-surface-muted)',
                      borderColor: 'var(--ng-border)',
                    }}
                  >
                    <span className="text-[10px] text-[var(--ng-text-muted)]">
                      {strings.practiceSliderLabel}
                    </span>
                    <input
                      type="range"
                      aria-label="Practice pitch offset"
                      min={-3}
                      max={3}
                      step={0.25}
                      value={practiceOffset}
                      onChange={(e) => setPracticeOffset(Number(e.target.value))}
                      className="w-16 ng-range cursor-pointer"
                    />
                    <span className="text-[10px] ng-mono w-8 text-right">
                      {practiceOffset > 0 ? `+${practiceOffset}` : practiceOffset}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleToggleMic()}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold border cursor-pointer transition-colors ${
                    micActive
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-400'
                      : 'border-[var(--ng-border-strong)] text-[var(--ng-text-muted)] hover:border-fuchsia-400'
                  }`}
                >
                  {micActive ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                  <span>{micActive ? strings.liveMicBtn : strings.practiceModeBtn}</span>
                </button>
              </div>
            </div>

            {micStatusMessage && (
              <div className="text-[11px] text-amber-400 ng-mono">{micStatusMessage}</div>
            )}
          </section>
        </main>
      </div>

      {/* On-Demand AI Karaoke Songwriter & Vocal Coach Drawer (ONLY place `<nimi-model-pill>` is mounted) */}
      <AiVocalCoachDrawer
        open={aiDrawerOpen}
        activeSong={activeSong}
        locale={persisted.locale}
        strings={strings}
        requireRuntimeFn={requireRuntimeFn}
        onClose={() => setAiDrawerOpen(false)}
        onApplySong={handleApplyAiSong}
      />

      {/* Synchronized .lrc Lyric & Timing Editor Modal */}
      <LrcEditorModal
        open={lrcEditorOpen}
        song={activeSong}
        currentTimeSec={currentTimeSec}
        strings={strings}
        onClose={() => setLrcEditorOpen(false)}
        onSaveSong={handleSaveEditedSong}
        onExportLrc={handleExportLrc}
      />
    </div>
  );
}
