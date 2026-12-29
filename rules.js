/* ---------- Fight rules: a straight port of the game's RulesCore ---------- */
const KEYS = ['F', 'B', 'J', 'K', 'S', 'T', 'G', 'C'];
const MOVES = {
  F: { name: 'Step in', step: 1, superOn: 'B', stops: 'K' },
  B: { name: 'Step back', step: -1, superOn: 'S', stops: '' },
  J: { name: 'Jab', reach: 1, dmg: 10, superOn: 'T', beats: 'K', misses: 'S' },
  K: { name: 'Kick', reach: 2, dmg: 10, superOn: 'C', beats: '', misses: '' },
  S: { name: 'Sweep', reach: 1, dmg: 12, superOn: 'F', beats: '', misses: '' },
  T: { name: 'Grab', reach: 1, dmg: 14, superOn: 'G', beats: '', misses: '' },
  G: { name: 'Guard', superOn: 'K', stops: 'J' },
  C: { name: 'Duck', superOn: 'J', stops: 'ST' },
};
const SUPER_DAMAGE = 20, BLOCK_BONUS = 6, TOL = 0.01, LANE = 8, MAX_BACK = 1, BEATS = 5;
const NO_MODS = () => ({ bonus: {}, jabReach: 0, blockBonus: 0, streak: 0, armor: 0, mult: 1 });

const fighterState = (x, hp, max) => ({ x, hp, max: max || hp, charged: false, streak: 0 });

function stepBoth(from, d0, d1) {
  const clamp = v => Math.max(0, Math.min(LANE, v));
  let a = clamp(from[0] + d0), b = clamp(from[1] - d1);
  if (b - a < 1) {
    const over = 1 - (b - a);
    const f0 = Math.min(Math.max(d0, 0), LANE - from[0]), f1 = Math.min(Math.max(d1, 0), from[1]);
    if (f0 + f1 > 0) { a -= over * f0 / (f0 + f1); b += over * f1 / (f0 + f1); }
  }
  return [a, b];
}
const reachOf = (key, mods) => MOVES[key].reach ? Math.max(MOVES[key].reach, key === 'J' ? mods.jabReach : 0) : 0;

/* Plays one beat and changes the two fighters. mods = what upgrades and floors change. */
function resolveBeat(f, keys, mods) {
  const m = keys.map(k => MOVES[k]);
  const from = [f[0].x, f[1].x];
  const to = stepBoth(from, m[0].step || 0, m[1].step || 0);
  const before = from[1] - from[0], gap = to[1] - to[0];
  const res = ['', ''], sup = [false, false], plus = [false, false], dmg = [0, 0];

  for (const i of [0, 1]) {
    const foe = keys[1 - i];
    if (!m[i].reach) {
      let inTime;
      if (!m[1 - i].reach) inTime = gap <= 1 + TOL;
      else {
        const r = reachOf(foe, mods[1 - i]) + TOL;
        inTime = m[i].step < 0 ? before <= r && gap > r : gap <= r;
      }
      sup[i] = inTime && m[i].superOn === foe;
      plus[i] = inTime && m[i].stops.includes(foe);
    } else if (gap > reachOf(keys[i], mods[i]) + TOL) res[i] = 'far';
    else if (m[i].misses.includes(foe)) res[i] = 'miss';
    else { res[i] = 'hit'; sup[i] = m[i].superOn === foe; }
  }

  const both = res[0] === 'hit' && res[1] === 'hit';
  for (const i of [0, 1]) {
    const o = 1 - i;
    if (res[i] !== 'hit') continue;
    if (sup[o] || plus[o]) res[i] = m[o].reach ? 'stuffed' : 'stopped';
    else if (both && m[o].beats.includes(keys[i])) res[i] = 'stuffed';
  }
  for (const i of [0, 1]) {
    if (!sup[i] && res[i] !== 'hit') continue;
    let d = (sup[i] ? SUPER_DAMAGE : m[i].dmg) + (mods[i].bonus[keys[i]] || 0) + mods[i].streak * f[i].streak;
    if (f[i].charged) d += BLOCK_BONUS + mods[i].blockBonus;
    dmg[i] = Math.max(1, Math.floor(d * mods[i].mult + 0.5) - mods[1 - i].armor);
  }
  for (const i of [0, 1]) {
    if (sup[i] || res[i] === 'hit') f[i].streak++;
    else if (m[i].reach) f[i].streak = 0;
    f[i].charged = plus[i];
    f[i].x = to[i];
    f[i].hp = Math.max(0, f[i].hp - dmg[1 - i]);
  }
  return { keys, from, to, res, sup, plus, dmg };
}

