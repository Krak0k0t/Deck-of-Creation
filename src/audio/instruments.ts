/** Small WebAudio voices. Each call schedules short-lived nodes that free themselves. */
export const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export interface Voices {
  ctx: AudioContext;
  /** Dry output and reverb send for this layer. */
  out: AudioNode;
  wet: AudioNode;
  noise: AudioBuffer;
}

export function createNoiseBuffer(ctx: AudioContext, seconds = 2) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function envelope(ctx: AudioContext, time: number, attack: number, peak: number, release: number, hold = 0) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(peak, time + attack);
  gain.gain.setValueAtTime(peak, time + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + attack + hold + release);
  return gain;
}

function route(v: Voices, node: AudioNode, wet = 0.3) {
  node.connect(v.out);
  if (wet > 0) {
    const send = v.ctx.createGain();
    send.gain.value = wet;
    node.connect(send).connect(v.wet);
  }
}

function osc(v: Voices, type: OscillatorType, hz: number, time: number, stop: number, detune = 0) {
  const node = v.ctx.createOscillator();
  node.type = type;
  node.frequency.setValueAtTime(hz, time);
  node.detune.value = detune;
  node.start(time);
  node.stop(stop);
  return node;
}

export function pad(v: Voices, time: number, notes: number[], duration: number, level = 0.05, cutoff = 1100) {
  const filter = v.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  filter.Q.value = 0.4;
  const attack = Math.min(1.4, duration * 0.3);
  const gain = envelope(v.ctx, time, attack, level, 1.6, Math.max(0, duration - attack - 0.6));
  filter.connect(gain);
  const stop = time + duration + 1.8;
  for (const note of notes) {
    osc(v, 'sawtooth', midiToHz(note), time, stop, -7).connect(filter);
    osc(v, 'triangle', midiToHz(note), time, stop, 6).connect(filter);
  }
  route(v, gain, 0.45);
}

export function pluck(v: Voices, time: number, note: number, level = 0.09) {
  const gain = envelope(v.ctx, time, 0.005, level, 1.4);
  osc(v, 'triangle', midiToHz(note), time, time + 1.5).connect(gain);
  const shimmer = envelope(v.ctx, time, 0.003, level * 0.35, 0.35);
  osc(v, 'sine', midiToHz(note + 12), time, time + 0.4).connect(shimmer);
  route(v, gain, 0.4);
  route(v, shimmer, 0.5);
}

export function bell(v: Voices, time: number, note: number, level = 0.05, length = 2.6) {
  const hz = midiToHz(note);
  const carrier = osc(v, 'sine', hz, time, time + length + 0.1);
  const modulator = osc(v, 'sine', hz * 3.51, time, time + length + 0.1);
  const depth = v.ctx.createGain();
  depth.gain.setValueAtTime(hz * 1.6, time);
  depth.gain.exponentialRampToValueAtTime(1, time + length * 0.6);
  modulator.connect(depth).connect(carrier.frequency);
  const gain = envelope(v.ctx, time, 0.004, level, length);
  carrier.connect(gain);
  route(v, gain, 0.6);
}

export function flute(v: Voices, time: number, note: number, duration: number, level = 0.045) {
  const hz = midiToHz(note);
  const stop = time + duration + 0.5;
  const tone = osc(v, 'sine', hz, time, stop);
  const breath = osc(v, 'triangle', hz * 2, time, stop);
  const vibrato = osc(v, 'sine', 5.2, time, stop);
  const depth = v.ctx.createGain();
  depth.gain.value = hz * 0.006;
  vibrato.connect(depth).connect(tone.frequency);
  const gain = envelope(v.ctx, time, 0.18, level, 0.4, Math.max(0, duration - 0.3));
  const soft = v.ctx.createGain();
  soft.gain.value = 0.12;
  breath.connect(soft).connect(gain);
  tone.connect(gain);
  route(v, gain, 0.55);
}

export function bass(v: Voices, time: number, note: number, duration: number, level = 0.12) {
  const gain = envelope(v.ctx, time, 0.05, level, duration * 0.8, duration * 0.2);
  osc(v, 'sine', midiToHz(note), time, time + duration + 0.2).connect(gain);
  osc(v, 'triangle', midiToHz(note + 12), time, time + duration + 0.2).connect(gain);
  route(v, gain, 0.12);
}

export function strings(v: Voices, time: number, note: number, duration: number, level = 0.035) {
  const filter = v.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1900;
  const gain = envelope(v.ctx, time, 0.02, level, duration);
  filter.connect(gain);
  osc(v, 'sawtooth', midiToHz(note), time, time + duration + 0.1, -9).connect(filter);
  osc(v, 'sawtooth', midiToHz(note), time, time + duration + 0.1, 9).connect(filter);
  route(v, gain, 0.25);
}

export function drum(v: Voices, time: number, from: number, to: number, level = 0.25, length = 0.35) {
  const node = osc(v, 'sine', from, time, time + length + 0.05);
  node.frequency.exponentialRampToValueAtTime(to, time + length * 0.7);
  const gain = envelope(v.ctx, time, 0.003, level, length);
  node.connect(gain);
  route(v, gain, 0.2);
}

export function noiseHit(
  v: Voices,
  time: number,
  frequency: number,
  level: number,
  length: number,
  type: BiquadFilterType = 'bandpass',
  wet = 0.2,
) {
  const source = v.ctx.createBufferSource();
  source.buffer = v.noise;
  const filter = v.ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = 1.1;
  const gain = envelope(v.ctx, time, 0.002, level, length);
  source.connect(filter).connect(gain);
  source.start(time, Math.random() * 1.2, length + 0.05);
  route(v, gain, wet);
}
