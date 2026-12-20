// Shared game logic. The Worker imports this to apply actions (it is the
// source of truth); the browser imports the same file to render plans,
// standings and pairings from the state the Worker returns.

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 8;

// Draftable sets with paper prerelease weekend and release dates.
// A set shows up in the picker one week before its prerelease weekend.
// Prerelease dates marked "est." are one week before release, which is
// Wizards' usual schedule; update them once they're announced.
export const SETS = [
  { name: 'Zhalfir', prerelease: '2027-09-24', release: '2027-10-01' }, // est.
  { name: 'Kamigawa: Titanbreach', prerelease: '2027-05-28', release: '2027-06-04' }, // est.
  { name: 'Marvel: Darkhold Destiny', prerelease: '2027-04-02', release: '2027-04-09' }, // est.
  { name: 'Nauctis: The Sunken Realm', prerelease: '2027-01-29', release: '2027-02-05' },
  { name: 'Star Trek', prerelease: '2026-11-06', release: '2026-11-13' },
  { name: 'Reality Fracture', prerelease: '2026-09-25', release: '2026-10-02' },
  { name: 'The Hobbit', prerelease: '2026-08-07', release: '2026-08-14' },
  { name: 'Marvel Super Heroes', prerelease: '2026-06-19', release: '2026-06-26' },
  { name: 'Secrets of Strixhaven', prerelease: '2026-04-17', release: '2026-04-24' },
  { name: 'Teenage Mutant Ninja Turtles', prerelease: '2026-02-27', release: '2026-03-06' },
  { name: 'Lorwyn Eclipsed', prerelease: '2026-01-16', release: '2026-01-23' },
  { name: 'Avatar: The Last Airbender', prerelease: '2025-11-14', release: '2025-11-21' },
  { name: "Marvel's Spider-Man", prerelease: '2025-09-19', release: '2025-09-26' },
  { name: 'Edge of Eternities', prerelease: '2025-07-25', release: '2025-08-01' },
  { name: 'Final Fantasy', prerelease: '2025-06-06', release: '2025-06-13' },
  { name: 'Tarkir: Dragonstorm', prerelease: '2025-04-04', release: '2025-04-11' },
  { name: 'Aetherdrift', prerelease: '2025-02-07', release: '2025-02-14' },
  { name: 'Foundations', prerelease: '2024-11-08', release: '2024-11-15' },
  { name: 'Duskmourn: House of Horror', prerelease: '2024-09-20', release: '2024-09-27' },
  { name: 'Bloomburrow', prerelease: '2024-07-26', release: '2024-08-02' },
  { name: 'Modern Horizons 3', prerelease: '2024-06-07', release: '2024-06-14' },
  { name: 'Outlaws of Thunder Junction', prerelease: '2024-04-12', release: '2024-04-19' },
  { name: 'Murders at Karlov Manor', prerelease: '2024-02-02', release: '2024-02-09' },
];

// Today's date in the viewer's own time zone, as YYYY-MM-DD.
export function localISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
// Sets that are out, plus any whose prerelease is a week away or closer,
// newest first.
export function availableSets(today = localISO()) {
  return SETS.filter(s => addDays(s.prerelease, -7) <= today).sort((a, b) => b.release.localeCompare(a.release));
}
// True from a week before the prerelease until release day.
export const isPrereleaseSeason = (s, today = localISO()) => !!s && addDays(s.prerelease, -7) <= today && today < s.release;

export function defaults() {
  return {
    set: 'Nauctis: The Sunken Realm',
    format: 'draft',      // 'draft' | 'sealed'
    pick: 'auto',         // 'auto' | 1 | 2 (cards taken per pass)
    expected: 8,          // planning head count
    packs: 30,            // packs on hand
    perDrafter: 3,
    pool: 6,              // packs per sealed pool (prerelease standard is 6)
    bring: false,         // sealed: everyone brings their own prerelease kit
    bestOf: 3,
    roundMin: 50,
    buildMin: 'auto',
    rounds: 'auto',
    start: '18:00',
    cutoff: 15,
    prizes: 'auto',       // 'auto' | number[] by place
    notes: '',
  };
}

