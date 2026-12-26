/** Four generative music themes scheduled on a 16th-note grid. */
import { bass, bell, drum, flute, noiseHit, pad, pluck, strings, type Voices } from './instruments';

export type ThemeId = 'menu' | 'explore' | 'flight' | 'battle';
export const THEME_IDS: readonly ThemeId[] = ['menu', 'explore', 'flight', 'battle'];

export interface Theme {
  bpm: number;
  /** `step` counts 16th notes from the start of the theme. */
  play(voices: Voices, step: number, time: number, sixteenth: number): void;
}

const bar = (step: number) => Math.floor(step / 16);
const pick = <T>(items: T[], seed: number) => items[Math.abs(Math.floor(Math.sin(seed * 127.1) * 43758.5)) % items.length]!;

/** D minor, slow and stately: pads, harp arpeggios and distant bells. */
const menu: Theme = {
  bpm: 60,
  play(v, step, time, s) {
    const chords = [
      [50, 57, 62, 65],
      [46, 53, 58, 62],
      [53, 57, 60, 65],
      [48, 55, 60, 64],
    ];
    const chord = chords[Math.floor(bar(step) / 2) % chords.length]!;
    if (step % 32 === 0) {
      pad(v, time, chord, s * 32, 0.035, 900);
      bass(v, time, chord[0]! - 12, s * 24, 0.09);
    }
    if (step % 4 === 0) {
      const arpeggio = [0, 1, 2, 3, 2, 1, 3, 2];
      pluck(v, time, chord[arpeggio[(step / 4) % 8]!]! + 12, 0.05);
    }
    if (step % 64 === 40) bell(v, time, pick([74, 77, 81, 69], step), 0.035);
    if (step % 64 === 52) bell(v, time, pick([72, 76, 74, 70], step), 0.025);
  },
};

/** A minor wandering: airy pad, a sparse flute motif and glints. */
const explore: Theme = {
  bpm: 72,
  play(v, step, time, s) {
    const chords = [
      [57, 60, 64],
      [55, 59, 62],
      [53, 57, 60],
      [52, 55, 59],
    ];
    const chord = chords[Math.floor(bar(step) / 2) % chords.length]!;
    if (step % 32 === 0) {
      pad(v, time, chord, s * 32, 0.028, 1300);
      bass(v, time, chord[0]! - 24, s * 16, 0.07);
    }
    const scale = [69, 72, 74, 76, 79, 81];
    if (bar(step) % 4 >= 1 && step % 8 === 4 && Math.sin(step * 3.7) > -0.2) {
      flute(v, time, pick(scale, step), s * pick([4, 6, 10], step + 1), 0.035);
    }
    if (step % 16 === 10) pluck(v, time, pick(chord, step) + 12, 0.035);
    if (step % 48 === 30) bell(v, time, pick(scale, step + 7) + 12, 0.014);
  },
};

/** E mixolydian, airy and quick: running arpeggios over a light pulse. */
const flight: Theme = {
  bpm: 108,
  play(v, step, time, s) {
    const chords = [
      [52, 56, 59, 64],
      [50, 54, 57, 62],
      [45, 52, 57, 61],
      [52, 56, 59, 64],
    ];
    const chord = chords[bar(step) % chords.length]!;
    if (step % 16 === 0) {
      pad(v, time, chord, s * 16, 0.028, 1600);
      bass(v, time, chord[0]! - 12, s * 8, 0.08);
    }
    if (step % 2 === 0) pluck(v, time, chord[(step / 2) % 4]! + 12 + (step % 8 === 6 ? 12 : 0), 0.04);
    if (step % 8 === 4) noiseHit(v, time, 6000, 0.03, 0.08, 'highpass');
    if (step % 32 === 16) flute(v, time, pick([76, 78, 80, 83], step), s * 12, 0.03);
  },
};

/** D phrygian war drums with a string ostinato and low brass. */
const battle: Theme = {
  bpm: 96,
  play(v, step, time, s) {
    const roots = [38, 39, 38, 36];
    const root = roots[bar(step) % roots.length]!;
    const inBar = step % 16;
    if ([0, 6, 10].includes(inBar)) drum(v, time, 130, 45, 0.3, 0.45);
    if ([4, 12].includes(inBar)) {
      drum(v, time, 190, 90, 0.14, 0.25);
      noiseHit(v, time, 1800, 0.08, 0.12);
    }
    if (inBar >= 14 && bar(step) % 2 === 1) drum(v, time, 160, 70, 0.12, 0.2);
    const ostinato = [0, 0, 7, 0, 0, 8, 7, 0];
    if (step % 2 === 0) strings(v, time, root + 24 + ostinato[(step / 2) % 8]!, s * 1.6, 0.022);
    if (inBar === 0) {
      bass(v, time, root, s * 14, 0.1);
      if (bar(step) % 2 === 0) pad(v, time, [root + 12, root + 19, root + 24], s * 20, 0.03, 700);
    }
  },
};

export const THEMES: Record<ThemeId, Theme> = { menu, explore, flight, battle };
