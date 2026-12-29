/* ---------- The arena: painted cards in a real perspective, drawn on one canvas ----------
   Units are centimetres. x = across, up = height, back = how far behind the fighters.      */
const ARENAS = {
  ruined: { name: 'Ruined Temple', cards: [
    ['sky', 0, 10000, -4460, 15000, 7500], ['far2', 0, 4500, -300, 8400, 2100], ['mid2', 0, 1400, -12, 2500, 1250], ['haze', 0, 1250, -420, 2600, 1300], 'floor',
    ['arch', -1420, 1300, -25, 900, 900], ['arch', 1420, 1300, -25, 900, 900, 1], ['firebowl', -520, 450, -4, 215, 215], ['firebowl', 520, 450, -4, 215, 215, 1], ['rocks', -640, 420, -6, 170, 170], ['rocks', 660, 420, -6, 170, 170, 1]] },
  redgate: { name: 'Red Gate Temple', cards: [
    ['sky', 0, 10000, -4460, 15000, 7500], ['far', 0, 4500, -560, 7700, 3850], ['mid', 0, 1400, -127, 3800, 1900], ['haze', 0, 1350, -470, 2800, 1400], 'floor',
    ['steps', 0, 1300, -5, 400, 200], ['gate', 0, 1200, -8, 530, 530], ['banner', -205, 1190, 105, 190, 190], ['banner', 205, 1190, 105, 190, 190, 1],
    ['tree', -760, 560, -10, 560, 560], ['tree', 860, 700, -10, 560, 560, 1], ['lantern', -490, 400, -5, 235, 235], ['lantern', 490, 400, -5, 235, 235]] },
};
const CAM_DIST = 900, CAM_UP = 110, SPRITE_CM = 178 / 560;
const pictures = {};
function picture(name) {
  if (!pictures[name]) { const im = new Image(); im.src = `img/${name}.webp`; pictures[name] = im; }
  return pictures[name];
}
const ready = im => im.complete && im.naturalWidth > 0;
const loaded = names => Promise.all(names.map(n => { const im = picture(n); return ready(im) ? 0 : new Promise(r => { im.addEventListener('load', r); im.addEventListener('error', r); }); }));
const arenaPictures = id => [...new Set(ARENAS[id].cards.filter(Array.isArray).map(c => 'st-' + c[0])), 'st-floor'];
const fighterPictures = id => Object.keys(FIGHTERS[id].poses).map(p => `${id}-${p}`);

const canvas = document.getElementById('stage'), pen = canvas.getContext('2d');
const view = { w: 0, h: 0, dpr: 1, feet: 0, scale: 2, x: 0 };
function sizeCanvas() {
  const w = innerWidth, h = innerHeight;
  view.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.6e6 / Math.max(1, w * h)));
  view.w = w; view.h = h;
  canvas.width = Math.round(w * view.dpr); canvas.height = Math.round(h * view.dpr);
}
/* A point in the arena to a point on the screen. */
function place(x, up, back = 0) {
  const k = view.scale * CAM_DIST / (CAM_DIST + back);
  const horizon = view.feet - CAM_UP * view.scale;
  return [view.w / 2 + (x - view.x) * k, horizon + (CAM_UP - up) * k, k];
}

