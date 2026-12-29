{
const $ = id => document.getElementById(id);
const IDS = Object.keys(FIGHTERS), LEFT_COLOR = '#4aa8ff';
const cm = side => (g.f[side].x - 4) * 55 + (side ? 22.5 : -22.5);
const wait = ms => new Promise(r => setTimeout(r, ms));

/* g is everything about the fight on screen. It is plain data, so a page update can put it back. */
let g = null, screen = 'title', turnId = 0;
let act = null;           // the beat being played, for drawing
let look = { ends: 0 };   // win and knockout poses

/* ---------- Names and words ---------- */
const foeName = run => run.floor === FLOORS.length - 1 ? 'Kuroshin' : run.elite ? 'Void Elite' : 'Void Echo';
const nameOf = i => g.names[i];
const icon = (k, size = '') => `<img class="ico ${size}" src="img/move-${k}.webp" alt="">`;
const moveText = (k, dmg, reach) => {
  const m = MOVES[k], parts = [];
  if (m.reach) parts.push(`${dmg} damage, reach ${reach}`);
  parts.push(`super counter against ${MOVES[m.superOn].name}`);
  return `${m.name}: ${parts.join(', ')}`;
};
function explain(r) {
  const [a, b] = r.keys.map(k => MOVES[k].name), n = [nameOf(0), nameOf(1)], nm = [a, b], out = [];
  for (const i of [0, 1]) if (r.sup[i]) return [`Super counter! ${nm[i]} beats ${nm[1 - i]}.`, `${n[i]} does ${r.dmg[i]} damage.`];
  if (r.dmg[0] && r.dmg[1]) return [r.keys[0] === r.keys[1] ? `Clash! Both use ${a}.` : `Trade! ${a} and ${b} both land.`, `${n[0]} does ${r.dmg[0]}, ${n[1]} does ${r.dmg[1]}.`];
  for (const i of [0, 1]) if (r.dmg[i]) return [r.res[1 - i] === 'stuffed' ? `${nm[i]} interrupts ${nm[1 - i]}.` : r.res[1 - i] === 'miss' ? `${nm[i]} goes under ${nm[1 - i]}.` : `${n[i]} lands a ${nm[i]}.`, `${r.dmg[i]} damage.`];
  for (const i of [0, 1]) if (r.plus[i]) return [`${nm[i]} stops ${nm[1 - i]}.`, `${n[i]} hits harder on the next beat.`];
  for (const i of [0, 1]) if (r.res[i] === 'far') out.push(`${n[i]}'s ${nm[i]} is out of reach.`);
  return out.length ? [out[0], out[1] || ''] : [`${a} meets ${b}.`, 'Nobody is hurt.'];
}

/* ---------- Drawing loop ---------- */
const ease = t => t < 0 ? 0 : t > 1 ? 1 : 1 - (1 - t) ** 3;
const HIT_AT = 430, BEAT_MS = 1180;
let last = 0, cam = { x: 0, scale: 2, ready: false }, shake = 0, dim = 0;
function strikeTip(id, k) { const [ax, w] = FIGHTERS[id].poses[k]; return (w - ax) * SPRITE_CM; }

function poseOf(side, now) {
  const id = g.ids[side], o = { id, x: cm(side), flip: side === 1, pose: 'idle', breathe: calm ? 0 : Math.sin(now / 420 + side * 2) * 0.008, color: FIGHTERS[id].color, charged: g.f[side].charged };
  const dir = side ? -1 : 1;
  if (!act) {
    if (look.over) {
      if (g.f[side].hp <= 0) { o.pose = 'ko'; o.breathe = 0; o.charged = false; }
      else if (now > look.ends) o.pose = 'win';
    }
    return o;
  }
  const r = act.r, t = act.age, k = r.keys[side], m = MOVES[k], apart = act.x[1].to - act.x[0].to;
  const hurt = r.dmg[1 - side] > 0, trade = r.dmg[0] && r.dmg[1];
  o.x = act.x[side].from + (act.x[side].to - act.x[side].from) * ease((t - 40) / 300);
  o.charged = act.charged[side];
  o.breathe = 0;
  let key = null, lunge = 0;
  if (m.reach) {
    if (t > 290) key = k;
    if (t <= 290) o.x -= dir * 9 * ease(t / 200);
    const land = r.res[side] !== 'far';
    const clash = r.keys[0] === r.keys[1] && land;
    lunge = clash ? apart / 2 - strikeTip(id, k) + 4 : land ? apart - strikeTip(id, k) - 4 : 14;
    lunge = Math.max(-34, Math.min(75, lunge));
  } else if (t < 1010) {
    key = t > 60 ? k : null;
    if (r.sup[side] && t > HIT_AT) { key = apart > 130 ? 'K' : 'J'; lunge = Math.max(-34, Math.min(75, apart - strikeTip(id, key) - 4)); }
  }
  if (t > 1010) key = null;
  if (key) o.pose = key;
  if (lunge && t > 290) o.x += dir * lunge * ease((t - 290) / 130) * (1 - ease((t - 950) / 220));
  if (hurt && t > HIT_AT + (trade ? 130 : 0) && t < 1080) {
    const s = (t - HIT_AT) / 650;
    o.pose = 'hit'; o.x = act.x[side].to - dir * (act.big ? 34 : 18) * Math.sin(Math.min(1, s) * Math.PI) * (act.big ? 1 : 0.9);
    o.white = calm ? 0 : Math.max(0, 0.95 - (t - HIT_AT) / 130);
  }
  if (g.f[side].hp <= 0 && t > HIT_AT + 330) {
    o.pose = 'ko'; o.x = act.x[side].to - dir * 40 * ease((t - HIT_AT - 330) / 300); o.up = Math.max(0, 40 * Math.sin(Math.min(1, (t - HIT_AT - 330) / 300) * Math.PI)); o.charged = false; look.fall = look.fall || {}; look.fall[side] = 40;
  }
  return o;
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!g || !['fight', 'over'].includes(screen)) return;
  let dt = Math.min(50, now - last);
  if (!act && !effects.length && !labels.length && dt < 30 && cam.ready && !cam.moving) return; // calm moments need fewer frames
  last = now;
  if (act) {
    if (act.freeze > 0) act.freeze -= dt;
    else act.age += dt * act.speed;
    if (!act.struck && act.age >= HIT_AT) { act.struck = true; strike(act); }
  }
  const panelTop = $('panel').getBoundingClientRect().top, hudEnd = $('hud').getBoundingClientRect().bottom;
  top0 = hudEnd + 4;
  view.feet = panelTop - Math.max(12, (panelTop - hudEnd) * 0.07);
  const left = act ? act.x[0].to : cm(0), right = act ? act.x[1].to : cm(1);
  const room = view.w < 600 ? 175 : 250;
  let scale = Math.min(view.w / (right - left + room), (panelTop - hudEnd) * 0.8 / 185);
  if (act && act.big && act.struck && !calm) scale *= 1.07;
  const target = { x: (left + right) / 2, scale }, pull = cam.ready ? 1 - Math.exp(-dt / 130) : 1;
  cam.moving = Math.abs(target.scale - cam.scale) > 0.004 || Math.abs(target.x - cam.x) > 0.5;
  cam.x += (target.x - cam.x) * pull; cam.scale += (target.scale - cam.scale) * pull; cam.ready = true;
  const jolt = shake > 0.3 ? shake : 0; shake *= Math.exp(-dt / 90);
  view.scale = cam.scale; view.x = cam.x + jolt * Math.sin(now / 13) * 0.6; view.feet += jolt * Math.cos(now / 17) * 0.6;
  drawArena(g.arena, now);
  dim += ((act && act.big && act.struck && act.age < 900 ? 0.5 : 0) - dim) * (1 - Math.exp(-dt / 60));
  if (dim > 0.01) { pen.fillStyle = `rgba(10,4,24,${dim})`; pen.fillRect(0, 0, view.w, view.h); }
  // where your plan will take you
  const both = [poseOf(0, now), poseOf(1, now)];
  let cue = null;
  if (!act && g.phase === 'plan' && g.plans[g.side].length) {
    const plan = g.plans[g.side], ghost = { id: g.ids[g.side], flip: g.side === 1, pose: 'idle', alpha: 0.35 };
    let x = plannedX();
    const beat = pv && previewBeat(now);
    if (!beat) pv = null;
    else { // the preview: your own fighter fades and a shadow acts out the moves
      const { n, age, ms } = beat, k = plan[n], foe = both[1 - g.side], dir = g.side ? -1 : 1;
      x = plannedX(n) + (plannedX(n + 1) - plannedX(n)) * ease(age / 240);
      if (age < ms * 0.85) ghost.pose = k;
      if (MOVES[k].reach) {
        const near = inReach(n), me = (x - 4) * 55 - dir * 22.5, apart = Math.abs(foe.x - me), tip = strikeTip(ghost.id, k);
        const lunge = near ? Math.max(-34, Math.min(75, apart - tip - 4)) : Math.max(-34, Math.min(14, apart - tip - 48)); // a miss stops clearly short
        x += dir * lunge / 55 * ease((age - 60) / (CONTACT - 60)) * (1 - ease((age - ms * 0.72) / 180));
        cue = { near, age, ms, x: near ? foe.x - dir * 6 : me + dir * (tip + lunge), up: tipHeight(ghost.id, k) };
        if (near && age > CONTACT && age < CONTACT + 300) { foe.charged = true; foe.color = GOLD; }
      }
      ghost.alpha = 0.85; both[g.side].alpha = 0.25;
    }
    ghost.x = (x - 4) * 55 + (g.side ? 22.5 : -22.5);
    if (pv || Math.abs(x - g.f[g.side].x) > 0.1) drawFighter(ghost);
  }
  if (!act && look.fall) for (const i of [0, 1]) if (both[i].pose === 'ko') both[i].x -= (i ? -1 : 1) * 40;
  const front = act ? (act.r.dmg[1] > act.r.dmg[0] ? 1 : 0) : g.f[0].hp <= 0 ? 0 : 1;
  drawFighter(both[1 - front]); drawFighter(both[front]);
  if (cue) drawCue(cue);
  drawEffects(dt);
}
addEventListener('resize', () => { sizeCanvas(); cam.ready = false; });

