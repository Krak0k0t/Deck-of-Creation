/**
 * All sound is synthesized live with WebAudio: nothing is downloaded or held
 * in memory as tracks, and the single-file build stays self-contained.
 */
import { bell, createNoiseBuffer, drum, noiseHit, pluck, strings, type Voices } from './instruments';
import { THEME_IDS, THEMES, type ThemeId } from './themes';

export const CROSSFADE_SECONDS = 2.5;
const LOOKAHEAD = 0.3;

export type SfxId =
  | 'click'
  | 'hover'
  | 'difficulty'
  | 'start'
  | 'slider'
  | 'jump'
  | 'land'
  | 'select'
  | 'turn'
  | 'error'
  | 'attack'
  | 'hit'
  | 'victory'
  | 'defeat'
  | 'summon'
  | 'spell'
  | 'heal'
  | 'sprout';

export interface Volumes {
  music: number;
  ambient: number;
  sfx: number;
}

interface Layer {
  theme: ThemeId;
  gain: GainNode;
  voices: Voices;
  step: number;
  next: number;
  stopAt: number | null;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private buses!: { music: GainNode; ambient: GainNode; sfx: GainNode; reverb: GainNode };
  private noise!: AudioBuffer;
  private layers: Layer[] = [];
  private timer: number | null = null;
  private volumes: Volumes = { music: 0.6, ambient: 0.55, sfx: 0.7 };
  private theme: ThemeId = 'menu';
  private context: ThemeId = 'menu';
  private playing = true;
  private water: GainNode | null = null;
  private fireLevel = 0;
  private nextCricket = 0;
  private nextOwl = 0;
  private lastSlider = 0;
  onChange: (() => void) | null = null;

  get unlocked() {
    return this.ctx?.state === 'running';
  }

  get currentTheme() {
    return this.theme;
  }

  get isPlaying() {
    return this.playing;
  }

  /** Must run inside a user gesture the first time (browser autoplay rules). */
  async unlock() {
    if (!this.ctx) this.build();
    if (this.ctx && this.ctx.state !== 'running') {
      try {
        await this.ctx.resume();
      } catch {
        return;
      }
    }
    this.onChange?.();
  }

  /** Silences everything while the tab is hidden and resumes on return. */
  setBackground(hidden: boolean) {
    const ctx = this.ctx;
    if (!ctx) return;
    if (hidden) void ctx.suspend();
    else void ctx.resume().then(() => this.onChange?.()).catch(() => undefined);
  }

  private build() {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    const ctx = new Context();
    this.ctx = ctx;
    this.noise = createNoiseBuffer(ctx, 3);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.ratio.value = 4;
    compressor.connect(ctx.destination);

    const reverb = ctx.createConvolver();
    const length = Math.floor(ctx.sampleRate * 2.4);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.6;
    }
    reverb.buffer = impulse;
    const reverbInput = ctx.createGain();
    reverbInput.gain.value = 0.55;
    reverbInput.connect(reverb).connect(compressor);

