/* ---------- Sound: effects are made on the spot, music is two files ---------- */
const read = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private window */ } };
const sound = { fx: read('fbf-sound', 'on') !== 'off', music: read('fbf-music', 'on') !== 'off', ctx: null, tracks: {}, want: 'menu' };
function audio() {
  if (!sound.fx) return null;
  try { sound.ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (sound.ctx.state === 'suspended') sound.ctx.resume(); } catch { return null; }
  return sound.ctx;
}
function tone(type, from, to, dur, vol, wait = 0) {
  const c = audio(); if (!c) return;
  const t = c.currentTime + wait, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur);
}
function hiss(freq, dur, vol, wait = 0, q = 1, to = freq) {
  const c = audio(); if (!c) return;
  const n = Math.ceil(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 1.5;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + wait;
  s.buffer = buf; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.value = vol;
  s.connect(f).connect(g).connect(c.destination); s.start(t);
}
const fx = {
  tap: () => tone('triangle', 620, 760, 0.05, 0.12),
  back: () => tone('triangle', 420, 300, 0.07, 0.12),
  lock: () => { tone('triangle', 330, 660, 0.12, 0.18); hiss(2400, 0.06, 0.2); },
  step: () => hiss(300, 0.09, 0.45),
  swing: heavy => hiss(heavy ? 500 : 900, heavy ? 0.22 : 0.15, 0.4, 0, 1.2, heavy ? 1500 : 2600),
  hit: heavy => { hiss(heavy ? 650 : 1300, heavy ? 0.2 : 0.12, 1); tone('sine', heavy ? 150 : 200, 42, heavy ? 0.28 : 0.16, 0.7); },
  block: () => { tone('square', 540, 300, 0.09, 0.12); hiss(3000, 0.08, 0.4); },
  super: () => { hiss(500, 0.5, 1.1, 0, 0.7, 120); tone('sine', 170, 30, 0.6, 0.85); tone('sawtooth', 880, 220, 0.25, 0.1); hiss(5200, 0.2, 0.35, 0.02); },
  ko: () => { tone('sine', 120, 28, 0.9, 0.9); hiss(400, 0.7, 0.9, 0, 0.6, 90); },
  good: () => [523, 659, 784, 1047].forEach((n, i) => tone('triangle', n, n, 0.28, 0.2, 0.1 + i * 0.11)),
  bad: () => [330, 294, 247, 196].forEach((n, i) => tone('triangle', n, n * 0.98, 0.34, 0.18, 0.1 + i * 0.17)),
};
let started = false;
function music(name = sound.want) {
  sound.want = name;
  if (!started) return;
  for (const [k, a] of Object.entries(sound.tracks)) if (k !== name || !sound.music || document.hidden) a.pause();
  if (!sound.music || document.hidden) return;
  if (!sound.tracks[name]) { const a = new Audio(`audio/${name}.mp3`); a.loop = true; a.volume = name === 'fight' ? 0.4 : 0.45; sound.tracks[name] = a; }
  sound.tracks[name].play().catch(() => {});
}
addEventListener('pointerup', () => { if (!started) { started = true; audio(); music(); } });
addEventListener('keydown', () => { if (!started) { started = true; audio(); music(); } });
document.addEventListener('visibilitychange', () => music());