/* The moment of contact. */
const AT = { J: 128, K: 108, S: 14, T: 118 };
function strike(a) {
  const r = a.r, x = [a.x[0].to, a.x[1].to], color = i => FIGHTERS[g.ids[i]].color;
  const same = r.keys[0] === r.keys[1] && r.dmg[0] && r.dmg[1];
  a.freeze = calm ? 0 : a.big ? 210 : r.dmg[0] || r.dmg[1] ? 90 : 0;
  for (const i of [0, 1]) {
    const o = 1 - i, dir = i ? -1 : 1, k = r.keys[i], up = AT[r.sup[i] && !MOVES[k].reach ? 'J' : k] || 110;
    if (r.dmg[i]) {
      const px = same ? (x[0] + x[1]) / 2 + dir * -8 : x[o] - dir * 16;
      const heavy = r.dmg[i] >= 14;
      addEffect('hit_flash', color(i), px, up, r.sup[i] ? 230 : 135, r.sup[i] ? 520 : 330, { core: true, turn: Math.random() * 6 });
      if (r.sup[i]) addEffect('knockout_ring', color(i), px, up, 330, 620, { grow: 0.8 });
      if (k === 'T') addEffect('grab_swirl', color(i), px, up, 170, 480, { spin: dir * 3 });
      if (k === 'K' || k === 'S') addEffect('kick_trail', color(i), px - dir * 28, up, 130, 300, { flip: i === 1, turn: k === 'S' ? 1.1 : 0.2 });
      if (k === 'J') addEffect('punch_trail', color(i), px - dir * 45, up, 130, 260, { flip: i === 1 });
      addSparks(color(i), px, up, r.sup[i] ? 34 : 14, dir);
      addLabel(String(r.dmg[i]), r.sup[i] ? '#ffe27a' : '#ffffff', x[o] + dir * 42, r.sup[i] ? 138 : 158, big(r.sup[i] ? 66 : 44), 1050);
      r.sup[i] ? fx.super() : fx.hit(heavy);
    } else if (r.plus[i]) {
      addEffect('hit_flash', '#ffffff', x[i] + dir * 24, AT[r.keys[o]] || 100, 80, 220);
      addLabel(`Stopped`, '#d9e7ff', x[i], 184, big(26)); fx.block();
    } else if (r.res[i] === 'far' || r.res[i] === 'miss') addLabel(r.res[i] === 'far' ? 'Too far' : 'Missed', '#b9aed6', x[i] + dir * 20, 184, big(22), 800);
    else if (r.res[i] === 'stuffed' && !r.sup[o]) addLabel('Interrupted', '#b9aed6', x[i], 150, big(20), 800);
  }
  const winner = r.sup[0] ? 0 : r.sup[1] ? 1 : -1;
  if (winner >= 0) addLabel('Super counter', '#ffe27a', x[winner] - (winner ? -1 : 1) * 30, 222, big(32), 1150);
  else if (same) addLabel('Clash', '#ffffff', (x[0] + x[1]) / 2, 214, big(32), 900);
  if (!calm) shake = Math.max(...r.dmg) * 0.85;
  if (g.f[0].hp <= 0 || g.f[1].hp <= 0) { a.speed = calm ? 1 : 0.55; if (!calm) { a.freeze = 300; shake = 22; } fx.ko(); }
  a.done(); drawHud(); // health drops now
}
const big = n => Math.round(n * Math.max(0.72, Math.min(1.15, view.w / 900)));

