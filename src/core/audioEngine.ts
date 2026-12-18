import {
  clampKeyShift,
  clampTempoPercent,
  detectPitchAutocorrelation,
  midiToFrequency,
  parseKeyRootAndMode,
  transposeMidi,
} from './karaoke';

function createAudioContextSafe(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Lightweight self-contained Web Audio karaoke backing engine + microphone pitch analyzer.
 * Synthesizes musical chord progressions, bassline, rhythmic pulse, and an optional toggleable
 * vocal melody guide transposed live by `-6..+6` semitones.
 */
export class KaraokeAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private vocalOsc: OscillatorNode | null = null;
  private vocalGain: GainNode | null = null;
  private lastBeatIndex = -1;
  private volume = 0.72;

  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micBuffer: Float32Array<ArrayBuffer> | null = null;

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      this.ctx = createAudioContextSafe();
      if (this.ctx) {
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  resetBeatClock(): void {
    this.lastBeatIndex = -1;
    this.silenceVocalGuide();
  }

  /**
   * Advances synthesized karaoke backing track for built-in / `.lrc`-only songs.
   */
  tickBackingTrack(options: {
    readonly currentTimeSec: number;
    readonly bpm: number;
    readonly keyName: string;
    readonly keyShift: number;
    readonly tempoPct: number;
    readonly vocalGuide: boolean;
    readonly targetMidi: number | null;
  }): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const shift = clampKeyShift(options.keyShift);
    const effectiveBpm = Math.max(50, options.bpm * (clampTempoPercent(options.tempoPct) / 100));
    const beatDuration = 60 / effectiveBpm;
    const beatIndex = Math.floor(options.currentTimeSec / beatDuration);

    if (beatIndex !== this.lastBeatIndex && beatIndex >= 0) {
      this.lastBeatIndex = beatIndex;
      this.triggerBackingStep(ctx, beatIndex, options.keyName, shift, beatDuration);
    }

    if (options.vocalGuide && options.targetMidi !== null) {
      this.updateVocalGuide(ctx, options.targetMidi);
    } else {
      this.silenceVocalGuide();
    }
  }

  private triggerBackingStep(
    ctx: AudioContext,
    beatIndex: number,
    keyName: string,
    keyShift: number,
    beatDuration: number,
  ): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const beatInBar = beatIndex % 4;
    const barIndex = Math.floor(beatIndex / 4) % 4;

    const { rootSemitone, isMinor } = parseKeyRootAndMode(keyName);
    const baseRootMidi = 48 + rootSemitone; // C3..B3

    // Classic musical progressions: Major I–V–vi–IV, Minor i–VI–III–VII
    const majorProg: readonly (readonly [number, readonly number[]])[] = [
      [0, [0, 4, 7]],
      [7, [0, 4, 7]],
      [9, [0, 3, 7]],
      [5, [0, 4, 7]],
    ];
    const minorProg: readonly (readonly [number, readonly number[]])[] = [
      [0, [0, 3, 7]],
      [8, [0, 4, 7]],
      [3, [0, 4, 7]],
      [10, [0, 4, 7]],
    ];
    const [chordOffset, intervals] = (isMinor ? minorProg : majorProg)[barIndex]!;
    const rootMidi = transposeMidi(baseRootMidi + chordOffset, keyShift);

    // 1. Warm electric piano pad on beats 0 and 2
    if (beatInBar === 0 || beatInBar === 2) {
      for (const interval of intervals) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(midiToFrequency(rootMidi + 12 + interval), now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(beatInBar === 0 ? 0.065 : 0.04, now + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(1.4, beatDuration * 1.85));
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + Math.min(1.5, beatDuration * 1.9));
      }
    }

    // 2. Warm bass note on every beat (octave bounce on off-beats)
    const bassOsc = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bassOsc.type = 'sine';
    const bassMidi = beatInBar % 2 === 0 ? rootMidi - 12 : rootMidi - 5;
    bassOsc.frequency.setValueAtTime(midiToFrequency(Math.max(28, bassMidi)), now);
    bassGain.gain.setValueAtTime(0.0001, now);
    bassGain.gain.linearRampToValueAtTime(beatInBar === 0 ? 0.14 : 0.085, now + 0.015);
    bassGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.65, beatDuration * 0.85));
    bassOsc.connect(bassGain);
    bassGain.connect(this.masterGain);
    bassOsc.start(now);
    bassOsc.stop(now + Math.min(0.7, beatDuration * 0.9));

    // 3. Soft kick (beats 0, 2) and crisp rim/clap pulse (beats 1, 3)
    if (beatInBar === 0 || beatInBar === 2) {
      const kickOsc = ctx.createOscillator();
      const kickGain = ctx.createGain();
      kickOsc.type = 'sine';
      kickOsc.frequency.setValueAtTime(125, now);
      kickOsc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
      kickGain.gain.setValueAtTime(0.16, now);
      kickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      kickOsc.connect(kickGain);
      kickGain.connect(this.masterGain);
      kickOsc.start(now);
      kickOsc.stop(now + 0.14);
    } else {
      const clickOsc = ctx.createOscillator();
      const clickGain = ctx.createGain();
      clickOsc.type = 'square';
      clickOsc.frequency.setValueAtTime(880, now);
      clickGain.gain.setValueAtTime(0.02, now);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
      clickOsc.connect(clickGain);
      clickGain.connect(this.masterGain);
      clickOsc.start(now);
      clickOsc.stop(now + 0.045);
    }
  }

  private updateVocalGuide(ctx: AudioContext, targetMidi: number): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const freq = midiToFrequency(targetMidi);

    if (!this.vocalOsc || !this.vocalGain) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      this.vocalOsc = osc;
      this.vocalGain = gain;
    }

    this.vocalOsc.frequency.setTargetAtTime(freq, now, 0.04);
    this.vocalGain.gain.setTargetAtTime(0.11, now, 0.04);
  }

  silenceVocalGuide(): void {
    if (this.vocalGain && this.ctx) {
      this.vocalGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
    }
  }

  async enableMicrophone(): Promise<{ ok: true } | { ok: false; message: string }> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      return {
        ok: false,
        message: 'Microphone input is unavailable in this browser. Staying in Practice Mode.',
      };
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return {
        ok: false,
        message: 'Web Audio API is unavailable. Staying in Practice Mode.',
      };
    }

    try {
      this.disableMicrophone();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      this.micStream = stream;
      this.micSource = source;
      this.micAnalyser = analyser;
      this.micBuffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      return { ok: true };
    } catch (error) {
      const msg =
        error instanceof Error && error.message
          ? error.message
          : 'Microphone permission denied.';
      return { ok: false, message: msg };
    }
  }

  disableMicrophone(): void {
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // Ignore teardown disconnect errors
      }
      this.micSource = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
    this.micAnalyser = null;
    this.micBuffer = null;
  }

  sampleMicrophonePitch(): {
    readonly frequency: number;
    readonly midi: number;
    readonly clarity: number;
  } | null {
    if (!this.micAnalyser || !this.micBuffer || !this.ctx) {
      return null;
    }
    this.micAnalyser.getFloatTimeDomainData(this.micBuffer);
    return detectPitchAutocorrelation(this.micBuffer, this.ctx.sampleRate);
  }

  dispose(): void {
    this.disableMicrophone();
    if (this.vocalOsc) {
      try {
        this.vocalOsc.stop();
        this.vocalOsc.disconnect();
      } catch {
        // Ignore
      }
      this.vocalOsc = null;
      this.vocalGain = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