const int = (v, lo, hi, d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// Validates a settings patch. Unknown keys are dropped.
export function cleanSettings(o = {}, base = defaults()) {
  const s = {};
  const has = k => Object.prototype.hasOwnProperty.call(o, k);
  if (has('set')) s.set = str(o.set, 60) || base.set;
  if (has('format')) s.format = o.format === 'sealed' ? 'sealed' : 'draft';
  if (has('pick')) s.pick = o.pick === 1 || o.pick === '1' ? 1 : o.pick === 2 || o.pick === '2' ? 2 : 'auto';
  if (has('expected')) s.expected = int(o.expected, MIN_PLAYERS, MAX_PLAYERS, base.expected);
  if (has('packs')) s.packs = int(o.packs, 0, 300, base.packs);
  if (has('perDrafter')) s.perDrafter = int(o.perDrafter, 1, 5, base.perDrafter);
  if (has('pool')) s.pool = int(o.pool, 2, 10, base.pool);
  if (has('bring')) s.bring = !!o.bring;
  if (has('bestOf')) s.bestOf = Number(o.bestOf) === 1 ? 1 : 3;
  if (has('roundMin')) s.roundMin = int(o.roundMin, 10, 120, base.roundMin);
  if (has('buildMin')) s.buildMin = o.buildMin === 'auto' ? 'auto' : int(o.buildMin, 5, 90, 30);
  if (has('rounds')) s.rounds = o.rounds === 'auto' ? 'auto' : int(o.rounds, 1, 7, 3);
  if (has('start')) s.start = /^\d\d:\d\d$/.test(o.start) ? o.start : base.start;
  if (has('cutoff')) s.cutoff = int(o.cutoff, 0, 90, base.cutoff);
  if (has('prizes')) {
    if (o.prizes === 'auto' || o.prizes === '' || o.prizes == null) s.prizes = 'auto';
    else {
      const arr = (Array.isArray(o.prizes) ? o.prizes : String(o.prizes).split(/[^\d]+/))
        .map(Number).filter(n => Number.isFinite(n) && n >= 0).slice(0, MAX_PLAYERS).map(n => Math.min(99, Math.round(n)));
      s.prizes = arr.length ? arr : 'auto';
    }
  }
  if (has('notes')) s.notes = String(o.notes ?? '').slice(0, 600);
  return s;
}

export function newGame(id, opts = {}) {
  const s = { ...defaults(), ...cleanSettings(opts) };
  return { id, v: 1, created: Date.now(), ...s, players: [], pickNow: null, phase: 'setup', rnds: [], timer: null };
}

// ---------- derived values ----------

export const active = g => g.players.filter(p => !p.dropped);
export const nameOf = (g, id) => g.players.find(p => p.id === id)?.name ?? '?';
export const headCount = g => (g.players.length ? active(g).length : g.expected);
export const lateCount = g => (g.format === 'draft' ? active(g).filter(p => p.late).length : 0);

// Pick-Two is Wizards' recommended format for 4-player pods.
export const autoPick = n => (n <= 4 ? 2 : 1);
export const pickFor = (g, n = headCount(g) - lateCount(g)) => g.pickNow ?? (g.pick === 'auto' ? autoPick(n) : g.pick);

// Official Pick-Two plays 2 rounds; everything else plays 3 Swiss rounds.
export function roundsFor(g, n = headCount(g)) {
  if (g.rounds !== 'auto') return g.rounds;
  if (g.format === 'draft' && n === 4 && pickFor(g, n - lateCount(g)) === 2) return 2;
  return 3;
}
export const buildMinFor = g => (g.buildMin === 'auto' ? (g.format === 'sealed' ? 45 : 30) : g.buildMin);

export function packPlan(g, n = headCount(g), late = lateCount(g)) {
  if (g.format === 'sealed') {
    if (g.bring) return { mode: 'bring', each: g.pool, used: 0, left: 0, ok: true, n };
    const used = n * g.pool;
    return { mode: 'sealed', each: g.pool, used, left: g.packs - used, ok: g.packs >= used, maxPool: Math.floor(g.packs / Math.max(1, n)), n };
  }
  const drafters = Math.max(0, n - late);
  const used = drafters * g.perDrafter + late * g.pool;
  return { mode: 'draft', each: g.perDrafter, drafters, late, used, left: g.packs - used, ok: g.packs >= used, pick: pickFor(g, drafters), n };
}

// Leftover packs, weighted toward the top half of the standings.
export function autoPrizes(left, n) {
  if (left <= 0 || n <= 0) return [];
  const k = Math.min(Math.ceil(n / 2), left);
  const w = Array.from({ length: k }, (_, i) => k - i);
  const tot = w.reduce((a, b) => a + b, 0);
  const raw = w.map(x => (left * x) / tot);
  const out = raw.map(Math.floor);
  let rest = left - out.reduce((a, b) => a + b, 0);
  raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (rest > 0) { out[i]++; rest--; } });
  return out;
}
export function prizesFor(g) {
  if (Array.isArray(g.prizes)) return g.prizes;
  const p = packPlan(g);
  return autoPrizes(Math.max(0, p.left), headCount(g));
}

