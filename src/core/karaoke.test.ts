import { describe, expect, it } from 'vitest';
import {
  applyPitchSampleToScore,
  BUILTIN_KARAOKE_SONGS,
  clampKeyShift,
  clampTempoPercent,
  computeComboMultiplier,
  computeVocalGrade,
  createEmptyScoreState,
  detectPitchAutocorrelation,
  evaluatePitchSample,
  finalizeVocalScore,
  formatLrcTimestamp,
  frequencyToMidi,
  getActiveLyricState,
  midiToFrequency,
  midiToNoteName,
  parseLrc,
  parseLrcTimestamp,
  serializeLrc,
  transposeKeyName,
  transposeMidi,
} from './karaoke';

describe('Nightingale .lrc Timestamp Parser & Serializer', () => {
  it('formats and parses [mm:ss.xx] timestamps including minute carry rounding', () => {
    expect(formatLrcTimestamp(0)).toBe('[00:00.00]');
    expect(formatLrcTimestamp(65.42)).toBe('[01:05.42]');
    expect(formatLrcTimestamp(59.999)).toBe('[01:00.00]');

    expect(parseLrcTimestamp('[00:12.34]')).toBe(12.34);
    expect(parseLrcTimestamp('[02:05.5]')).toBe(125.5);
    expect(parseLrcTimestamp('[01:02.125]')).toBe(62.125);
    expect(parseLrcTimestamp('[00:45]')).toBe(45);
    expect(parseLrcTimestamp('[00:65.00]')).toBeNull();
    expect(parseLrcTimestamp('invalid')).toBeNull();
  });

  it('parses metadata, offset, multi-timestamp chorus lines, singer roles, and inline midi tags', () => {
    const raw = [
      '[ti:Midnight Starlight]',
      '[ar:Synth Duo]',
      '[bpm:116]',
      '[key:G Major]',
      '[offset:500]',
      '[00:02.00][00:14.00][All] Shining bright across the stage {midi:71}',
      '[00:06.50][B] Echoes of the neon crowd {note:G4}',
      '[00:10.25]First solo spotlight line {midi:67}',
    ].join('\n');

    const parsed = parseLrc(raw);
    expect(parsed.title).toBe('Midnight Starlight');
    expect(parsed.artist).toBe('Synth Duo');
    expect(parsed.bpm).toBe(116);
    expect(parsed.key).toBe('G Major');
    expect(parsed.offsetMs).toBe(500);
    expect(parsed.lines).toHaveLength(4);

    // Chronologically sorted with +0.5s offset applied
    expect(parsed.lines[0]!.timeSec).toBe(2.5);
    expect(parsed.lines[0]!.singer).toBe('All');
    expect(parsed.lines[0]!.targetMidi).toBe(71);

    expect(parsed.lines[1]!.timeSec).toBe(7.0);
    expect(parsed.lines[1]!.singer).toBe('B');
    expect(parsed.lines[1]!.targetMidi).toBe(67);

    expect(parsed.lines[2]!.timeSec).toBe(10.75);
    expect(parsed.lines[2]!.singer).toBe('A');

    expect(parsed.lines[3]!.timeSec).toBe(14.5);
    expect(parsed.lines[3]!.text).toBe('Shining bright across the stage');
  });

  it('round-trips a built-in karaoke song through serializeLrc and parseLrc', () => {
    const original = BUILTIN_KARAOKE_SONGS[0]!;
    const serialized = serializeLrc(original, { includePitchTags: true });
    expect(serialized).toContain(`[ti:${original.title}]`);
    expect(serialized).toContain('[00:02.00]');

    const reparsed = parseLrc(serialized);
    expect(reparsed.title).toBe(original.title);
    expect(reparsed.artist).toBe(original.artist);
    expect(reparsed.bpm).toBe(original.bpm);
    expect(reparsed.key).toBe(original.key);
    expect(reparsed.lines).toHaveLength(original.lrcLines.length);
    expect(reparsed.lines[4]!.singer).toBe('All');
    expect(reparsed.lines[4]!.targetMidi).toBe(original.lrcLines[4]!.targetMidi);
  });

  it('computes active lyric progress and upcoming preview lines cleanly', () => {
    const song = BUILTIN_KARAOKE_SONGS[0]!;
    const preIntro = getActiveLyricState(song.lrcLines, 0.5, song.durationSec);
    expect(preIntro.activeLine).toBeNull();
    expect(preIntro.countdownSec).toBe(2);
    expect(preIntro.nextLine?.id).toBe(song.lrcLines[0]!.id);

    const midFirst = getActiveLyricState(song.lrcLines, 3.7, song.durationSec);
    expect(midFirst.activeIndex).toBe(0);
    expect(midFirst.lineProgress).toBeGreaterThan(0.4);
    expect(midFirst.lineProgress).toBeLessThan(0.6);
    expect(midFirst.nextLine?.id).toBe(song.lrcLines[1]!.id);
  });
});

