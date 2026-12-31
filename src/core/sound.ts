/** Proste dźwięki generowane w kodzie (WebAudio), bez plików. */
import { getPrefs } from './profile';
import { load, save } from './storage';

export type Sound = 'tick' | 'good' | 'bad' | 'boom' | 'turn' | 'kick' | 'whistle' | 'card' | 'coin';
const KEY = 'pyknijmy_muted';

let audio: AudioContext | null = null;
let muted = load(KEY) === '1';

// Przeglądarki pozwalają włączyć dźwięk dopiero po geście użytkownika.
const unlock = () => {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    /* brak WebAudio */
  }
};
document.addEventListener('pointerdown', unlock);
document.addEventListener('keydown', unlock);

export const isMuted = (): boolean => muted;
export function toggleMuted(): boolean {
  muted = !muted;
  save(KEY, muted ? '1' : '0');
  return muted;
}

/** Wspólne wyjście z głośnością z ustawień. */
function output(): AudioNode {
  const gain = audio!.createGain();
  gain.gain.value = [0, 0.4, 1, 1.8][getPrefs().volume];
  gain.connect(audio!.destination);
  return gain;
}

function tone(freq: number, at: number, length: number, type: OscillatorType = 'sine', volume = 0.15, to = freq): void {
  const ctx = audio!;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + at;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + length);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  osc.connect(gain).connect(output());
  osc.start(start);
  osc.stop(start + length);
}

function noise(length: number, volume: number): void {
  const ctx = audio!;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  gain.gain.value = volume;
  source.buffer = buffer;
  source.connect(filter).connect(gain).connect(output());
  source.start();
}

export function play(sound: Sound): void {
  if (muted || !getPrefs().volume || !audio || audio.state !== 'running') return;
  if (sound === 'tick') tone(1100, 0, 0.04, 'square', 0.05);
  else if (sound === 'kick') {
    noise(0.08, 0.35);
    tone(180, 0, 0.09, 'sine', 0.3, 60);
  } else if (sound === 'whistle') [0, 0.16].forEach((at) => tone(2300, at, 0.13, 'square', 0.05, 2150));
  else if (sound === 'card') noise(0.11, 0.18);
  else if (sound === 'coin') [988, 1319].forEach((f, i) => tone(f, i * 0.07, 0.14, 'square', 0.05));
  else if (sound === 'good') [660, 880].forEach((f, i) => tone(f, i * 0.09, 0.15));
  else if (sound === 'bad') tone(220, 0, 0.25, 'sawtooth', 0.1, 110);
  else if (sound === 'boom') {
    noise(0.7, 0.5);
    tone(130, 0, 0.6, 'sine', 0.4, 35);
  } else [523, 659, 784].forEach((f, i) => tone(f, i * 0.08, 0.12, 'triangle'));
}