export function timeline(g) {
  const steps = [['Arrivals', g.cutoff, 0]];
  if (g.format === 'draft') steps.push([pickFor(g) === 2 ? 'Pick-two draft' : 'Draft', pickFor(g) === 2 ? 25 : 40, 0]);
  steps.push([g.format === 'draft' ? 'Build decks' : 'Open packs and build', buildMinFor(g), 0]);
  const r = roundsFor(g);
  for (let i = 1; i <= r; i++) steps.push([`Round ${i}`, g.roundMin + (i < r ? 5 : 0), 1]);
  let t = 0;
  return steps.map(([label, min, play]) => { const s = { label, min, play, at: t }; t += min; return s; });
}

export function clock(start, addMin) {
  const v = /^\d\d:\d\d$/.test(start || '') ? start : '18:00';
  const [h, m] = v.split(':').map(Number);
  const t = (((h * 60 + m + addMin) % 1440) + 1440) % 1440;
  const H = Math.floor(t / 60), M = t % 60;
  return `${H % 12 || 12}:${String(M).padStart(2, '0')} ${H < 12 ? 'AM' : 'PM'}`;
}

export function resultOptions(bestOf) {
  return bestOf === 1
    ? [['1–0', 1, 0], ['Draw', 0, 0], ['0–1', 0, 1]]
    : [['2–0', 2, 0], ['2–1', 2, 1], ['1–0', 1, 0], ['Draw', 1, 1], ['0–1', 0, 1], ['1–2', 1, 2], ['0–2', 0, 2]];
}
const validResult = (bo, a, b) => resultOptions(bo).some(([, x, y]) => x === a && y === b);

// ---------- standings (MTR Appendix C tiebreakers) ----------

const TB = [
  ['omw', "opponents' match-win %"],
  ['gwp', 'game-win %'],
  ['ogw', "opponents' game-win %"],
];
export const TIEBREAKERS = TB;
const pct = x => `${(x * 100).toFixed(1)}%`;