/* ---------- The computer: same weights and scoring as the game ---------- */
const CPU_BANDS = [
  [2, { F: 9, K: 1, G: 2, C: 3 }],
  [1, { F: 3, B: 1, J: 5, K: 5, S: 2, T: 4, G: 4, C: 1 }],
  [0, { B: 5, J: 4, K: 3, S: 4, T: 4, G: 4, C: 3 }],
];
function randomPlan(gap) {
  const plan = [];
  let backs = 0;
  while (plan.length < BEATS) {
    const weights = CPU_BANDS.find((b, i) => gap > b[0] || i === 2)[1];
    const open = Object.entries(weights).filter(([k]) => k !== 'B' || backs < MAX_BACK);
    let roll = Math.random() * open.reduce((s, e) => s + e[1], 0), pick;
    for (const [k, w] of open) { pick = k; roll -= w; if (roll <= 0) break; }
    plan.push(pick);
    if (pick === 'B') backs++;
    gap = Math.max(1, gap - (MOVES[pick].step || 0));
  }
  return plan;
}
/* side 1 is always the computer. seen = the player's earlier plans in this fight. */
function choosePlan(f, mods, seen, tries) {
  const last = seen.slice(-4);
  let best, bestScore = -Infinity;
  for (let n = 0; n < Math.max(1, tries); n++) {
    const plan = randomPlan(f[1].x - f[0].x);
    let score = Math.random() * 3;
    for (const old of last) {
      const copy = f.map(s => ({ ...s }));
      let s = 0;
      for (let i = 0; i < BEATS; i++) {
        const r = resolveBeat(copy, [old[i], plan[i]], mods);
        s += r.dmg[1] - r.dmg[0] * 0.8;
      }
      score += s / last.length;
    }
    if (score > bestScore) { bestScore = score; best = plan; }
  }
  return best;
}

/* ---------- Run mode numbers ---------- */
const FLOORS = [
  { hp: 55, mult: 0.68, plans: 1, shown: 2 },
  { hp: 65, mult: 0.76, plans: 1, shown: 2, eliteHp: 85, eliteMult: 0.91 },
  { hp: 75, mult: 0.84, plans: 2, shown: 1, eliteHp: 98, eliteMult: 0.99 },
  { hp: 85, mult: 0.92, plans: 4, shown: 1, eliteHp: 111, eliteMult: 1.07 },
  { hp: 95, mult: 1.0, plans: 7, shown: 1, eliteHp: 124, eliteMult: 1.15 },
  { hp: 105, mult: 1.08, plans: 12, shown: 1, eliteHp: 137, eliteMult: 1.23 },
  { hp: 144, mult: 1.16, plans: 20, shown: 0, boss: true },
];
const UPGRADES = {
  heavyfists: { name: 'Heavy Fists', text: 'Jab does 4 more damage' },
  cyclonelegs: { name: 'Cyclone Legs', text: 'Kick does 5 more damage' },
  azurebreaker: { name: 'Azure Breaker', text: 'Sweep does 6 more damage' },
  dragonfist: { name: 'Dragon Fist', text: 'Grab does 8 more damage' },
  thirdeye: { name: 'Third Eye', text: 'See 1 more enemy move each round' },
  ironbody: { name: 'Iron Body', text: 'Take 3 less damage from every hit' },
  vitality: { name: 'Vitality', text: '25 more max health, and heal 25' },
  counterflame: { name: 'Counter Flame', text: 'The power-up after a stop adds 8 more' },
  momentumsnowball: { name: 'Momentum Snowball', text: 'Each hit in a row adds 3 damage' },
  secondwind: { name: 'Second Wind', text: 'Heal 15 after every win', once: true },
  flamereach: { name: 'Flame Reach', text: 'Jab reaches 2 spaces', once: true },
};
const REST_HEAL = 35;
const countUp = (run, id) => run.ups.filter(u => u === id).length;
const floorInfo = run => {
  const fl = FLOORS[run.floor];
  return run.elite && fl.eliteHp
    ? { ...fl, hp: fl.eliteHp, mult: fl.eliteMult, plans: fl.plans * 2 } : fl;
};
const runMods = run => ({
  bonus: { J: 4 * countUp(run, 'heavyfists'), K: 5 * countUp(run, 'cyclonelegs'), S: 6 * countUp(run, 'azurebreaker'), T: 8 * countUp(run, 'dragonfist') },
  jabReach: countUp(run, 'flamereach') ? 2 : 0,
  blockBonus: 8 * countUp(run, 'counterflame'),
  streak: 3 * countUp(run, 'momentumsnowball'),
  armor: 3 * countUp(run, 'ironbody'),
  mult: 1,
});
const newRun = () => ({ floor: 0, hp: 100, max: 100, ups: [], elite: false, rested: false, picks: 0, phase: 'fight' });
const shownCount = run => Math.min(4, floorInfo(run).shown + countUp(run, 'thirdeye'));
const healRun = (run, n) => { run.hp = Math.min(run.max, run.hp + n); };
function winFloor(run, hp) {
  run.hp = hp;
  if (run.floor === FLOORS.length - 1) { run.phase = 'won'; return; }
  healRun(run, 15 * countUp(run, 'secondwind'));
  run.picks = run.elite ? 2 : run.rested ? 0 : 1;
  run.phase = run.picks ? 'upgrade' : 'path';
}
const shuffle = list => {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const drawUpgrades = run => shuffle(Object.keys(UPGRADES).filter(id => !(UPGRADES[id].once && run.ups.includes(id)))).slice(0, 3);
function takeUpgrade(run, id) {
  run.ups.push(id);
  if (id === 'vitality') { run.max += 25; healRun(run, 25); }
  run.phase = --run.picks > 0 ? 'upgrade' : 'path';
}
function takePath(run, path) {
  if (path === 'rest') healRun(run, REST_HEAL);
  run.floor++;
  run.elite = path === 'elite';
  run.rested = path === 'rest';
  run.phase = 'fight';
}