    const bus = (value: number) => {
      const gain = ctx.createGain();
      gain.gain.value = value;
      gain.connect(compressor);
      return gain;
    };
    this.buses = {
      music: bus(this.volumes.music),
      ambient: bus(this.volumes.ambient),
      sfx: bus(this.volumes.sfx),
      reverb: reverbInput,
    };
    this.startAmbient(ctx);
    this.nextCricket = ctx.currentTime + 0.5;
    this.nextOwl = ctx.currentTime + 7;
    if (this.playing) this.startLayer(this.theme, 1.5);
    this.timer = window.setInterval(() => this.schedule(), 60);
  }

  /* ----- music ----- */

  private voicesFor(out: AudioNode, ctx: AudioContext): Voices {
    const wet = ctx.createGain();
    wet.gain.value = 1;
    wet.connect(this.buses.reverb);
    return { ctx, out, wet, noise: this.noise };
  }

  private startLayer(theme: ThemeId, fade = CROSSFADE_SECONDS) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + fade);
    gain.connect(this.buses.music);
    this.layers.push({ theme, gain, voices: this.voicesFor(gain, ctx), step: 0, next: now + 0.05, stopAt: null });
  }

  private fadeOutLayers(fade = CROSSFADE_SECONDS) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const layer of this.layers) {
      if (layer.stopAt !== null) continue;
      layer.gain.gain.cancelScheduledValues(now);
      layer.gain.gain.setValueAtTime(layer.gain.gain.value, now);
      layer.gain.gain.linearRampToValueAtTime(0, now + fade);
      layer.voices.wet.disconnect();
      layer.stopAt = now + fade;
    }
  }

  private switchTo(theme: ThemeId) {
    if (theme === this.theme && this.layers.some((l) => l.stopAt === null)) return;
    this.theme = theme;
    if (this.playing) {
      this.fadeOutLayers();
      this.startLayer(theme);
    }
    this.onChange?.();
  }

  /** Music follows the game situation; only a change of situation overrides the player. */
  setContext(context: ThemeId) {
    if (context === this.context) return;
    this.context = context;
    this.switchTo(context);
  }

  nextTrack(direction: 1 | -1 = 1) {
    const index = THEME_IDS.indexOf(this.theme);
    this.switchTo(THEME_IDS[(index + direction + THEME_IDS.length) % THEME_IDS.length]!);
  }

  setPlaying(playing: boolean) {
    if (playing === this.playing) return;
    this.playing = playing;
    if (playing) this.startLayer(this.theme, 1);
    else this.fadeOutLayers(0.6);
    this.onChange?.();
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    this.layers = this.layers.filter((layer) => {
      if (layer.stopAt !== null && now > layer.stopAt) {
        layer.gain.disconnect();
        return false;
      }
      return true;
    });
    for (const layer of this.layers) {
      const theme = THEMES[layer.theme];
      const sixteenth = 60 / theme.bpm / 4;
      if (layer.next < now - 0.5) layer.next = now + 0.05;
      while (layer.next < now + LOOKAHEAD) {
        if (layer.stopAt === null || layer.next < layer.stopAt) theme.play(layer.voices, layer.step, layer.next, sixteenth);
        layer.step++;
        layer.next += sixteenth;
      }
    }
    this.scheduleAmbient(now);
  }

  /* ----- ambience: runs independently of the music player ----- */

  private loop(ctx: AudioContext, filters: BiquadFilterNode[], level: number) {
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = level;
    let node: AudioNode = source;
    for (const filter of filters) node = node.connect(filter);
    node.connect(gain).connect(this.buses.ambient);
    source.start(0, Math.random() * 2);
    return gain;
  }

  private filter(ctx: AudioContext, type: BiquadFilterType, hz: number, q = 0.7) {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    return node;
  }

  private startAmbient(ctx: AudioContext) {
    const windFilter = this.filter(ctx, 'bandpass', 320, 0.5);
    const wind = this.loop(ctx, [windFilter, this.filter(ctx, 'lowpass', 700)], 0.09);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const sweep = ctx.createGain();
    sweep.gain.value = 140;
    lfo.connect(sweep).connect(windFilter.frequency);
    const swell = ctx.createGain();
    swell.gain.value = 0.035;
    lfo.connect(swell).connect(wind.gain);
    lfo.start();
    this.water = this.loop(ctx, [this.filter(ctx, 'highpass', 500), this.filter(ctx, 'lowpass', 2400)], 0);
  }

  private scheduleAmbient(now: number) {
    const voices: Voices = { ctx: this.ctx!, out: this.buses.ambient, wet: this.buses.reverb, noise: this.noise };
    if (now + LOOKAHEAD > this.nextCricket) {
      const pan = this.ctx!.createStereoPanner();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      pan.connect(this.buses.ambient);
      const pitch = 4100 + Math.random() * 700;
      for (let i = 0; i < 3; i++) {
        const t = this.nextCricket + i * 0.055;
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.frequency.value = pitch;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.008, t + 0.008);
        gain.gain.linearRampToValueAtTime(0, t + 0.04);
        osc.connect(gain).connect(pan);
        osc.start(t);
        osc.stop(t + 0.05);
      }
      this.nextCricket += 0.45 + Math.random() * 1.3;
    }
    if (now + LOOKAHEAD > this.nextOwl) {
      for (const [offset, hz, length] of [
        [0, 392, 0.35],
        [0.55, 370, 0.7],
      ] as const) {
        const t = this.nextOwl + offset;
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.frequency.setValueAtTime(hz * 1.04, t);
        osc.frequency.linearRampToValueAtTime(hz, t + 0.12);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.022, t + 0.1);
        gain.gain.linearRampToValueAtTime(0, t + length);
        osc.connect(gain);
        gain.connect(this.buses.reverb);
        gain.connect(this.buses.ambient);
        osc.start(t);
        osc.stop(t + length + 0.05);
      }
      this.nextOwl += 16 + Math.random() * 24;
    }
    if (this.fireLevel > 0.02 && Math.random() < 0.35) {
      noiseHit(voices, now + Math.random() * 0.1, 1800 + Math.random() * 2500, 0.07 * this.fireLevel, 0.025, 'highpass', 0);
    }
  }

  /** Proximity (0..1) of the listener to running water and to open fires. */
  setEnvironment(water: number, fire: number) {
    this.fireLevel = fire;
    if (this.water && this.ctx) this.water.gain.setTargetAtTime(0.05 * water, this.ctx.currentTime, 0.4);
  }

  /* ----- effects ----- */

  setVolumes(volumes: Volumes) {
    this.volumes = { ...volumes };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.buses.music.gain.setTargetAtTime(volumes.music, t, 0.05);
    this.buses.ambient.gain.setTargetAtTime(volumes.ambient, t, 0.05);
    this.buses.sfx.gain.setTargetAtTime(volumes.sfx, t, 0.05);
  }

  sfx(id: SfxId, variant = 0) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const v: Voices = { ctx, out: this.buses.sfx, wet: this.buses.reverb, noise: this.noise };
    const t = ctx.currentTime + 0.005;
    switch (id) {
      case 'click':
        noiseHit(v, t, 1900, 0.18, 0.04);
        drum(v, t, 240, 120, 0.16, 0.09);
        break;
      case 'hover':
        noiseHit(v, t, 4200, 0.025, 0.025, 'highpass', 0);
        break;
      case 'difficulty':
        bell(v, t, [72, 76, 67, 61][variant] ?? 72, 0.07, 1.4);
        drum(v, t, 180, 110, 0.08, 0.12);
        break;
      case 'start':
        for (const [note, level] of [
          [33, 0.22],
          [45, 0.1],
          [52, 0.06],
        ] as const) {
          bell(v, t, note, level, 4);
        }
        drum(v, t, 90, 40, 0.3, 1.2);
        noiseHit(v, t, 300, 0.09, 1.4, 'lowpass', 0.8);
        break;
      case 'slider':
        if (t - this.lastSlider < 0.07) return;
        this.lastSlider = t;
        noiseHit(v, t, 3200, 0.06, 0.06, 'bandpass', 0.05);
        break;
      case 'jump':
        noiseHit(v, t, 700, 0.14, 0.22);
        noiseHit(v, t + 0.04, 1500, 0.08, 0.18);
        break;
      case 'land':
        drum(v, t, 120, 50, 0.28, 0.22);
        noiseHit(v, t, 500, 0.12, 0.16, 'lowpass');
        break;
      case 'select':
        pluck(v, t, 74, 0.07);
        pluck(v, t + 0.07, 81, 0.05);
        break;
      case 'turn':
        strings(v, t, 50, 0.5, 0.06);
        strings(v, t + 0.32, 57, 0.9, 0.06);
        drum(v, t, 110, 55, 0.18, 0.5);
        break;
      case 'attack':
        noiseHit(v, t, 1400, 0.16, 0.18, 'bandpass', 0.03);
        drum(v, t, 165, 65, 0.2, 0.14);
        break;
      case 'hit':
        drum(v, t, 130, 44, 0.28, 0.2);
        noiseHit(v, t, 850, 0.15, 0.12, 'lowpass');
        break;
      case 'victory':
        for (const [offset, note, level] of [
          [0, 50, 0.14],
          [0.16, 57, 0.12],
          [0.34, 62, 0.14],
          [0.52, 66, 0.1],
        ] as const) {
          bell(v, t + offset, note, level, 2.8);
        }
        strings(v, t + 0.12, 50, 1.8, 0.07);
        break;
      case 'defeat':
        for (const [offset, note, level] of [
          [0, 45, 0.14],
          [0.24, 43, 0.12],
          [0.5, 40, 0.14],
        ] as const) {
          bell(v, t + offset, note, level, 3.2);
        }
        drum(v, t, 90, 36, 0.26, 0.9);
        break;
      case 'error':
        drum(v, t, 140, 90, 0.16, 0.15);
        break;
      case 'summon':
        drum(v, t, 105, 42, 0.28, 0.55);
        bell(v, t + 0.05, 45, 0.12, 1.8);
        bell(v, t + 0.14, 52, 0.08, 1.4);
        break;
      case 'spell':
        noiseHit(v, t, 1200, 0.1, 0.35, 'bandpass', 0.06);
        pluck(v, t, 64, 0.09);
        pluck(v, t + 0.08, 71, 0.07);
        break;
      case 'heal':
        bell(v, t, 69, 0.09, 1.6);
        bell(v, t + 0.1, 76, 0.08, 1.8);
        strings(v, t + 0.05, 57, 0.85, 0.05);
        break;
      case 'sprout':
        pluck(v, t, 76, 0.08);
        bell(v, t + 0.08, 83, 0.06, 1.1);
        break;
    }
  }

  dispose() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    void this.ctx?.close();
    this.ctx = null;
    this.layers = [];
  }
}