let tiles = null;
function floorTiles() {
  const im = picture('st-floor');
  if (!tiles && ready(im)) tiles = [512, 256, 128].map(n => {
    const c = document.createElement('canvas'); c.width = n * 7; c.height = n;
    const p = c.getContext('2d'); for (let i = 0; i < 7; i++) p.drawImage(im, i * n, 0, n, n);
    return c;
  });
  return tiles;
}
function drawFloor() {
  const t = floorTiles(), horizon = view.feet - CAM_UP * view.scale, focal = view.scale * CAM_DIST;
  const top = Math.floor(horizon + CAM_UP * focal / (CAM_DIST + 1420));
  pen.fillStyle = '#2b2140'; pen.fillRect(0, top, view.w, view.h - top);
  if (t) for (let y = top, step; y < view.h; y += step) {
    step = y < view.feet ? 1.5 : 2.5;
    const depth = CAM_UP * focal / (y + step / 2 - horizon), wide = view.w * depth / focal;
    const map = t[depth > 1700 ? 2 : depth > 950 ? 1 : 0], n = map.height;
    const left = (((view.x - wide / 2) % 500) + 500) % 500, down = ((depth % 500) + 500) % 500;
    pen.drawImage(map, left / 500 * n, Math.min(n - 1, down / 500 * n), wide / 500 * n, 1, 0, y, view.w, step + 0.6);
  }
  const g = pen.createLinearGradient(0, top, 0, view.h);
  g.addColorStop(0, 'rgba(70,45,120,.62)'); g.addColorStop(0.3, 'rgba(40,24,72,.3)'); g.addColorStop(1, 'rgba(14,9,26,.72)');
  pen.fillStyle = g; pen.fillRect(0, top, view.w, view.h - top);
}
function drawCard([name, x, back, bottom, w, h, flip], time) {
  const im = picture('st-' + name);
  if (!ready(im)) return;
  let [px, py, k] = place(x, bottom, back);
  let pw = w * k, ph = h * k;
  if (name === 'sky') { // always reach the top edge of tall phone screens
    const horizon = view.feet - CAM_UP * view.scale, above = horizon - (py - ph);
    const grow = Math.max(1, (horizon + 8) / above, view.w / pw);
    py = horizon + (py - horizon) * grow; pw *= grow; ph *= grow;
    px -= Math.max(0, pw * 0.27 - view.w * 0.36); // keeps the moon in sight on narrow screens
  }
  if (px + pw / 2 < 0 || px - pw / 2 > view.w) return;
  pen.save(); pen.translate(px, py);
  if (flip) pen.scale(-1, 1);
  if (name === 'banner' && !calm) { pen.translate(0, -ph); pen.rotate(Math.sin(time / 1300 + x) * 0.012); pen.translate(0, ph); }
  pen.drawImage(im, -pw / 2, -ph, pw, ph);
  pen.restore();
  if (name === 'firebowl' || name === 'lantern') {
    const fire = name === 'firebowl', r = pw * (fire ? 0.75 : 0.6), cy = py - ph * (fire ? 0.84 : 0.62);
    const a = calm ? 0.22 : 0.2 + 0.06 * Math.sin(time / 140 + x) + 0.04 * Math.sin(time / 57 + x);
    const g = pen.createRadialGradient(px, cy, 0, px, cy, r);
    g.addColorStop(0, fire ? `rgba(210,120,255,${a * 1.6})` : `rgba(255,190,90,${a * 1.4})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    pen.save(); pen.globalCompositeOperation = 'lighter'; pen.fillStyle = g; pen.fillRect(px - r, cy - r, r * 2, r * 2); pen.restore();
  }
}
function drawArena(id, time) {
  pen.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  pen.fillStyle = '#191029'; pen.fillRect(0, 0, view.w, view.h);
  for (const card of ARENAS[id].cards) card === 'floor' ? drawFloor() : drawCard(card, time);
}

/* ---------- Fighters ---------- */
const scratch = document.createElement('canvas'), ink = scratch.getContext('2d');
/* o: {id, x, flip, pose, up, white, alpha, breathe, tilt, color} */
function drawFighter(o) {
  const size = FIGHTERS[o.id].poses[o.pose], im = picture(`${o.id}-${o.pose}`);
  const [px, py, k] = place(o.x, o.up || 0);
  const [ax, w, h] = size, s = k * SPRITE_CM, a = o.alpha ?? 1;
  if (a === 1) {
    pen.fillStyle = 'rgba(8,4,18,.5)'; pen.beginPath();
    pen.ellipse(px, view.feet + 3 * k, Math.min(w, 520) * s * 0.42, 9 * k, 0, 0, 7); pen.fill();
  }
  if (!ready(im)) return;
  pen.save(); pen.globalAlpha = a; pen.translate(px, py + 6 * k);
  if (o.flip) pen.scale(-1, 1);
  if (o.tilt) pen.rotate(o.tilt);
  pen.scale(s, s * (1 + (o.breathe || 0)));
  if (o.charged) { pen.shadowColor = o.color; pen.shadowBlur = 26 * view.dpr; }
  pen.drawImage(im, -ax, -h, w, h);
  pen.shadowBlur = 0;
  if (o.white > 0.02) {
    if (scratch.width < w || scratch.height < h) { scratch.width = 860; scratch.height = 620; }
    ink.globalCompositeOperation = 'source-over'; ink.clearRect(0, 0, scratch.width, scratch.height); ink.drawImage(im, 0, 0, w, h);
    ink.globalCompositeOperation = 'source-in'; ink.fillStyle = '#fff'; ink.fillRect(0, 0, w, h);
    pen.globalAlpha = a * Math.min(1, o.white); pen.drawImage(scratch, 0, 0, w, h, -ax, -h, w, h);
  }
  pen.restore();
}

/* ---------- Effects: the white effect pictures, tinted once per colour ---------- */
const tinted = {};
function tint(name, color) {
  const key = name + color, im = picture('fx-' + name);
  if (tinted[key] || !ready(im)) return tinted[key];
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const p = c.getContext('2d'); p.drawImage(im, 0, 0); p.globalCompositeOperation = 'source-in'; p.fillStyle = color; p.fillRect(0, 0, c.width, c.height);
  return tinted[key] = c;
}
let effects = [], sparks = [], labels = [];
const addEffect = (name, color, x, up, size, ms, o = {}) => effects.push({ name, color, x, up, size, ms, age: 0, turn: 0, flip: false, grow: 0.5, ...o });
function addSparks(color, x, up, n, dir = 0) {
  if (calm) return;
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, v = 120 + Math.random() * 380; sparks.push({ color, x, up, vx: Math.cos(a) * v + dir * 170, vu: Math.sin(a) * v + 90, age: 0, ms: 260 + Math.random() * 320 }); }
}
const addLabel = (text, color, x, up, size, ms = 1000) => labels.push({ text, color, x, up, size, ms, age: 0 });
function drawEffects(dt) {
  pen.save(); pen.globalCompositeOperation = 'lighter';
  effects = effects.filter(e => (e.age += dt) < e.ms);
  for (const e of effects) {
    const t = e.age / e.ms, im = tint(e.name, e.color), [px, py, k] = place(e.x, e.up);
    if (!im) continue;
    const w = e.size * k * (1 - e.grow + e.grow * (1 - (1 - t) ** 3)), h = w * im.height / im.width;
    pen.save(); pen.translate(px, py); if (e.flip) pen.scale(-1, 1); pen.rotate(e.turn + (e.spin || 0) * t);
    pen.globalAlpha = 1 - t * t; pen.drawImage(im, -w / 2, -h / 2, w, h);
    if (e.core) { pen.globalAlpha = (1 - t) * 0.9; pen.drawImage(tint(e.name, '#ffffff'), -w * 0.3, -h * 0.3, w * 0.6, h * 0.6); }
    pen.restore();
  }
  sparks = sparks.filter(p => (p.age += dt) < p.ms);
  for (const p of sparks) {
    const s = dt / 1000; p.x += p.vx * s; p.up += p.vu * s; p.vu -= 900 * s; p.vx *= 0.96;
    const [x, y, k] = place(p.x, p.up); pen.strokeStyle = p.color; pen.globalAlpha = 1 - p.age / p.ms; pen.lineWidth = 1.7 * k;
    pen.beginPath(); pen.moveTo(x, y); pen.lineTo(x - p.vx * 0.022 * k, y + p.vu * 0.022 * k); pen.stroke();
  }
  pen.restore();
  labels = labels.filter(l => (l.age += dt) < l.ms);
  pen.textAlign = 'center'; pen.lineJoin = 'round';
  for (const l of labels) {
    const t = l.age / l.ms, pop = calm ? 1 : Math.min(1, l.age / 90) * (1 + 0.35 * Math.max(0, 1 - l.age / 200));
    const [x, y] = place(l.x, l.up); pen.globalAlpha = Math.min(1, (1 - t) * 3);
    let size = l.size * pop; pen.font = `800 ${size}px Cinzel, Georgia, serif`;
    const half = pen.measureText(l.text).width / 2 + 10, lx = Math.max(half, Math.min(view.w - half, x));
    const ly = Math.max(top0 + size, y - (calm ? 0 : 22 * t));
    pen.lineWidth = size * 0.2; pen.strokeStyle = '#120a22'; pen.strokeText(l.text, lx, ly); pen.fillStyle = l.color; pen.fillText(l.text, lx, ly);
  }
  pen.globalAlpha = 1;
}
let top0 = 70; // labels stay below the health bars
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