/* ---------- Health bars and plan panel ---------- */
function drawHud(shown = g.f) {
  for (const i of [0, 1]) {
    const f = shown[i], part = 100 * f.hp / f.max;
    $('hp' + i).textContent = f.hp;
    $('bar' + i).style.width = $('ghost' + i).style.width = part + '%';
    // what your next hit gets on top: the power-up after a stop, and Momentum Snowball's hits in a row
    const s = g.f[i], mods = g.mods[i], streak = mods.streak * s.streak, plus = (s.charged ? BLOCK_BONUS + mods.blockBonus : 0) + streak;
    $('note' + i).textContent = s.charged ? `Power +${plus}` : streak ? `Streak +${plus}` : g.notes[i];
    $('note' + i).classList.toggle('lit', plus > 0);
  }
}
function setupHud() {
  for (const i of [0, 1]) {
    const c = FIGHTERS[g.ids[i]].color;
    $('face' + i).src = `img/face-${g.ids[i]}.webp`; $('face' + i).style.borderColor = c;
    $('name' + i).textContent = g.names[i]; $('bar' + i).style.background = c;
  }
  drawHud();
}
let pv = null; // the preview being played: { from: first move, start: time }
const preview = from => { pv = { from, start: performance.now() }; };
const CONTACT = 300, GOLD = '#ffd45e'; // ms into a previewed attack when the blow would land
function previewBeat(now) {
  let age = Math.max(0, now - pv.start);
  for (let n = pv.from; n < g.plans[g.side].length; n++) {
    const ms = (MOVES[g.plans[g.side][n]].reach ? 860 : 480) * (calm ? 1.4 : 1);
    if (age < ms) return { n, age, ms };
    age -= ms;
  }
  return null;
}
/* Would planned attack n reach the other fighter, if they stay where they are now? Never looks at their plan. */
function inReach(n) {
  const s = g.side, gap = Math.abs(plannedX(n + 1) - g.f[1 - s].x);
  return gap <= reachOf(g.plans[s][n], g.mods[s]) + TOL;
}
/* How high the fist or foot is, read once from the picture: the middle of its front edge. */
const tipUp = {};
function tipHeight(id, k) {
  const key = `${id}-${k}`, im = picture(key);
  if (tipUp[key] || !ready(im)) return tipUp[key] || AT[k];
  try {
    const c = document.createElement('canvas'), w = c.width = im.naturalWidth, h = c.height = im.naturalHeight, p = c.getContext('2d');
    p.drawImage(im, 0, 0);
    const px = p.getImageData(0, 0, w, h).data, solid = (x, y) => px[(y * w + x) * 4 + 3] > 128;
    let edge = w - 1, sum = 0, count = 0;
    find: for (; edge > 0; edge--) for (let y = 0; y < h; y++) if (solid(edge, y)) break find;
    for (let x = Math.max(0, edge - Math.round(w * 0.04)); x <= edge; x++) for (let y = 0; y < h; y++) if (solid(x, y)) { sum += y; count++; }
    return tipUp[key] = Math.max(12, (1 - sum / count / h) * FIGHTERS[id].poses[k][2] * SPRITE_CM);
  } catch { return tipUp[key] = AT[k]; } // the picture can't be read when the page is opened straight from a folder
}
/* In reach: a gold ring closes on the spot. Too far: a thin broken grey ring where the blow stops. */
function drawCue({ near, age, ms, x, up }) {
  const [px, py, k] = place(x, up), shut = calm ? 1 : ease((age - 90) / (CONTACT - 90));
  if (age < 90) return;
  const fade = Math.min(1, (ms - age) / 160), R = (near ? 15 + 45 * (1 - shut) : 13) * k, w = near ? 4 * k : 1.8 * k;
  pen.save(); pen.globalAlpha = fade * (near ? 1 : Math.min(1, (age - 90) / 120));
  pen.beginPath(); pen.arc(px, py, R, 0, 7); if (!near) pen.setLineDash([5 * k, 4 * k]);
  pen.lineWidth = w + 2.5 * k; pen.strokeStyle = 'rgba(18,10,34,.8)'; pen.stroke();
  pen.lineWidth = w; pen.strokeStyle = near ? GOLD : '#c3bdd2'; pen.stroke();
  if (age >= CONTACT || !near) {
    const size = Math.max(near ? 19 : 16, (near ? 13 : 11) * k), text = near ? 'In reach' : 'Too far';
    pen.setLineDash([]); pen.font = `800 ${size}px Cinzel, Georgia, serif`; pen.textAlign = 'center'; pen.lineJoin = 'round';
    const half = pen.measureText(text).width / 2 + 10, lx = Math.max(half, Math.min(view.w - half, px)), ly = Math.max(top0 + size, py - R - 7 * k);
    pen.lineWidth = size * 0.25; pen.strokeStyle = '#120a22'; pen.strokeText(text, lx, ly); pen.fillStyle = near ? GOLD : '#dcd7e8'; pen.fillText(text, lx, ly);
  }
  pen.restore();
}
/* Where the first n planned moves take you, if the other fighter stands still. */
function plannedX(n = BEATS) {
  const f = g.f.map(s => s.x), s = g.side;
  let at = f.slice();
  for (const k of g.plans[s].slice(0, n)) { const d = MOVES[k].step || 0; at = stepBoth(at, s ? 0 : d, s ? d : 0); }
  return at[s];
}
function drawPanel() {
  const planning = g.phase === 'plan', side = g.side;
  $('panel').classList.toggle('playing', !planning);
  for (const i of [0, 1]) {
    $('row' + i).style.setProperty('--c', FIGHTERS[g.ids[i]].color);
    $('row' + i).innerHTML = `<span class="tag">${i === 0 && g.mode !== 'two' ? 'You' : g.mode === 'two' ? 'P' + (i + 1) : 'Foe'}</span>` + [0, 1, 2, 3, 4].map(n => {
      const k = g.plans[i][n], mine = i === side && planning;
      const open = !planning || mine || (i === 1 && g.shown.includes(n));
      const cls = ['slot', k && open ? 'full' : '', g.now === n ? 'now' : '', g.now > n || (g.now === n && g.phase === 'done') ? 'past' : '', !mine && planning && open && k ? 'seen' : ''].join(' ');
      const inside = k && open ? icon(k) + `<em>${MOVES[k].name}</em>` : k || i !== side ? '<b>?</b>' : `<b>${n + 1}</b>`;
      const hits = mine && k && MOVES[k].reach ? inReach(n) : null;
      return mine && k ? `<button class="${cls}" data-slot="${n}" aria-label="Beat ${n + 1}: ${MOVES[k].name}${hits === null ? '' : hits ? ', in reach' : ', too far'}. Take back from here">${inside}${hits === null ? '' : `<i class="cue ${hits ? 'near' : 'far'}"></i>`}</button>` : `<div class="${cls}">${inside}</div>`;
    }).join('');
  }
  const plan = g.plans[side], full = plan.length >= BEATS;
  for (const b of $('pad').children) b.disabled = !planning || full || (b.dataset.k === 'B' && plan.filter(k => k === 'B').length >= MAX_BACK);
  $('pre').disabled = $('undo').disabled = $('clear').disabled = !planning || !plan.length;
  $('go').disabled = !planning || !full;
  $('go').textContent = g.mode === 'two' && side === 0 ? 'Lock in' : 'Fight!';
  $('hint').textContent = !planning ? '' : hintText();
}
function hintText() {
  const plan = g.plans[g.side], who = g.mode === 'two' ? `Player ${g.side + 1}: ` : '';
  if (plan.length >= BEATS) return who + (g.mode !== 'two' ? 'Plan ready. Fight!' : g.side ? 'plan ready. Fight!' : 'ready to lock in.');
  const at = plannedX(), gap = Math.round(Math.abs(at - g.f[1 - g.side].x) * 10) / 10;
  const jab = g.mods[g.side].jabReach === 2 ? 2 : 1;
  const reach = gap <= 1 ? 'every attack reaches' : gap <= 2 ? (jab === 2 ? 'Kick and Jab reach' : 'only Kick reaches') : 'nothing reaches yet';
  return `${who}${who ? 'beat' : 'Beat'} ${plan.length + 1}. If they stand still, you are ${gap} apart: ${reach}.`;
}
/* The move buttons, with this fight's upgrades counted in. Changed numbers are gold. */
function drawPad() {
  const mods = g.mods[g.side];
  $('pad').innerHTML = KEYS.map((k, i) => {
    const m = MOVES[k], more = m.reach ? mods.bonus[k] || 0 : 0, dmg = m.dmg + more, reach = reachOf(k, mods), far = reach > m.reach;
    const stop = !m.reach && m.stops && mods.blockBonus ? BLOCK_BONUS + mods.blockBonus : 0;
    const lit = (text, on) => on ? `<mark>${text}</mark>` : text;
    const line = m.reach ? `${lit(dmg + ' dmg', more)} · ${lit('reach ' + reach, far)}` : m.step ? (m.step > 0 ? 'Move closer' : 'Once a round') : 'Stops ' + [...m.stops].map(s => MOVES[s].name).join(', ');
    const news = [more && (far ? `+${more}` : `+${more} dmg`), far && `reach ${reach}`, stop && `stop +${stop}`].filter(Boolean).join(' · ');
    return `<button data-k="${k}" aria-label="${moveText(k, dmg, reach)}${stop ? `, a stop adds ${stop} damage to your next beat` : ''}. Key ${i + 1}">${icon(k, 'l')}<span><b>${m.name}</b><small>${line}</small>${news ? `<small class="news ${stop ? 'always' : ''}">${news}</small>` : ''}<small class="sup">Super vs ${MOVES[m.superOn].name}</small></span></button>`;
  }).join('');
}

