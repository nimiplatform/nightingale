import { useEffect, useRef } from 'react';
import { getLineEndSec, midiToNoteName, transposeMidi } from '@/core/karaoke';
import type { KaraokeSong, PitchTracePoint, SingerRole } from '@/core/types';

export interface PitchRibbonCanvasProps {
  readonly song: KaraokeSong;
  readonly currentTimeSec: number;
  readonly keyShift: number;
  readonly detectedMidi: number | null;
  readonly targetMidi: number | null;
  readonly pitchTrace: readonly PitchTracePoint[];
}

function singerBarColor(singer: SingerRole): { fill: string; glow: string } {
  if (singer === 'B') return { fill: '#38bdf8', glow: 'rgba(56, 189, 248, 0.55)' };
  if (singer === 'All') return { fill: '#c084fc', glow: 'rgba(192, 132, 252, 0.6)' };
  return { fill: '#f43f8e', glow: 'rgba(244, 63, 142, 0.58)' };
}

export function PitchRibbonCanvas({
  song,
  currentTimeSec,
  keyShift,
  detectedMidi,
  targetMidi,
  pitchTrace,
}: PitchRibbonCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = Math.max(320, Math.floor(container.clientWidth || 720));
    const height = Math.max(120, Math.floor(container.clientHeight || 156));
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // Stage pitch lane backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#100926');
    bgGrad.addColorStop(0.5, '#150d30');
    bgGrad.addColorStop(1, '#0d0720');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Compute visible pitch range dynamically around song notes + keyShift
    const shiftedTargets = song.lrcLines.map((l) => transposeMidi(l.targetMidi, keyShift));
    const minNote = shiftedTargets.length > 0 ? Math.min(...shiftedTargets) : 60;
    const maxNote = shiftedTargets.length > 0 ? Math.max(...shiftedTargets) : 74;
    const minPitch = Math.max(40, minNote - 5);
    const maxPitch = Math.min(92, maxNote + 5);
    const pitchSpan = Math.max(12, maxPitch - minPitch);

    const midiToY = (midi: number): number => {
      const clamped = Math.max(minPitch, Math.min(maxPitch, midi));
      const norm = (clamped - minPitch) / pitchSpan;
      return height - 16 - norm * (height - 32);
    };

    // Visible time window: 2.5s behind playhead, 6.5s ahead
    const pastSec = 2.5;
    const futureSec = 6.5;
    const totalWindow = pastSec + futureSec;
    const playheadX = Math.round((pastSec / totalWindow) * width);
    const timeToX = (t: number): number => playheadX + ((t - currentTimeSec) / totalWindow) * width;

    // Horizontal semitone staff guides (every 3 semitones)
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    for (let m = Math.ceil(minPitch / 3) * 3; m <= maxPitch; m += 3) {
      const y = midiToY(m);
      ctx.strokeStyle = m % 12 === 0 ? 'rgba(192, 132, 252, 0.24)' : 'rgba(148, 163, 184, 0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(36, y);
      ctx.lineTo(width, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(196, 181, 253, 0.58)';
      ctx.fillText(midiToNoteName(m), 6, y);
    }

    // Target melody contour bars from `.lrc` lines
    song.lrcLines.forEach((line, index) => {
      const start = line.timeSec;
      const end = getLineEndSec(song.lrcLines, index, song.durationSec);
      if (end < currentTimeSec - pastSec || start > currentTimeSec + futureSec) {
        return;
      }

      const x1 = Math.max(36, timeToX(start));
      const x2 = Math.min(width - 4, timeToX(end - 0.12));
      const barW = Math.max(12, x2 - x1);
      const shiftedMidi = transposeMidi(line.targetMidi, keyShift);
      const y = midiToY(shiftedMidi);
      const isCurrent = currentTimeSec >= start && currentTimeSec <= end;
      const colors = singerBarColor(line.singer);

      ctx.save();
      ctx.fillStyle = colors.fill;
      ctx.globalAlpha = isCurrent ? 0.95 : 0.45;
      if (isCurrent) {
        ctx.shadowColor = colors.glow;
        ctx.shadowBlur = 14;
      }
      const barH = isCurrent ? 12 : 9;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x1, y - barH / 2, barW, barH, 5);
      } else {
        ctx.rect(x1, y - barH / 2, barW, barH);
      }
      ctx.fill();
      ctx.restore();

      // Target note label on upcoming bar
      if (barW > 38) {
        ctx.fillStyle = isCurrent ? '#ffffff' : 'rgba(245, 240, 255, 0.72)';
        ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(`${line.singer} · ${midiToNoteName(shiftedMidi)}`, x1 + 6, y - 10);
      }
    });

    // Playhead spotlight line
    const playGrad = ctx.createLinearGradient(0, 0, 0, height);
    playGrad.addColorStop(0, 'rgba(236, 72, 153, 0.15)');
    playGrad.addColorStop(0.5, 'rgba(244, 114, 182, 0.92)');
    playGrad.addColorStop(1, 'rgba(168, 85, 247, 0.15)');
    ctx.strokeStyle = playGrad;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(playheadX, 6);
    ctx.lineTo(playheadX, height - 6);
    ctx.stroke();

    // Live singer pitch trail
    const visibleTrace = pitchTrace.filter(
      (pt) => pt.midi !== null && pt.timeSec >= currentTimeSec - pastSec && pt.timeSec <= currentTimeSec + 0.1,
    );
    if (visibleTrace.length > 1) {
      for (let i = 1; i < visibleTrace.length; i += 1) {
        const prev = visibleTrace[i - 1]!;
        const curr = visibleTrace[i]!;
        if (prev.midi === null || curr.midi === null) continue;
        if (curr.timeSec - prev.timeSec > 0.35) continue;

        const color =
          curr.judgement === 'perfect'
            ? '#34d399'
            : curr.judgement === 'good' || curr.judgement === 'ok'
              ? '#fbbf24'
              : '#fb7185';
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(timeToX(prev.timeSec), midiToY(prev.midi));
        ctx.lineTo(timeToX(curr.timeSec), midiToY(curr.midi));
        ctx.stroke();
      }
    }

    // Active singer pitch orb at playhead
    if (detectedMidi !== null) {
      const y = midiToY(detectedMidi);
      const onPitch = targetMidi !== null && Math.abs(detectedMidi - targetMidi) <= 1.2;
      const orbColor = onPitch ? '#34d399' : '#f472b6';

      ctx.save();
      ctx.fillStyle = orbColor;
      ctx.shadowColor = orbColor;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(playheadX, y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(playheadX, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }, [song, currentTimeSec, keyShift, detectedMidi, targetMidi, pitchTrace]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[148px] rounded-xl overflow-hidden border"
      style={{ borderColor: 'var(--ng-stage-border)' }}
    >
      <canvas
        ref={canvasRef}
        aria-label={`Live pitch contour guide for ${song.title}`}
        className="w-full h-full block"
      />
      <div className="absolute top-2 right-2.5 flex items-center gap-2 text-[10px] ng-mono pointer-events-none">
        {targetMidi !== null && (
          <span className="px-2 py-0.5 rounded-full bg-purple-950/85 border border-purple-500/40 text-purple-200">
            Target {midiToNoteName(targetMidi)}
          </span>
        )}
        {detectedMidi !== null && (
          <span className="px-2 py-0.5 rounded-full bg-emerald-950/85 border border-emerald-400/40 text-emerald-300">
            Voice {midiToNoteName(detectedMidi)}
          </span>
        )}
      </div>
    </div>
  );
}