describe('Key Transposition, Tempo Clamping & Autocorrelation Pitch Detection', () => {
  it('clamps key shifts to [-6, +6], tempo to [80, 120], and transposes MIDI & key names accurately', () => {
    expect(clampKeyShift(-10)).toBe(-6);
    expect(clampKeyShift(9)).toBe(6);
    expect(clampTempoPercent(50)).toBe(80);
    expect(clampTempoPercent(160)).toBe(120);

    expect(transposeMidi(67, 2)).toBe(69); // G4 + 2 -> A4
    expect(transposeMidi(60, -3)).toBe(57); // C4 - 3 -> A3
    expect(midiToNoteName(69)).toBe('A4');
    expect(Math.round(midiToFrequency(69))).toBe(440);
    expect(Math.round(frequencyToMidi(261.6256))).toBe(60);

    expect(transposeKeyName('G Major', 2)).toBe('A Major');
    expect(transposeKeyName('A Minor', -3)).toBe('F# Minor');
    expect(transposeKeyName('Bb Major', -2)).toBe('Ab Major');
    expect(transposeKeyName('C Major', 0)).toBe('C Major');
  });

  it('detects synthetic sine vocal pitches via autocorrelation and ignores silence', () => {
    const sampleRate = 44100;
    const makeSine = (freq: number, amp = 0.5) => {
      const buf = new Float32Array(2048);
      for (let i = 0; i < buf.length; i += 1) {
        buf[i] = amp * Math.sin((2 * Math.PI * freq * i) / sampleRate);
      }
      return buf;
    };

    const a4 = detectPitchAutocorrelation(makeSine(440), sampleRate);
    expect(a4).not.toBeNull();
    expect(Math.abs(a4!.frequency - 440)).toBeLessThan(2.5);
    expect(Math.round(a4!.midi)).toBe(69);

    const c4 = detectPitchAutocorrelation(makeSine(261.63), sampleRate);
    expect(c4).not.toBeNull();
    expect(Math.abs(c4!.frequency - 261.63)).toBeLessThan(2.0);
    expect(Math.round(c4!.midi)).toBe(60);

    const silence = new Float32Array(2048);
    expect(detectPitchAutocorrelation(silence, sampleRate)).toBeNull();
  });
});

describe('Pitch Accuracy Scoring, Combo Multiplier & S/A/B/C Grade Tiers', () => {
  it('classifies perfect, good, ok, miss, and octave-matched vocals accurately', () => {
    expect(evaluatePitchSample(67.2, 67).judgement).toBe('perfect');
    expect(evaluatePitchSample(55.1, 67).judgement).toBe('perfect'); // clean octave below
    expect(evaluatePitchSample(68.1, 67).judgement).toBe('good');
    expect(evaluatePitchSample(68.9, 67).judgement).toBe('ok');
    expect(evaluatePitchSample(73, 67).judgement).toBe('miss'); // tritone off
    expect(evaluatePitchSample(null, 67).judgement).toBe('miss');
  });

  it('computes combo multipliers and S/A/B/C vocal score tiers cleanly', () => {
    expect(computeComboMultiplier(0)).toBe(1);
    expect(computeComboMultiplier(5)).toBe(2);
    expect(computeComboMultiplier(15)).toBe(3);
    expect(computeComboMultiplier(30)).toBe(4);

    expect(computeVocalGrade(95)).toBe('S');
    expect(computeVocalGrade(82)).toBe('A');
    expect(computeVocalGrade(60)).toBe('B');
    expect(computeVocalGrade(40)).toBe('C');

    // Run a streak of 8 perfect hits followed by 1 miss -> 89% -> A rank, maxCombo 8
    let state = createEmptyScoreState();
    for (let i = 0; i < 8; i += 1) {
      state = applyPitchSampleToScore(state, evaluatePitchSample(67, 67));
    }
    state = applyPitchSampleToScore(state, evaluatePitchSample(73, 67));

    const summary = finalizeVocalScore(state);
    expect(summary.maxCombo).toBe(8);
    expect(summary.perfectCount).toBe(8);
    expect(summary.missCount).toBe(1);
    expect(summary.accuracyPct).toBe(89);
    expect(summary.grade).toBe('A');
    expect(summary.score).toBeGreaterThan(1000);
  });
});