/* ---------- Playing a fight ---------- */
function startFight(set) {
  turnId++;
  g = { side: 0, plans: [[], []], shown: [], seen: [], now: -1, phase: 'plan', round: 0, notes: ['', ''], ...set };
  act = pv = null; look = { over: false }; effects = []; labels = []; sparks = []; cam.ready = false; dim = shake = 0;
  openFight(); music('fight'); newRound(); announce(['ready', 'fight']);
}
function openFight() {
  screen = 'fight'; $('screen').hidden = true; $('screen').innerHTML = ''; $('hud').hidden = $('panel').hidden = false; $('talk').hidden = true;
  document.body.className = 'fighting';
  [...arenaPictures(g.arena), ...g.ids.flatMap(fighterPictures), 'fx-hit_flash', 'fx-punch_trail', 'fx-kick_trail', 'fx-grab_swirl', 'fx-knockout_ring', 'word-ko'].forEach(picture);
  setupHud(); drawPad(); drawPanel();
}
function newRound() {
  g.round++; g.phase = 'plan'; g.now = -1; g.side = 0; g.plans = [[], []]; g.shown = [];
  if (g.mode === 'run') {
    g.plans[1] = choosePlan(g.f, g.mods, g.seen, floorInfo(g.run).plans);
    g.shown = shuffle([0, 1, 2, 3, 4]).slice(0, shownCount(g.run));
  } else if (g.mode === 'duel') g.plans[1] = randomPlan(g.f[1].x - g.f[0].x);
  $('talk').hidden = true; drawPanel();
}
async function announce(words, hold = 620) {
  const id = turnId, w = $('word');
  for (const name of words) {
    w.src = `img/word-${name}.webp`; w.alt = name; w.hidden = false;
    w.style.animation = 'none'; w.offsetWidth; w.style.animation = '';
    if (name === 'fight') { fx.lock(); }
    await wait(hold); if (id !== turnId) break;
  }
  w.hidden = true;
}
const add = k => {
  const p = g.plans[g.side];
  if (screen !== 'fight' || g.phase !== 'plan' || !$('modal').hidden || p.length >= BEATS || (k === 'B' && p.includes('B'))) return;
  p.push(k); fx.tap(); drawPanel(); preview(p.length === BEATS ? 0 : p.length - 1);
};
const cutPlan = n => { if (screen === 'fight' && g.phase === 'plan' && $('modal').hidden) { pv = null; g.plans[g.side].length = Math.max(0, n); fx.back(); drawPanel(); } };
$('pad').onclick = e => { const b = e.target.closest('button'); if (b) add(b.dataset.k); };
$('slots').onclick = e => { const b = e.target.closest('[data-slot]'); if (b) cutPlan(+b.dataset.slot); };
$('pre').onclick = () => { fx.tap(); preview(0); };
$('undo').onclick = () => cutPlan(g.plans[g.side].length - 1);
$('clear').onclick = () => cutPlan(0);
$('go').onclick = lockIn;
function lockIn() {
  if (screen !== 'fight' || g.phase !== 'plan' || g.plans[g.side].length < BEATS || !$('modal').hidden) return;
  fx.lock(); pv = null;
  if (g.mode === 'two' && g.side === 0) {
    g.side = 1; drawPanel();
    return dialog(`<h2>Pass it to Player 2</h2><p>${nameOf(0)}'s plan is locked and hidden. Player 1, look away.</p>`, [['I am Player 2', closeModal]]);
  }
  if (g.mode === 'two') return dialog('<h2>Both plans are locked</h2><p>Watch the round together.</p>', [['Play the round', () => { closeModal(); playRound(); }]]);
  playRound();
}
let roundStart = null; // a page update in mid round goes back to this
async function playRound() {
  const id = turnId;
  roundStart = JSON.parse(JSON.stringify({ ...g, now: -1 }));
  g.phase = 'play'; $('talk').hidden = false; $('talk').firstChild.textContent = ''; $('talk').lastChild.textContent = '';
  for (let n = 0; n < BEATS; n++) {
    g.now = n; drawPanel();
    const was = g.f.map((s, i) => ({ x: cm(i), charged: s.charged })), next = g.f.map(s => ({ ...s }));
    const r = resolveBeat(next, [g.plans[0][n], g.plans[1][n]], g.mods);
    // positions first, health at the moment of contact
    const hp = next.map(s => s.hp);
    r.keys.forEach(k => MOVES[k].step && fx.step());
    if (r.keys.some(k => MOVES[k].reach)) setTimeout(() => id === turnId && fx.swing(r.keys.some(k => k !== 'J' && MOVES[k].reach)), 260);
    act = { r, age: 0, freeze: 0, speed: calm ? 1.15 : 1, struck: false, big: r.sup[0] || r.sup[1], charged: was.map(w => w.charged),
      x: [0, 1].map(i => ({ from: was[i].x, to: (next[i].x - 4) * 55 + (i ? 22.5 : -22.5) })), done: () => { g.f = next; } };
    const mine = act, words = explain(r);
    while (!mine.struck) { await wait(16); if (id !== turnId) return; }
    $('talk').firstChild.textContent = words[0]; $('talk').lastChild.textContent = words[1];
    const down = hp[0] <= 0 || hp[1] <= 0;
    if (down) announce(['ko'], 1500);
    while (mine.age < BEAT_MS) { await wait(16); if (id !== turnId) return; }
    if (down) { g.phase = 'done'; act = null; look.over = true; look.ends = performance.now(); drawPanel(); return endFight(id); }
    act = null; drawHud();
    await wait(words[1] && (r.dmg[0] || r.dmg[1]) ? 420 : 300); if (id !== turnId) return;
  }
  g.seen.push(g.plans[0].slice());
  newRound();
}
async function endFight(id) {
  const won = g.f[0].hp > 0, draw = g.f[0].hp <= 0 && g.f[1].hp <= 0;
  $('talk').firstChild.textContent = draw ? 'Double knockout!' : `${nameOf(won ? 0 : 1)} wins!`; $('talk').lastChild.textContent = '';
  await wait(1100); if (id !== turnId) return;
  const good = g.mode === 'two' ? !draw : won;
  good ? fx.good() : fx.bad();
  if (won && g.f[0].hp === g.f[0].max && g.mode !== 'run') { await announce(['perfect'], 1300); if (id !== turnId) return; }
  if (g.mode === 'run') return afterRunFight(won);
  screen = 'over';
  resultScreen(good, draw ? 'Double knockout' : `${nameOf(won ? 0 : 1)} wins`, draw ? 'You both went down on the same beat.' : `After ${g.round} ${g.round === 1 ? 'round' : 'rounds'}, with ${g.f[won ? 0 : 1].hp} health left.`,
    [['Rematch', () => startMatch(g.mode, g.ids, g.arena)], ['Change fighters', () => pickScreen(g.mode)], ['Main menu', titleScreen]]);
}
const startMatch = (mode, ids, arena) => startFight({ mode, ids: ids.slice(), arena, mods: [NO_MODS(), NO_MODS()], f: [fighterState(2.5, 100), fighterState(5.5, 100)],
  names: ids[0] === ids[1] ? ids.map((id, i) => FIGHTERS[id].name + ' ' + (i + 1)) : ids.map(id => FIGHTERS[id].name), notes: mode === 'two' ? ['Player 1', 'Player 2'] : ['You', 'Computer'] });

