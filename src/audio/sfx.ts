// Small sounds made in the browser. These stand in until the recorded sounds are added.

let ac: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = true;

export function setSound(on: boolean): void {
  enabled = on;
  if (master && ac) master.gain.setTargetAtTime(on ? 0.5 : 0, ac.currentTime, 0.02);
}

/** Browsers only allow sound after the player has touched the page. */
export function unlockAudio(): void {
  if (!ac) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ac = new Ctor();
    master = ac.createGain();
    master.gain.value = enabled ? 0.5 : 0;
    master.connect(ac.destination);
  }
  if (ac.state === "suspended") void ac.resume();
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = "sine", vol = 0.25, slideTo?: number): void {
  if (!ac || !master || !enabled) return;
  const t = ac.currentTime + at;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(at: number, dur: number, from: number, to: number, vol = 0.2): void {
  if (!ac || !master || !enabled) return;
  const t = ac.currentTime + at;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = 0.9;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  tap: () => tone(520, 0, 0.06, "triangle", 0.12),
  select: () => tone(660, 0, 0.07, "triangle", 0.14),
  order: () => {
    tone(440, 0, 0.07, "triangle", 0.16);
    tone(660, 0.06, 0.09, "triangle", 0.16);
  },
  deny: () => tone(180, 0, 0.12, "square", 0.07),
  arrive: () => {
    tone(784, 0, 0.16, "sine", 0.16);
    tone(988, 0.14, 0.22, "sine", 0.16);
  },
  ready: () => {
    tone(880, 0, 0.1, "sine", 0.18);
    tone(1175, 0.09, 0.2, "sine", 0.18);
  },
  jobDone: () => tone(740, 0, 0.09, "sine", 0.1),
  onTime: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.2, "triangle", 0.18)),
  late: () => {
    tone(330, 0, 0.2, "sawtooth", 0.09, 220);
    tone(247, 0.16, 0.3, "sawtooth", 0.09, 165);
  },
  diverted: () => tone(300, 0, 0.5, "sawtooth", 0.1, 120),
  takeoff: () => noise(0, 2.200, 300, 2400, 0.14),
  landed: () => noise(0, 0.9, 1800, 300, 0.1),
  warn: () => {
    tone(880, 0, 0.09, "square", 0.07);
    tone(880, 0.16, 0.09, "square", 0.07);
  },
  pause: () => tone(392, 0, 0.1, "sine", 0.14, 294),
  resume: () => tone(294, 0, 0.1, "sine", 0.14, 392),
  star: (i: number) => tone([659, 784, 1047][i] ?? 1047, 0, 0.35, "triangle", 0.22),
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.09, 0.3, "triangle", 0.18)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.16, 0.36, "sawtooth", 0.09)),
};
