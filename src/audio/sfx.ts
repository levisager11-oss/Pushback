// Sound: recorded effects, music and radio voices from the game's audio folder, with small synthesised
// sounds for the interface (and as a stand-in when a recording is missing or still loading).

let ac: AudioContext | null = null;
let master: GainNode | null = null;
let gSfx: GainNode | null = null;
let gMusic: GainNode | null = null;
let gVoice: GainNode | null = null;
let voiceIn: AudioNode | null = null;
let on = true;
let vol = { music: 0.6, sfx: 0.8, voice: 0.8 };

const FILES = {
  sfx: ["takeoff", "landing", "ontime", "late", "diverted", "win", "lose", "arrive", "fault", "ready", "spray", "ferry", "gust", "plough"],
  music: ["menu", "calm", "busy"],
  voice: ["arrive1", "arrive2", "arrive3", "cleared1", "cleared2", "ready1", "ready2", "ready3", "push1", "push2", "takeoff1", "takeoff2", "late1", "late2", "diverted1", "holdfull1", "fault1", "vip1", "med1", "gust1", "snow1", "plough1"],
} as const;

const buffers = new Map<string, AudioBuffer>();
const loading = new Set<string>();

function load(kind: string, name: string): void {
  const key = `${kind}/${name}`;
  if (!ac || buffers.has(key) || loading.has(key)) return;
  loading.add(key);
  fetch(`./audio/${kind}-${name}.mp3`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((b) => ac!.decodeAudioData(b))
    .then((buf) => {
      buffers.set(key, buf);
      if (kind === "music" && name === wanted) startMusic();
    })
    .catch(() => {
      // No recording: the synthesised stand-in is used.
    });
}

function apply(): void {
  if (!ac || !master) return;
  master.gain.setTargetAtTime(on ? 1 : 0, ac.currentTime, 0.03);
  gSfx!.gain.setTargetAtTime(vol.sfx * 0.6, ac.currentTime, 0.03);
  gMusic!.gain.setTargetAtTime(vol.music * 0.34, ac.currentTime, 0.2);
  gVoice!.gain.setTargetAtTime(vol.voice * 0.9, ac.currentTime, 0.03);
}

export function setSound(enabled: boolean): void {
  on = enabled;
  apply();
  wakeAudio();
}

/**
 * The sound runs only while it can be heard: with the sound off, or the page hidden (another app or
 * tab), it is suspended, which saves battery. Music carries on where it stopped.
 */
function wakeAudio(): void {
  if (!ac) return;
  const want = on && !document.hidden;
  if (want && ac.state === "suspended") void ac.resume().catch(() => {});
  else if (!want && ac.state === "running")
    // Let the fade to silence finish first.
    setTimeout(() => {
      if (ac?.state === "running" && !(on && !document.hidden)) void ac.suspend().catch(() => {});
    }, 150);
}

document.addEventListener("visibilitychange", wakeAudio);

export function setVolumes(v: { music: number; sfx: number; voice: number }): void {
  vol = { music: v.music, sfx: v.sfx, voice: v.voice };
  apply();
}

/** Browsers only allow sound after the player has touched the page. */
export function unlockAudio(): void {
  if (!ac) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ac = new Ctor();
    master = ac.createGain();
    master.connect(ac.destination);
    gSfx = ac.createGain();
    gMusic = ac.createGain();
    gVoice = ac.createGain();
    gSfx.connect(master);
    gMusic.connect(master);
    // Voices go through a narrow band and a little grit, so they sound like a cockpit radio.
    const band = ac.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 1700;
    band.Q.value = 0.9;
    const grit = ac.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 2.600);
    }
    grit.curve = curve;
    band.connect(grit).connect(gVoice).connect(master);
    voiceIn = band;
    apply();
    for (const n of FILES.sfx) load("sfx", n);
    for (const n of FILES.voice) load("voice", n);
    load("music", wanted || "menu");
  }
  wakeAudio();
}