/* ---------- Run mode ---------- */
const RUN_KEY = 'fbf-run-2'; // the old browser game's runs used other rules, so they are not reused
const saveRun = run => write(RUN_KEY, run ? JSON.stringify(run) : null);
function savedRun() {
  try { const r = JSON.parse(read(RUN_KEY, 'null')); return r && FLOORS[r.floor] && r.hp > 0 && Array.isArray(r.ups) && r.ups.every(u => UPGRADES[u]) ? r : null; } catch { return null; }
}
function continueRun(run) {
  if (run.phase === 'upgrade') return upgradeScreen(run);
  if (run.phase === 'path') return pathScreen(run);
  const fl = floorInfo(run), top = run.floor === FLOORS.length - 1;
  saveRun(run);
  startFight({ mode: 'run', run, ids: ['kazen', 'kuroshin'], arena: top ? 'ruined' : 'redgate', names: ['Kazen', foeName(run)],
    notes: [`Floor ${run.floor + 1} of 7`, top ? 'Boss' : `Shows ${shownCount(run)}`],
    mods: [runMods(run), { ...NO_MODS(), mult: fl.mult }], f: [fighterState(2.5, run.hp, run.max), fighterState(5.5, fl.hp)] });
}
function afterRunFight(won) {
  const run = g.run;
  screen = 'over';
  if (!won) {
    saveRun(null);
    return resultScreen(false, `Defeated on floor ${run.floor + 1}`, `${run.ups.length} ${run.ups.length === 1 ? 'upgrade' : 'upgrades'} collected.`, [['Try again', () => continueRun(newRun())], ['Main menu', titleScreen]], run);
  }
  winFloor(run, g.f[0].hp);
  if (run.phase === 'won') { saveRun(null); return resultScreen(true, 'You cleared all 7 floors', `Kazen stands with ${run.hp} of ${run.max} health.`, [['Run again', () => continueRun(newRun())], ['Main menu', titleScreen]], run); }
  saveRun(run); continueRun(run);
}
const ownedList = run => run.ups.length ? `<ul class="ups">${[...new Set(run.ups)].map(u => { const c = countUp(run, u); return `<li><img src="img/up-${u}.webp" alt=""><span><b>${UPGRADES[u].name}${c > 1 ? ` ×${c}` : ''}</b>${UPGRADES[u].text}${c > 1 ? ', each' : ''}</span></li>`; }).join('')}</ul>` : '';
const owned = run => { const n = {}; run.ups.forEach(u => n[u] = (n[u] || 0) + 1); return run.ups.length ? `<div class="owned" aria-label="Your upgrades">${Object.entries(n).map(([u, c]) => `<span title="${UPGRADES[u].name}: ${UPGRADES[u].text}"><img src="img/up-${u}.webp" alt="${UPGRADES[u].name}">${c > 1 ? `<b>${c}</b>` : ''}</span>`).join('')}</div>` : ''; };
const healthLine = run => `<div class="heart"><span>Health ${run.hp} of ${run.max}</span><div class="bar"><i style="width:${100 * run.hp / run.max}%"></i></div></div>`;
let offer = null; // the three upgrades on show, kept so that a reload cannot redraw them
function upgradeScreen(run) {
  offer = run.offer = run.offer || drawUpgrades(run); saveRun(run);
  show('choose', `<h1>Floor ${run.floor + 1} cleared</h1><p class="sub">Pick an upgrade${run.picks > 1 ? `. You get ${run.picks}` : ''}.</p>${healthLine(run)}
    <div class="cards">${offer.map(u => `<button data-up="${u}"><img src="img/up-${u}.webp" alt=""><b>${UPGRADES[u].name}</b><span>${UPGRADES[u].text}</span></button>`).join('')}</div>${owned(run)}`);
  $('screen').querySelectorAll('[data-up]').forEach(b => b.onclick = () => { fx.good(); run.offer = null; takeUpgrade(run, b.dataset.up); saveRun(run); continueRun(run); });
}
function pathScreen(run) {
  const boss = run.floor + 1 === FLOORS.length - 1, next = FLOORS[run.floor + 1];
  const paths = boss ? [['fight', 'Face Kuroshin', `${next.hp} health. The boss hides every move.`]] : [
    ['fight', 'Fight', `${next.hp} health. Win 1 upgrade.`],
    ['elite', 'Elite', `${next.eliteHp} health and hits harder. Win 2 upgrades.`],
    ['rest', 'Rest, then fight', `Heal ${REST_HEAL} first. No upgrade for the next win.`]];
  show('choose', `<h1>${boss ? 'The final floor' : 'Choose your path'}</h1><p class="sub">Next is floor ${run.floor + 2} of 7.</p>${healthLine(run)}
    <div class="paths">${paths.map(p => `<button data-path="${p[0]}"><b>${p[1]}</b><span>${p[2]}</span></button>`).join('')}</div>${owned(run)}`);
  $('screen').querySelectorAll('[data-path]').forEach(b => b.onclick = () => { fx.lock(); takePath(run, b.dataset.path); saveRun(run); continueRun(run); });
}