export function standings(g) {
  const P = {};
  g.players.forEach((p, i) => (P[p.id] = { id: p.id, name: p.name, dropped: !!p.dropped, order: i, mp: 0, w: 0, l: 0, d: 0, gw: 0, gl: 0, rp: 0, opp: [], byes: 0 }));
  for (const R of g.rnds) for (const m of R.pairs) {
    const A = P[m.a]; if (!A) continue;
    if (m.b == null) { A.byes++; A.mp += 3; A.w++; A.gw += 2; A.rp++; continue; }
    if (m.ga == null) continue;
    const B = P[m.b]; if (!B) continue;
    A.rp++; B.rp++;
    A.gw += m.ga; A.gl += m.gb; B.gw += m.gb; B.gl += m.ga;
    A.opp.push(B.id); B.opp.push(A.id);
    if (m.ga > m.gb) { A.mp += 3; A.w++; B.l++; }
    else if (m.ga < m.gb) { B.mp += 3; B.w++; A.l++; }
    else { A.mp++; B.mp++; A.d++; B.d++; }
  }
  const arr = Object.values(P);
  const mwp = x => (x.rp ? Math.max(1 / 3, x.mp / (3 * x.rp)) : 0);
  arr.forEach(x => { const t = x.gw + x.gl; x.gwp = t ? Math.max(1 / 3, x.gw / t) : 0; x.mwp = mwp(x); });
  const avg = (x, k) => (x.opp.length ? x.opp.reduce((s, o) => s + P[o][k], 0) / x.opp.length : 0);
  arr.forEach(x => { x.omw = avg(x, 'mwp'); x.ogw = avg(x, 'gwp'); });
  const EPS = 1e-9;
  arr.sort((a, b) => b.mp - a.mp || (Math.abs(b.omw - a.omw) > EPS ? b.omw - a.omw : 0) || (Math.abs(b.gwp - a.gwp) > EPS ? b.gwp - a.gwp : 0) || (Math.abs(b.ogw - a.ogw) > EPS ? b.ogw - a.ogw : 0) || a.order - b.order);
  arr.forEach(x => (x.notes = []));
  for (let i = 1; i < arr.length; i++) {
    const hi = arr[i - 1], lo = arr[i];
    if (hi.mp !== lo.mp) continue;
    const k = TB.find(([key]) => Math.abs(hi[key] - lo[key]) > EPS);
    if (k) hi.notes.push({ vs: lo.name, key: k[0], text: `Ahead of ${lo.name} on ${k[1]}: ${pct(hi[k[0]])} vs ${pct(lo[k[0]])}` });
    else hi.notes.push({ vs: lo.name, key: null, text: `Dead even with ${lo.name} on points and every tiebreaker. Roll a die for the higher spot.` });
  }
  return arr;
}
export { pct };

// ---------- pairing ----------

function shuffle(a, rnd = Math.random) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const mk = (a, b) => ({ a, b, ga: null, gb: null });

// Round 1: random pairings (people sit wherever they like). With an odd
// count, the last person to arrive takes the bye.
export function pairFirst(g, rnd = Math.random) {
  const act = active(g);
  let bye = null;
  let order = act.map(p => p.id);
  if (order.length % 2) { bye = act[act.length - 1].id; order = order.filter(x => x !== bye); }
  order = shuffle(order, rnd);
  const pairs = [];
  for (let i = 0; i < order.length; i += 2) pairs.push(mk(order[i], order[i + 1]));
  if (bye) pairs.push({ a: bye, b: null, ga: 2, gb: 0 });
  return pairs;
}

function pairUp(list, played) {
  if (!list.length) return [];
  const a = list[0];
  for (let j = 1; j < list.length; j++) {
    const b = list[j];
    if (played.has(a + '|' + b)) continue;
    const rest = pairUp(list.filter((_, k) => k !== 0 && k !== j), played);
    if (rest) return [[a, b], ...rest];
  }
  return null;
}

// Later rounds: Swiss. Players with equal records meet, nobody plays the
// same opponent twice, and the bye goes to the lowest-ranked player with
// the fewest byes so far.
export function pairNext(g) {
  const st = standings(g).filter(x => !x.dropped);
  const played = new Set();
  g.rnds.forEach(R => R.pairs.forEach(m => { if (m.b != null) { played.add(m.a + '|' + m.b); played.add(m.b + '|' + m.a); } }));
  let list = st.map(x => x.id), bye = null;
  if (list.length % 2) {
    const fewest = Math.min(...st.map(x => x.byes));
    for (let i = st.length - 1; i >= 0; i--) if (st[i].byes === fewest) { bye = st[i].id; break; }
    list = list.filter(x => x !== bye);
  }
  let pr = pairUp(list, played);
  if (!pr) { pr = []; for (let i = 0; i < list.length; i += 2) pr.push([list[i], list[i + 1]]); }
  const pairs = pr.map(([a, b]) => mk(a, b));
  if (bye) pairs.push({ a: bye, b: null, ga: 2, gb: 0 });
  return pairs;
}