function playBuf(key: string, to: AudioNode, gain = 1, rate = 1): boolean {
  const buf = buffers.get(key);
  if (!ac || !buf || !on) return false;
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(g).connect(to);
  src.start();
  return true;
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = "sine", v = 0.25, slideTo?: number): void {
  if (!ac || !gSfx || !on) return;
  const t = ac.currentTime + at;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(v, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(gSfx);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(at: number, dur: number, from: number, to: number, v = 0.2): void {
  if (!ac || !gSfx || !on) return;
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
  g.gain.linearRampToValueAtTime(v, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(gSfx);
  src.start(t);
}

/** Play a recording, or the stand-in if it isn't there. */
const rec = (name: string, gain: number, fallback: () => void) => () => {
  if (!playBuf(`sfx/${name}`, gSfx!, gain)) fallback();
};

export const sfx = {
  tap: () => tone(520, 0, 0.06, "triangle", 0.12),
  select: () => tone(660, 0, 0.07, "triangle", 0.14),
  order: () => {
    tone(440, 0, 0.07, "triangle", 0.16);
    tone(660, 0.06, 0.09, "triangle", 0.16);
  },
  deny: () => tone(180, 0, 0.12, "square", 0.07),
  buy: () => [660, 880, 1320].forEach((f, i) => tone(f, i * 0.06, 0.16, "triangle", 0.18)),
  jobDone: () => tone(740, 0, 0.09, "sine", 0.1),
  pause: () => tone(392, 0, 0.1, "sine", 0.14, 294),
  resume: () => tone(294, 0, 0.1, "sine", 0.14, 392),
  star: (i: number) => tone([659, 784, 1047][i] ?? 1047, 0, 0.35, "triangle", 0.22),
  warn: () => {
    tone(880, 0, 0.09, "square", 0.07);
    tone(880, 0.16, 0.09, "square", 0.07);
  },
  arrive: rec("arrive", 0.7, () => {
    tone(784, 0, 0.16, "sine", 0.16);
    tone(988, 0.14, 0.22, "sine", 0.16);
  }),
  ready: rec("ready", 0.7, () => {
    tone(880, 0, 0.1, "sine", 0.18);
    tone(1175, 0.09, 0.2, "sine", 0.18);
  }),
  onTime: rec("ontime", 0.8, () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.2, "triangle", 0.18))),
  late: rec("late", 0.8, () => {
    tone(330, 0, 0.2, "sawtooth", 0.09, 220);
    tone(247, 0.16, 0.3, "sawtooth", 0.09, 165);
  }),
  diverted: rec("diverted", 0.8, () => tone(300, 0, 0.5, "sawtooth", 0.1, 120)),
  fault: rec("fault", 0.7, () => {
    tone(600, 0, 0.1, "square", 0.08);
    tone(450, 0.14, 0.16, "square", 0.08);
  }),
  // Planes come and go all the time, so these two stay soft and in the background.
  takeoff: rec("takeoff", 0.4, () => noise(0, 1.600, 300, 1400, 0.06)),
  landed: rec("landing", 0.4, () => noise(0, 0.8, 1200, 300, 0.05)),
  spray: rec("spray", 0.5, () => noise(0, 0.8, 3000, 5000, 0.06)),
  ferry: rec("ferry", 0.55, () => [0, 0.55].forEach((at) => tone(196, at, 0.42, "sawtooth", 0.07))),
  gust: rec("gust", 0.5, () => noise(0, 2.400, 300, 1500, 0.07)),
  plough: rec("plough", 0.5, () => noise(0, 1.800, 700, 250, 0.08)),
  win: rec("win", 0.9, () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.09, 0.3, "triangle", 0.18))),
  lose: rec("lose", 0.9, () => [392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.16, 0.36, "sawtooth", 0.09))),
};

// ----- Music: one track at a time, cross-faded -------------------------------------------------

let wanted = "";
let current: { name: string; src: AudioBufferSourceNode; gain: GainNode } | null = null;

function startMusic(): void {
  if (!ac || !gMusic) return;
  if (current?.name === wanted) return;
  const buf = buffers.get(`music/${wanted}`);
  const now = ac.currentTime;
  if (current) {
    const old = current;
    old.gain.gain.setTargetAtTime(0, now, 0.8);
    setTimeout(() => {
      try {
        old.src.stop();
      } catch {
        // Already stopped.
      }
    }, 4000);
    current = null;
  }
  if (!wanted) return;
  if (!buf) {
    load("music", wanted);
    return;
  }
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const g = ac.createGain();
  g.gain.setValueAtTime(0, now);
  g.gain.setTargetAtTime(1, now, 0.9);
  src.connect(g).connect(gMusic);
  src.start();
  current = { name: wanted, src, gain: g };
}

/** Which track should play: "menu", "calm", "busy", or "" for none. */
export function music(name: string): void {
  if (wanted === name) return;
  wanted = name;
  startMusic();
}

// ----- Radio --------------------------------------------------------------------------------------

let lastVoice = 0;

/** Say a radio line (one of its recordings, picked at random). Lines don't talk over each other. */
export function radio(line: string): void {
  if (!ac || !voiceIn || !on || vol.voice <= 0) return;
  const now = ac.currentTime;
  if (now - lastVoice < 2.200) return;
  const takes = FILES.voice.filter((v) => v.replace(/\d+$/, "") === line && buffers.has(`voice/${v}`));
  if (!takes.length) return;
  lastVoice = now;
  // A short squelch before the voice.
  noise(0, 0.07, 2500, 2500, 0.05);
  playBuf(`voice/${takes[Math.floor(Math.random() * takes.length)]}`, voiceIn, 1);
}