/* ---------- Screens ---------- */
function show(kind, html) {
  screen = kind; turnId++; act = null;
  $('hud').hidden = $('panel').hidden = $('word').hidden = true;
  document.body.className = kind;
  const s = $('screen'); s.hidden = false; s.className = kind; s.innerHTML = html; s.scrollTop = 0;
}
function titleScreen() {
  const run = savedRun();
  music('menu');
  show('title', `<div class="menu"><h1>Five Beat <br>Fighter</h1><p class="sub">Plan five moves in secret. Then watch them collide.</p>
    ${run ? `<button class="main" data-go="continue">Continue run<small>Floor ${Math.min(7, run.floor + (run.phase === 'path' ? 2 : 1))} of 7, ${run.hp} health</small></button>` : ''}
    <button class="${run ? '' : 'main'}" data-go="run">${run ? 'New run' : 'Start a run'}<small>7 floors, upgrades, one boss</small></button>
    <button data-go="duel">Duel<small>Pick a fighter, face the computer</small></button>
    <button data-go="two">Two players<small>One screen, pass it across</small></button>
    <div class="low"><button data-go="help">How to play</button><button data-go="fx"></button><button data-go="music"></button></div></div>`);
  soundLabels();
  $('screen').onclick = e => {
    const go = e.target.closest('[data-go]')?.dataset.go; if (!go) return;
    fx.tap();
    if (go === 'help') helpScreen();
    else if (go === 'fx' || go === 'music') toggle(go);
    else if (go === 'continue') firstTime(() => continueRun(savedRun() || newRun()));
    else if (go === 'run') run ? dialog('<h2>Start over?</h2><p>This ends your saved run.</p>', [['Start a new run', () => { closeModal(); continueRun(newRun()); }], ['Keep my run', closeModal]]) : firstTime(() => continueRun(newRun()));
    else firstTime(() => pickScreen(go));
  };
}
function firstTime(next) { if (read('fbf-seen-help', '') === '2') return next(); write('fbf-seen-help', '2'); helpScreen(next); }
function toggle(what) { sound[what] = !sound[what]; write(what === 'fx' ? 'fbf-sound' : 'fbf-music', sound[what] ? 'on' : 'off'); music(); fx.tap(); soundLabels(); }
function soundLabels() {
  document.querySelectorAll('[data-go=fx]').forEach(b => b.textContent = 'Sound ' + (sound.fx ? 'on' : 'off'));
  document.querySelectorAll('[data-go=music]').forEach(b => b.textContent = 'Music ' + (sound.music ? 'on' : 'off'));
}
let choice = { ids: ['kazen', 'kuroshin'], side: 0, arena: 'ruined' };
function pickScreen(mode) {
  music('menu'); choice.side = 0;
  const label = i => mode === 'two' ? `Player ${i + 1}` : i ? 'Computer' : 'You';
  const draw = () => {
    show('pick', `<h1>Choose the fighters</h1><div class="duo">${[0, 1].map(i => { const f = FIGHTERS[choice.ids[i]]; return `<button data-side="${i}" class="${choice.side === i ? 'on' : ''}" style="--c:${f.color}"><img class="${i ? 'flip' : ''}" src="img/${choice.ids[i]}-idle.webp" alt=""><span><em>${label(i)}</em><b>${f.name}</b><small>${f.title}</small></span></button>`; }).join('')}</div>
      <p class="sub">Choosing for ${choice.side ? label(1).toLowerCase() : label(0).toLowerCase()}. Every fighter has the same moves.</p>
      <div class="faces">${IDS.map(id => `<button data-id="${id}" class="${choice.ids[choice.side] === id ? 'on' : ''}" style="--c:${FIGHTERS[id].color}"><img src="img/face-${id}.webp" alt=""><b>${FIGHTERS[id].name}</b></button>`).join('')}</div>
      <div class="foot"><button data-act="back">Back</button><button data-act="arena">Arena: ${ARENAS[choice.arena].name}</button><button class="main" data-act="go">Fight!</button></div>`);
  };
  draw();
  $('screen').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; fx.tap();
    if (b.dataset.side) { choice.side = +b.dataset.side; draw(); }
    else if (b.dataset.id) { choice.ids[choice.side] = b.dataset.id; choice.side = choice.side ? 1 : 1; draw(); }
    else if (b.dataset.act === 'back') titleScreen();
    else if (b.dataset.act === 'arena') { choice.arena = choice.arena === 'ruined' ? 'redgate' : 'ruined'; draw(); }
    else startMatch(mode, choice.ids, choice.arena);
  };
}
function resultScreen(good, title, text, buttons, run) {
  music('menu');
  show('result ' + (good ? 'good' : 'bad'), `<div class="menu"><img class="big" src="img/word-${good ? 'victory' : 'defeat'}.webp" alt="${good ? 'Victory' : 'Defeat'}"><h2>${title}</h2><p class="sub">${text}</p>${run ? owned(run) : ''}<div class="btns"></div></div>`);
  fillButtons($('screen').querySelector('.btns'), buttons); $('screen').onclick = null;
}
function fillButtons(box, buttons) {
  buttons.forEach(([text, fn], i) => { const b = document.createElement('button'); b.textContent = text; if (!i) b.className = 'main'; b.onclick = e => { e.stopPropagation(); fx.tap(); fn(); }; box.append(b); });
}
let returnTo = null;
function dialog(html, buttons, wide) {
  if ($('modal').hidden) returnTo = document.activeElement;
  $('modal').innerHTML = `<div class="box ${wide ? 'wide' : ''}">${html}<div class="btns"></div></div>`; $('modal').hidden = false;
  fillButtons($('modal').querySelector('.btns'), buttons); $('modal').querySelector('.btns button').focus({ preventScroll: true });
}
function closeModal() { $('modal').hidden = true; $('modal').innerHTML = ''; returnTo?.isConnected && returnTo.focus({ preventScroll: true }); }
function helpScreen(next) {
  const loop = list => list.map(k => `<span>${icon(k, 'l')}${MOVES[k].name}</span>`).join('<i>beats</i>') + '<i>beats</i><span class="again">' + MOVES[list[0]].name + ' again</span>';
  dialog(`<h2>How to play</h2>
    <p>Pick five moves in secret. Both fighters play them at the same time, one beat after another. Empty the other health bar to win.</p>
    <h3>Super counters do 20</h3><p>Every move has one move it crushes. If yours is the right answer, you do 20 damage and take none.</p>
    <div class="chain">${loop(['J', 'T', 'G', 'K', 'C'])}</div><div class="chain">${loop(['F', 'B', 'S'])}</div>
    <h3>Distance matters</h3><p>Jab, Sweep and Grab reach 1 space. Kick reaches 2. Steps happen before attacks land. You can step back once a round.</p>
    <h3>Good to know</h3><ul><li>Guard stops Jab, Duck stops Sweep and Grab, and Step in stops Kick. Your next beat then does 6 more damage.</li><li>Jab also interrupts Kick, but it sails over Sweep.</li><li>Any other two attacks that both land hurt both fighters.</li><li>Each move you pick is acted out by a shadow. Press Preview to see the whole plan, as if the other fighter stood still. A gold ring means the attack is in reach, a broken grey ring means it is too far. They can still move, guard or counter.</li><li>In a run, some of the enemy's moves are shown to you. Plan around them.</li></ul>
    <p class="fine">Keyboard: 1 to 8 pick moves, Backspace takes one back, Enter fights. Music made with an AI music tool. Letters: Cinzel and Chakra Petch, SIL Open Font License.</p>`,
    [[next ? 'Got it, let me play' : 'Close', () => { closeModal(); next && next(); }]], true);
}
$('menuBtn').onclick = () => {
  fx.tap();
  if (!$('modal').hidden) return;
  dialog(`<h2>Menu</h2>${g.mode === 'run' ? ownedList(g.run) + '<p>Your run is saved at the start of this floor.</p>' : ''}<div class="low"><button data-go="fx"></button><button data-go="music"></button></div>`,
    [['Back to the fight', closeModal], ['How to play', () => { closeModal(); helpScreen(); }], ['Main menu', () => { closeModal(); titleScreen(); }]]);
  soundLabels(); $('modal').querySelectorAll('[data-go]').forEach(b => b.onclick = () => toggle(b.dataset.go));
};
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || screen !== 'fight') return;
  if (!$('modal').hidden) { if (e.key === 'Escape' && $('modal').textContent.startsWith('Menu')) closeModal(); return; }
  if (e.key >= '1' && e.key <= '8') { e.preventDefault(); add(KEYS[e.key - 1]); }
  else if (e.key === 'Backspace') { e.preventDefault(); cutPlan(g.plans[g.side].length - 1); }
  else if (e.key === 'Enter' && document.activeElement !== $('menuBtn') && !$('go').disabled) { e.preventDefault(); lockIn(); }
  else if (e.key === 'Escape') $('menuBtn').click();
});

/* ---------- Start, and pick up where a page update left off ---------- */
const hot = window.claude?.hot;
hot?.snapshot?.(() => screen === 'fight' && g ? { fight: g.phase === 'plan' ? g : roundStart } : {});
function start(data) {
  sizeCanvas(); requestAnimationFrame(frame);
  const old = data?.fight;
  if (old?.f && old.ids?.every(id => FIGHTERS[id])) { g = old; look = { over: false }; openFight(); music('fight'); } else titleScreen();
}
hot?.ready ? hot.ready(start) : start(hot?.data);
}