// ---------- timer ----------

export const timerLeft = (t, now) => (!t ? null : t.paused != null ? t.paused : Math.max(0, t.end - now));

// ---------- actions ----------

const uid = () => Math.random().toString(36).slice(2, 10);
const fail = m => { throw new Error(m); };
const roundDone = R => R.pairs.every(m => m.ga != null);

// Applies an action to the game in place. Returns extra data for the caller.
export function apply(g, a, host, now = Date.now()) {
  const needHost = () => { if (!host) fail('Only the host can do that.'); };
  const player = id => g.players.find(p => p.id === id) || fail('Unknown player.');
  const cur = g.rnds[g.rnds.length - 1];
  let out = {};
  switch (a.type) {
    case 'join': {
      if (g.phase === 'play' || g.phase === 'done') fail('Pairings have started, so the host has to add you.');
      const name = str(a.name, 24);
      if (!name) fail('Type a name first.');
      if (g.players.some(p => p.name.toLowerCase() === name.toLowerCase())) fail(`${name} is already in this game.`);
      if (active(g).length >= MAX_PLAYERS) fail(`This game is full (${MAX_PLAYERS} players).`);
      const late = g.format === 'draft' && g.phase !== 'setup';
      const p = { id: uid(), name, late, dropped: false, t: now };
      g.players.push(p);
      out = { you: p.id };
      break;
    }
    case 'add': { // host adds someone mid-event
      needHost();
      const name = str(a.name, 24);
      if (!name) fail('Type a name first.');
      if (g.players.some(p => p.name.toLowerCase() === name.toLowerCase())) fail(`${name} is already in this game.`);
      if (active(g).length >= MAX_PLAYERS) fail(`This game is full (${MAX_PLAYERS} players).`);
      g.players.push({ id: uid(), name, late: g.format === 'draft' && g.phase !== 'setup', dropped: false, t: now });
      break;
    }
    case 'rename': {
      const p = player(a.id);
      if (!host && a.by !== p.id) fail('Only the host can rename other players.');
      const name = str(a.name, 24);
      if (!name) fail('Type a name first.');
      if (g.players.some(q => q !== p && q.name.toLowerCase() === name.toLowerCase())) fail(`${name} is already in this game.`);
      p.name = name;
      break;
    }
    case 'remove': {
      needHost();
      if (g.rnds.length) fail('Pairings have started. Drop the player instead.');
      g.players = g.players.filter(p => p.id !== a.id);
      break;
    }
    case 'move': {
      needHost();
      const i = g.players.findIndex(p => p.id === a.id), j = i + (a.dir < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= g.players.length) break;
      [g.players[i], g.players[j]] = [g.players[j], g.players[i]];
      break;
    }
    case 'late': {
      needHost();
      if (g.format !== 'draft') fail('Late pools only apply to drafts.');
      const p = player(a.id);
      p.late = !p.late;
      break;
    }
    case 'drop': {
      needHost();
      const p = player(a.id);
      p.dropped = !p.dropped;
      break;
    }
    case 'settings': {
      needHost();
      const s = cleanSettings(a.settings || {}, g);
      if (g.phase !== 'setup') delete s.format;
      if (g.pickNow != null) delete s.pick;
      Object.assign(g, s);
      break;
    }
    case 'startDraft': {
      needHost();
      if (g.format !== 'draft') fail('This game is sealed.');
      if (g.phase !== 'setup') fail('The draft has already started.');
      const drafters = active(g).filter(p => !p.late);
      if (drafters.length < 2) fail('You need at least 2 drafters.');
      g.pickNow = g.pick === 'auto' ? autoPick(drafters.length) : g.pick;
      g.phase = 'draft';
      break;
    }
    case 'startBuild': {
      needHost();
      if (!(g.phase === 'draft' || (g.phase === 'setup' && g.format === 'sealed'))) fail('Not the right time to start building.');
      g.phase = 'build';
      const ms = buildMinFor(g) * 60000;
      g.timer = { label: g.format === 'draft' ? 'Deck building' : 'Open packs and build', end: now + ms, paused: null, dur: ms };
      break;
    }
    case 'pair': {
      needHost();
      const n = active(g).length;
      if (n < 2) fail('You need at least 2 players.');
      if (n > MAX_PLAYERS) fail(`Drop players down to ${MAX_PLAYERS}.`);
      if (!g.rnds.length) {
        if (g.phase === 'setup' && g.format === 'draft') fail('Start the draft first.');
        g.rnds.push({ pairs: pairFirst(g) });
      } else {
        if (!roundDone(cur)) fail('Some results are still missing.');
        g.rnds.push({ pairs: pairNext(g) });
      }
      g.phase = 'play';
      const ms = g.roundMin * 60000;
      g.timer = { label: `Round ${g.rnds.length}`, end: now + ms, paused: null, dur: ms };
      break;
    }
    case 'unpair': {
      needHost();
      if (!cur) fail('There is no round to undo.');
      if (cur.pairs.some(m => m.b != null && m.ga != null)) fail('Clear the results in this round first.');
      g.rnds.pop();
      g.timer = null;
      if (!g.rnds.length) g.phase = 'build';
      break;
    }
    case 'report': {
      const R = g.rnds[a.r] || fail('Unknown round.');
      const m = R.pairs[a.m] || fail('Unknown match.');
      if (m.b == null) fail('Byes are automatic.');
      if (!host && a.by !== m.a && a.by !== m.b) fail('Only the two players in this match (or the host) can report it.');
      if (!host && a.r !== g.rnds.length - 1) fail('Only the host can change an earlier round.');
      if (g.phase === 'done' && !host) fail('The event is over. Ask the host to fix results.');
      const ga = Number(a.ga), gb = Number(a.gb);
      if (!validResult(g.bestOf, ga, gb)) fail('That result is not valid for this match type.');
      Object.assign(m, { ga, gb, by: host && a.by == null ? 'host' : a.by, at: now });
      break;
    }
    case 'clear': {
      const m = g.rnds[a.r]?.pairs[a.m] || fail('Unknown match.');
      if (m.b == null) fail('Byes are automatic.');
      if (!host && (a.by !== m.a && a.by !== m.b || a.r !== g.rnds.length - 1)) fail('Only the players in this match or the host can clear it.');
      if (g.phase === 'done' && !host) fail('The event is over.');
      m.ga = m.gb = null; delete m.by; delete m.at;
      break;
    }
    case 'timer': {
      needHost();
      const t = g.timer;
      if (a.op === 'start') {
        const ms = int(a.min, 1, 180, g.roundMin) * 60000;
        g.timer = { label: str(a.label, 40) || 'Timer', end: now + ms, paused: null, dur: ms };
      } else if (a.op === 'pause' && t && t.paused == null) t.paused = Math.max(0, t.end - now);
      else if (a.op === 'resume' && t && t.paused != null) { t.end = now + t.paused; t.paused = null; }
      else if (a.op === 'add' && t) { const ms = int(a.min, -30, 60, 1) * 60000; if (t.paused != null) t.paused = Math.max(0, t.paused + ms); else t.end = Math.max(now, t.end) + ms; }
      else if (a.op === 'stop') g.timer = null;
      break;
    }
    case 'finish': {
      needHost();
      if (!cur || !roundDone(cur)) fail('Finish entering this round first.');
      g.phase = 'done';
      g.timer = null;
      break;
    }
    case 'reopen': {
      needHost();
      if (g.phase !== 'done') fail('The event is still running.');
      g.phase = 'play';
      break;
    }
    case 'reset': {
      needHost();
      g.rnds = []; g.pickNow = null; g.timer = null; g.phase = 'setup';
      g.players.forEach(p => { p.dropped = false; });
      break;
    }
    default: fail('Unknown action.');
  }
  g.v++;
  return out;
}

export const PHASE_LABEL = { setup: 'Waiting for players', draft: 'Drafting', build: 'Building decks', play: 'Playing', done: 'Final results' };
