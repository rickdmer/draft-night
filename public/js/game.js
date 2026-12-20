import { $, $$, esc, api, store, hostKey, rememberGame, toast, copy, mmss, reveal, appearOnce } from './ui.js';
import * as C from './core.js';

const params = new URLSearchParams(location.search);
const id = (params.get('game') || '').toLowerCase().trim();
const hm = location.hash.match(/host=([a-z0-9]+)/i);
if (id && hm) { store.set(`dn:key:${id}`, hm[1]); history.replaceState(null, '', location.pathname + location.search); }

let G = null, host = false, offset = 0, me = store.get(`dn:me:${id}`), busy = 0, hostDirty = false, qrShown = false;
const openEdits = new Set();
const now = () => Date.now() + offset;
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
const shareUrl = () => `${location.origin}/game?game=${id}`;

// ---------- data ----------

async function load(full = false) {
  const d = await api(`/api/games/${encodeURIComponent(id)}${G && !full ? `?v=${G.v}` : ''}`, { key: hostKey(id) });
  offset = d.now - Date.now();
  const hostChanged = d.host !== host;
  host = d.host;
  if (!d.same) { G = d.g; rememberGame(G, host ? { host: true } : {}); render(); }
  else if (hostChanged) render();
}

async function act(a, quiet) {
  busy++;
  try {
    const d = await api(`/api/games/${encodeURIComponent(id)}`, { method: 'POST', body: a, key: hostKey(id) });
    offset = d.now - Date.now();
    G = d.g; host = d.host;
    if (d.you) { me = d.you; store.set(`dn:me:${id}`, me); }
    render();
    if (!quiet) navigator.vibrate?.(15);
    return d;
  } catch (e) { toast(e.message); throw e; }
  finally { busy--; }
}

// ---------- helpers ----------

const isMe = pid => pid && pid === me;
const N = pid => esc(C.nameOf(G, pid));
const myPlayer = () => G.players.find(p => p.id === me);
const curRound = () => G.rnds[G.rnds.length - 1];
const roundDone = R => R && R.pairs.every(m => m.ga != null);
const editing = el => el.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
const fmtLabel = () => G.format === 'sealed' ? 'Prerelease sealed' : C.pickFor(G) === 2 ? 'Pick-Two draft' : 'Booster draft';
const reporter = m => m.by == null ? '' : m.by === 'host' ? 'the host' : C.nameOf(G, m.by);
const ROT = `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v4h-4"/></svg>`;
const ROT_CCW = ROT.replace('aria-hidden="true"', 'aria-hidden="true" style="transform:scaleX(-1)"');

// ---------- render ----------

function render() {
  if (!G) return;
  document.title = `${G.set} · Draft night`;
  $('#phase').textContent = C.PHASE_LABEL[G.phase];
  $('#codechip').textContent = `Code ${G.id}`;
  $('#hostchip').hidden = !host;
  $('#title').textContent = G.set;
  const n = C.headCount(G);
  $('#sub').textContent = `${fmtLabel()} · ${n} player${n === 1 ? '' : 's'} · best of ${G.bestOf} · ${C.roundsFor(G)} rounds`;
  $('#sharebtns').hidden = false;
  if (!editing($('#mebar'))) renderMe();
  renderTimer();
  if (!editing($('#main'))) renderMain();
  renderStandings();
  if (!editing($('#plan'))) renderPlan();
  $('#hostP').hidden = !host;
  if (host && !hostDirty && !editing($('#hostc'))) renderHost();
  appearOnce($('#heroDyn'));
  appearOnce($('#timer'));
  reveal($('#mebar'));
  reveal($('#main'));
  if (!$('#standSec').hidden) appearOnce($('#standSec'));
  if (host) appearOnce($('#hostP'));
}

function renderMe() {
  const el = $('#mebar');
  const p = myPlayer();
  const running = G.phase !== 'setup';
  const canJoin = G.phase !== 'play' && G.phase !== 'done';
  if (p) {
    el.innerHTML = `<div class="inline" data-k="me:you:${p.id}"><span>You're <b>${esc(p.name)}</b>${p.late && G.format === 'draft' ? ' (late arrival: sealed pool)' : ''}.</span><button class="btn sm" data-act="notme">Not you?</button></div>`;
    return;
  }
  const opts = G.players.map(q => `<option value="${q.id}">${esc(q.name)}</option>`).join('');
  const pick = (big) => G.players.length ? (big
    ? `<div class="cta"><label for="pickme">Who are you?</label><select id="pickme"><option value="">Pick your name…</option>${opts}</select></div>`
    : `<div><label class="f" for="pickme">Already joined on another device?</label><div class="inline"><select id="pickme"><option value="">Pick your name…</option>${opts}</select></div></div>`) : '';
  const join = (big) => canJoin ? (big
    ? `<form class="cta" data-form="join"><label for="jname">Here to play? Add your name.</label><div class="inline"><input type="text" id="jname" maxlength="24" placeholder="Your name" autocomplete="nickname"><button class="btn pri" type="submit">Join game</button></div></form>`
    : `<form data-form="join"><label class="f" for="jname">Just arrived and not on the list?</label><div class="inline"><input type="text" id="jname" maxlength="24" placeholder="Your name" autocomplete="nickname"><button class="btn" type="submit">Join late</button></div></form>`) : '';
  el.innerHTML = `<div class="stack" data-k="me:${running ? 'pick' : 'join'}">${running ? pick(true) + join(false) : join(true) + pick(false)}</div>`;
}

function renderTimer() {
  const el = $('#timer');
  if (!G) return;
  const t = G.timer;
  const left = C.timerLeft(t, now());
  const ctl = host && t ? `<div class="btns tight">${t.paused != null ? '<button class="btn sm" data-act="timer" data-op="resume">Resume</button>' : '<button class="btn sm" data-act="timer" data-op="pause">Pause</button>'}<button class="btn sm" data-act="timer" data-op="add" data-min="1">+1 min</button><button class="btn sm" data-act="timer" data-op="add" data-min="5">+5</button><button class="btn sm" data-act="timer" data-op="stop">Stop</button></div>` : '';
  if (!t) {
    el.className = 'timer';
    el.dataset.sig = '';
    el.innerHTML = `<span class="lbl">No timer running</span><span class="t" style="opacity:.45">0:00</span><span class="small" style="color:var(--heroMute)">${host ? 'Rounds start their timer automatically. You can also start one in Host controls.' : 'The host starts the clock each round.'}</span>`;
    return;
  }
  const over = left <= 0;
  const isRound = /^Round/.test(t.label);
  const sig = `${t.label}|${t.paused}|${over}|${host}`;
  if (el.dataset.sig !== sig) {
    el.dataset.sig = sig;
    el.innerHTML = `<span class="lbl">${esc(t.label)}${t.paused != null ? ' · paused' : ''}</span><span class="t" id="tleft"></span><span class="small" id="tmsg" style="color:var(--heroMute)"></span>${ctl}`;
  }
  el.className = 'timer' + (over ? ' over' : '');
  $('#tleft').textContent = mmss(left);
  $('#tmsg').textContent = over
    ? (isRound ? "Time. The active player finishes this turn, then play 5 more turns. Still tied on games? It's a draw." : 'Time is up.')
    : t.paused != null ? 'Paused by the host.' : `Ends at ${new Date(t.end - offset).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

function playerList(opts = {}) {
  const late = G.format === 'draft';
  return `<ol class="plist">${G.players.map((p, i) => `
    <li data-k="p:${p.id}"${p.dropped ? ' style="opacity:.55"' : ''}>
      <span class="ord">${i + 1}.</span><span class="nm">${esc(p.name)}</span>
      ${isMe(p.id) ? '<span class="chip you">You</span>' : ''}
      ${late && p.late ? `<span class="chip">Late: ${G.pool}-pack sealed pool</span>` : ''}
      ${p.dropped ? '<span class="chip">Dropped</span>' : ''}
      ${host && opts.controls ? `<span class="btns tight">
        ${opts.order ? `<button class="btn sm" data-act="move" data-id="${p.id}" data-dir="-1" aria-label="Move ${esc(p.name)} earlier" ${i ? '' : 'disabled'}>↑</button><button class="btn sm" data-act="move" data-id="${p.id}" data-dir="1" aria-label="Move ${esc(p.name)} later" ${i < G.players.length - 1 ? '' : 'disabled'}>↓</button>` : ''}
        ${late && opts.late ? `<button class="btn sm" data-act="late" data-id="${p.id}">${p.late ? 'Draft with the pod' : 'Make late'}</button>` : ''}
        ${opts.remove ? `<button class="btn sm" data-act="remove" data-id="${p.id}">Remove</button>` : ''}
        ${opts.drop ? `<button class="btn sm" data-act="drop" data-id="${p.id}">${p.dropped ? 'Undrop' : 'Drop'}</button>` : ''}
      </span>` : ''}
    </li>`).join('')}</ol>`;
}

const addForm = where => host ? `<form class="inline" data-form="add" data-where="${where}"><input type="text" id="aname-${where}" maxlength="24" placeholder="Add a player" aria-label="Player name"><button class="btn" type="submit">Add</button></form>` : '';

function matchCard(r, i, m, mine) {
  if (m.b == null) {
    return `<div class="match${mine ? ' mine' : ''}" data-k="m:${r}:${i}"><div class="sides"><div class="side won" style="grid-column:1/-1"><span class="pn">${N(m.a)}${isMe(m.a) ? ' (you)' : ''}</span><span class="chip win">Bye</span><span class="small">Sits out this round with a free 2–0 win</span></div></div></div>`;
  }
  const done = m.ga != null;
  const aWon = done && m.ga > m.gb, bWon = done && m.gb > m.ga, draw = done && m.ga === m.gb;
  const side = (pid, sc, won, lost) => `<div class="side${won ? ' won' : lost ? ' lost' : ''}"><span class="pn">${N(pid)}${isMe(pid) ? ' (you)' : ''}</span>${won ? '<span class="chip win">Winner</span>' : ''}${done ? `<span class="sc" aria-label="${sc} games">${sc}</span>` : ''}</div>`;
  const status = !done ? 'Waiting for a result.'
    : draw ? `Draw, ${m.ga}–${m.gb}.` : `${N(aWon ? m.a : m.b)} won ${Math.max(m.ga, m.gb)}–${Math.min(m.ga, m.gb)}.`;
  const cur = r === G.rnds.length - 1;
  const can = host || (cur && G.phase === 'play' && (isMe(m.a) || isMe(m.b)));
  let report = '';
  if (can) {
    const bo1 = G.bestOf === 1;
    const scores = bo1 ? [[1, 0]] : [[2, 0], [2, 1], [1, 0]];
    const btn = (ga, gb, label) => `<button data-act="report" data-r="${r}" data-m="${i}" data-a="${ga}" data-b="${gb}" aria-pressed="${m.ga === ga && m.gb === gb}">${label}</button>`;
    const grp = (pid, isA) => bo1
      ? `<div class="who"><div class="res">${btn(isA ? 1 : 0, isA ? 0 : 1, `${N(pid)} won`)}</div></div>`
      : `<div class="who"><span>${N(pid)} won</span><div class="res">${scores.map(([w, l]) => btn(isA ? w : l, isA ? l : w, `${w}–${l}`)).join('')}</div></div>`;
    report = `<div class="report">${grp(m.a, true)}${grp(m.b, false)}<div class="res other">${bo1 ? btn(0, 0, 'Draw') : btn(1, 1, 'Draw 1–1')}${done ? `<button data-act="clear" data-r="${r}" data-m="${i}">Clear result</button>` : ''}</div></div>`;
    // Finished matches keep the buttons out of the way unless it's your own.
    const key = `${r}:${i}`;
    if (done && !mine) report = `<details class="edit" data-key="${key}"${openEdits.has(key) ? ' open' : ''}><summary>Change result</summary>${report}</details>`;
  }
  return `<div class="match${mine ? ' mine' : ''}" data-k="m:${r}:${i}">
    ${mine ? '<div><span class="chip you">Your match</span></div>' : ''}
    <div class="sides">${side(m.a, m.ga, aWon, bWon)}${side(m.b, m.gb, bWon, aWon)}</div>
    <p class="status">${status}${done && m.by != null ? ` Reported by ${esc(reporter(m))}.` : ''}${can && !done ? ' Tap the winner and the score.' : ''}</p>
    ${report}
  </div>`;
}

function renderMain() {
  const el = $('#main');
  const n = C.active(G).length, pack = C.packPlan(G), pick = C.pickFor(G);
  const notes = G.notes ? `<div class="card" data-k="notes"><h3>Notes from the host</h3><p style="white-space:pre-wrap">${esc(G.notes)}</p></div>` : '';
  const warnCount = n < C.MIN_PLAYERS ? `<p class="err">This tool is set up for ${C.MIN_PLAYERS} to ${C.MAX_PLAYERS} players; ${n} have joined so far.</p>` : '';
  const players = (o) => `<div class="card" data-k="players"><h3>Players</h3>${G.players.length ? playerList(o) : '<p class="mute">Nobody yet. Share the link or the QR code.</p>'}${addForm('main')}</div>`;
  let h = '';

  if (G.phase === 'setup') {
    h = `<div class="two">
      <div class="sect">
        <div class="card" data-k="setup-who"><h2>Who's here</h2><p class="mute">In arrival order. ${n % 2 ? 'With an odd count, the last person on this list gets the round-1 bye.' : 'If the count ends up odd, the last to arrive takes the round-1 bye.'}</p>
        ${G.players.length ? playerList({ controls: true, order: true, late: true, remove: true }) : '<p class="mute">Nobody yet. Share the link or the QR code.</p>'}${addForm('main')}</div>
      </div>
      <div class="sect">
        <div class="card" data-k="setup-ready"><h3>${G.format === 'draft' ? 'Ready to draft?' : 'Ready to open packs?'}</h3>
          <p>${n} player${n === 1 ? '' : 's'}${G.format === 'draft' && C.lateCount(G) ? `, ${C.lateCount(G)} on a late sealed pool` : ''}. ${pack.mode === 'bring' ? 'Everyone opens their own kit.' : pack.ok ? `Opens ${pack.used} of ${G.packs} packs, ${pack.left} left for prizes.` : `<span class="err">Needs ${pack.used} packs; you have ${G.packs}.</span>`}</p>
          ${G.format === 'draft' && n ? `<p class="mute small">${pick === 2 ? 'Pick-Two: take two cards from each pack before passing.' : 'One card per pick.'} ${G.perDrafter} packs each. Sit wherever you like.</p>` : ''}
          ${warnCount}
          ${host ? `<div class="btns">${G.format === 'draft' ? `<button class="btn pri" data-act="startDraft" ${n < 2 ? 'disabled' : ''}>Start the draft</button>` : `<button class="btn pri" data-act="startBuild" ${n < 2 ? 'disabled' : ''}>Open packs and start building</button>`}</div>` : '<p class="mute small">The host starts things when everyone is here.</p>'}
        </div>${notes}
      </div></div>`;
  }

  if (G.phase === 'draft') {
    const passes = Array.from({ length: G.perDrafter }, (_, i) => `<div class="pass">${i % 2 ? ROT_CCW : ROT}<span>Pack ${i + 1}: pass ${i % 2 ? 'right (counter-clockwise)' : 'left (clockwise)'}</span></div>`).join('');
    const late = C.active(G).filter(p => p.late);
    h = `<div class="two"><div class="sect">
      <div class="card" data-k="draft-pass"><h2>Draft: take ${pick === 2 ? 'two cards' : 'one card'}, then pass</h2>
        <div class="passes">${passes}</div>
        <p class="mute small">${pick === 2 ? 'Take two cards from each pack before passing it on. When a pack has one card left, the next player takes it.' : "Take one card and pass. Packs come back around in small pods; that's normal."} No talking about picks.</p>
        ${host ? `<div class="btns"><button class="btn pri" data-act="startBuild">Draft's done: start deck building</button></div>` : ''}
      </div>
      ${late.length ? `<div class="card" data-k="draft-late"><h3>Late arrivals</h3><p>${late.map(p => esc(p.name)).join(', ')} ${late.length > 1 ? 'each get' : 'gets'} a ${G.pool}-pack sealed pool and builds while the draft finishes.</p></div>` : ''}
    </div><div class="sect">${players({ controls: true, late: true, remove: true })}${notes}</div></div>`;
  }

  if (G.phase === 'build') {
    h = `<div class="two"><div class="sect">
      <div class="card" data-k="build"><h2>Build your deck</h2><p>40 cards minimum. Basic lands are free; 17 lands and 23 spells is the usual start. Everything else is your sideboard, and you can swap cards between games.</p>${warnCount}
      ${host ? `<div class="btns"><button class="btn pri" data-act="pair" ${n < 2 ? 'disabled' : ''}>Pair round 1</button></div><p class="mute small">Round 1 pairings are random.${n % 2 ? ` Odd count, so ${esc(C.active(G).at(-1)?.name)} (last to arrive) gets the bye.` : ''}</p>` : '<p class="mute small">Pairings show up here when the host starts round 1.</p>'}</div>
    </div><div class="sect">${players({ controls: true, late: true, remove: true })}${notes}</div></div>`;
  }

  if (G.phase === 'play' || G.phase === 'done') {
    const R = curRound(), r = G.rnds.length - 1, total = C.roundsFor(G);
    const mineIdx = R.pairs.findIndex(m => isMe(m.a) || isMe(m.b));
    const done = roundDone(R);
    const parts = [];
    if (G.phase === 'done') {
      const st = C.standings(G).filter(x => !x.dropped);
      const w = st[0];
      parts.push(`<div class="card hl" data-k="done"><h2>${esc(w.name)} wins${st[1] && st[1].mp === w.mp ? ' on tiebreakers' : ''}</h2><p>${w.w}–${w.l}${w.d ? `–${w.d}` : ''} in matches. Final standings and prize packs are below.</p>${host ? '<div class="btns"><button class="btn" data-act="reopen">Reopen the event</button></div>' : ''}</div>`);
    } else if (mineIdx >= 0) {
      parts.push(`<h2 data-k="h-mine-${r}">Your round ${r + 1}</h2>` + matchCard(r, mineIdx, R.pairs[mineIdx], true));
    }
    const others = R.pairs.map((m, i) => (i === mineIdx && G.phase === 'play' ? '' : matchCard(r, i, m, false))).join('');
    parts.push(`<h2 data-k="h-${r}-${mineIdx >= 0 && G.phase === 'play' ? 'o' : 'a'}">Round ${r + 1}${G.phase === 'play' ? ` of ${Math.max(total, r + 1)}` : ''}${mineIdx >= 0 && G.phase === 'play' ? ': other tables' : ''}</h2>`);
    if (others) parts.push(`<div class="ms">${others}</div>`);
    if (host && G.phase === 'play') {
      parts.push(`<div class="btns" data-k="hb">
        ${r + 1 < total ? `<button class="btn pri" data-act="pair" ${done ? '' : 'disabled'}>Pair round ${r + 2}</button>` : `<button class="btn pri" data-act="finish" ${done ? '' : 'disabled'}>Finish the event</button><button class="btn" data-act="pair" ${done ? '' : 'disabled'}>Add an extra round</button>`}
        <button class="btn" data-act="unpair">Undo round ${r + 1} pairings</button>
        ${done ? '' : `<span class="mute small">${R.pairs.filter(m => m.ga == null).length} result(s) still to come.</span>`}</div>`);
    }
    if (G.rnds.length > 1) parts.push(`<details class="panel" data-k="earlier"><summary>Earlier rounds</summary><div class="stack">${G.rnds.slice(0, -1).map((Rx, k) => `<h3>Round ${k + 1}</h3><div class="ms">${Rx.pairs.map((m, i) => matchCard(k, i, m, false)).join('')}</div>`).reverse().join('')}</div></details>`);
    if (notes) parts.push(notes);
    h = parts.join('');
  }
  el.innerHTML = h;
}

function renderStandings() {
  const sec = $('#standSec');
  if (!G.rnds.length) { sec.hidden = true; return; }
  sec.hidden = false;
  const st = C.standings(G);
  const prizes = C.prizesFor(G);
  const final = G.phase === 'done';
  const settled = final || roundDone(curRound());
  let place = 0;
  const rows = st.map(x => {
    const pk = x.dropped ? '' : prizes[place++] || '';
    const notes = settled ? x.notes.map(t => `<span class="tb">${esc(t.key || final ? t.text : `Level with ${t.vs} on points and every tiebreaker so far.`)}</span>`).join('') : '';
    return `<tr class="${isMe(x.id) ? 'me' : ''}"${x.dropped ? ' style="opacity:.55"' : ''}>
      <td class="num" data-l="Place">${x.dropped ? '–' : place}</td>
      <td data-l="Player"><b>${esc(x.name)}</b>${x.dropped ? ' <span class="chip">Dropped</span>' : ''}${notes}</td>
      <td data-l="Record">${x.w}–${x.l}${x.d ? `–${x.d}` : ''}</td><td class="num" data-l="Points">${x.mp}</td>
      <td class="num" data-l="Opp. match-win">${x.opp.length ? C.pct(x.omw) : '–'}</td><td class="num" data-l="Game-win">${x.gw + x.gl ? C.pct(x.gwp) : '–'}</td><td class="num" data-l="Opp. game-win">${x.opp.length ? C.pct(x.ogw) : '–'}</td>
      <td class="num" data-l="Prize packs">${pk}</td></tr>`;
  }).join('');
  const anyTie = settled && st.some(x => x.notes.length);
  sec.innerHTML = `<h2>${final ? 'Final standings' : settled ? `Standings after round ${G.rnds.length}` : `Standings (round ${G.rnds.length} in progress)`}</h2>
    <div class="tw"><table class="stk"><thead><tr><th class="num">#</th><th>Player</th><th>Record</th><th class="num">Points</th><th class="num" title="Opponents' match-win %">Opp. match</th><th class="num" title="Game-win %">Games</th><th class="num" title="Opponents' game-win %">Opp. games</th><th class="num">Prize packs</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="mute small">${anyTie ? 'Tied on points? The grey line under a name says which tiebreaker put them ahead. ' : ''}Ties are broken in this order: opponents' match-win %, game-win %, then opponents' game-win % (each counts as at least 33%; byes don't count as opponents). Match win 3 points, draw 1.${final ? '' : ' Prize packs show the split if the night ended now.'}</p>`;
}

function renderPlan() {
  const p = C.packPlan(G), n = C.headCount(G);
  const prizes = C.prizesFor(G);
  const st = C.timeline(G), tot = st.reduce((a, s) => a + s.min, 0);
  const packLine = p.mode === 'bring' ? `Everyone brings their own ${G.pool}-pack prerelease kit.`
    : p.mode === 'sealed' ? `${n} players × ${G.pool} packs = ${p.used} of ${G.packs} packs.`
    : `${p.drafters} drafter${p.drafters === 1 ? '' : 's'} × ${G.perDrafter} packs${p.late ? ` + ${p.late} late pool${p.late > 1 ? 's' : ''} × ${G.pool}` : ''} = ${p.used} of ${G.packs} packs.`;
  $('#plan').innerHTML = `<div class="stack"><div class="cards">
      <div class="card"><h3>Packs</h3><p>${packLine} ${p.mode === 'bring' ? '' : p.ok ? `<b class="k">${p.left} left over.</b>` : `<span class="err">${-p.left} short.</span>`}</p></div>
      <div class="card"><h3>Prize packs</h3><p>${prizes.length ? prizes.map((x, i) => `${ORD[i]} ${x}`).join(' · ') : 'None left over. Everyone keeps what they open.'}${Array.isArray(G.prizes) ? ' (set by the host)' : ''}</p></div>
      <div class="card"><h3>Matches</h3><p>Best of ${G.bestOf}, ${G.roundMin} minutes, ${C.roundsFor(G)} rounds of Swiss. ${n % 2 ? 'Odd count, so one bye per round.' : ''}</p></div>
    </div>
    <h3>Timeline</h3><div class="tl">${st.map(s => `<div class="row"><span>${s.label}<small>${C.clock(G.start, s.at)} – ${C.clock(G.start, s.at + s.min)}</small></span><div class="bar"><i class="${s.play ? 'g' : ''}" style="left:${(s.at / tot) * 100}%;width:${(s.min / tot) * 100}%"></i></div></div>`).join('')}</div>
    <p class="mute small">Planned finish around ${C.clock(G.start, tot)}. <a href="/rules">House rules</a></p></div>`;
}

function renderHost() {
  const el = $('#hostc');
  const lockedPick = G.pickNow != null;
  const seg = (k, opts) => `<div class="seg" data-hk="${k}">${opts.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${String(G[k]) === String(v)}">${t}</button>`).join('')}</div>`;
  el.innerHTML = `<div class="stack">
    <div class="stack" style="gap:8px"><h3>Timer</h3><div class="btns tight">
      <button class="btn sm" data-act="timer" data-op="start" data-min="${G.roundMin}" data-label="Round ${Math.max(1, G.rnds.length)}">Start round timer (${G.roundMin} min)</button>
      <button class="btn sm" data-act="timer" data-op="start" data-min="${C.buildMinFor(G)}" data-label="Deck building">Deck building (${C.buildMinFor(G)} min)</button>
      <button class="btn sm" data-act="timer" data-op="start" data-min="10" data-label="Break">10-minute break</button>
    </div></div>
    <div class="stack" style="gap:8px"><h3>Players</h3>${playerList({ controls: true, order: !G.rnds.length, late: G.format === 'draft' && G.phase !== 'play' && G.phase !== 'done', remove: !G.rnds.length, drop: G.rnds.length > 0 })}${addForm('host')}</div>
    <form data-form="settings" class="stack">
      <h3>Settings</h3>
      <div class="fields">
        <div><label class="f" for="h_set">Set</label><input type="text" id="h_set" name="set" maxlength="60" value="${esc(G.set)}"></div>
        <div><span class="f">Match length</span>${seg('bestOf', [[3, 'Best of 3'], [1, 'Best of 1']])}</div>
        <div><label class="f" for="h_roundMin">Minutes per round</label><input type="number" id="h_roundMin" name="roundMin" min="10" max="120" value="${G.roundMin}"></div>
        <div><span class="f">Rounds</span>${seg('rounds', [['auto', `Auto (${C.roundsFor({ ...G, rounds: 'auto' })})`], [2, '2'], [3, '3'], [4, '4'], [5, '5']])}</div>
        ${G.format === 'draft' ? `<div><span class="f">Cards per pick${lockedPick ? ' (locked once drafting starts)' : ''}</span>${lockedPick ? `<p>${G.pickNow === 2 ? 'Two' : 'One'}</p>` : seg('pick', [['auto', 'Auto'], [1, 'One'], [2, 'Two']])}</div>` : ''}
        <div><label class="f" for="h_packs">Packs on hand</label><input type="number" id="h_packs" name="packs" min="0" max="300" value="${G.packs}"></div>
        ${G.format === 'draft' ? `<div><label class="f" for="h_per">Packs per drafter</label><input type="number" id="h_per" name="perDrafter" min="1" max="5" value="${G.perDrafter}"></div>` : ''}
        <div><label class="f" for="h_pool">${G.format === 'draft' ? 'Late-arrival pool size' : 'Packs per sealed pool'}</label><input type="number" id="h_pool" name="pool" min="2" max="10" value="${G.pool}"></div>
        <div><label class="f" for="h_prizes">Prize packs by place (blank = auto)</label><input type="text" id="h_prizes" name="prizes" placeholder="${esc(C.autoPrizes(Math.max(0, C.packPlan(G).left), C.headCount(G)).join(', ') || 'none')}" value="${Array.isArray(G.prizes) ? G.prizes.join(', ') : ''}"></div>
        <div><label class="f" for="h_start">Start time</label><input type="time" id="h_start" name="start" value="${G.start}"></div>
      </div>
      <div><label class="f" for="h_notes">Notes for players</label><textarea id="h_notes" name="notes" maxlength="600">${esc(G.notes)}</textarea></div>
      <div class="btns"><button class="btn pri" type="submit">Save settings</button><button class="btn" type="button" data-act="hostcancel">Discard changes</button></div>
    </form>
    <div class="stack" style="gap:8px"><h3>Host on another device</h3><p class="mute small">This link includes your host key. Keep it to yourself.</p><div><button class="btn sm" data-act="hostlink">Copy host link</button></div></div>
    <div class="stack" style="gap:8px"><h3>Start over</h3><p class="mute small">Clears rounds and results but keeps the player list.</p><div><button class="btn sm" data-act="reset">Reset event</button></div></div>
  </div>`;
}

// ---------- QR ----------

function loadScript(src) {
  return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
}
async function toggleQR(btn) {
  const box = $('#qr');
  qrShown = !qrShown;
  btn.setAttribute('aria-expanded', String(qrShown));
  box.hidden = !qrShown;
  if (!qrShown || box.dataset.done) return;
  try {
    if (!window.qrcode) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js');
    const q = window.qrcode(0, 'M'); q.addData(shareUrl()); q.make();
    box.innerHTML = `<div><div class="qr"><img alt="QR code for ${esc(shareUrl())}" src="${q.createDataURL(8, 2)}"></div></div><p class="small" style="color:var(--heroMute)">${esc(shareUrl())}</p>`;
    box.dataset.done = '1';
  } catch { box.innerHTML = `<p>${esc(shareUrl())}</p>`; }
}

// ---------- events ----------

document.addEventListener('click', async e => {
  const hs = e.target.closest('.seg[data-hk] button');
  if (hs) { $$('button', hs.parentElement).forEach(b => b.setAttribute('aria-pressed', String(b === hs))); hostDirty = true; return; }
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const d = b.dataset, a = d.act;
  try {
    switch (a) {
      case 'share':
        if (navigator.share) { try { await navigator.share({ title: G.set, text: `Join our ${G.set} game`, url: shareUrl() }); } catch {} }
        else copy(shareUrl(), 'Game link copied');
        break;
      case 'qr': toggleQR(b); break;
      case 'notme': me = null; store.del(`dn:me:${id}`); render(); break;
      case 'move': await act({ type: 'move', id: d.id, dir: Number(d.dir) }, true); break;
      case 'late': await act({ type: 'late', id: d.id }); break;
      case 'remove':
        if (!d.armed) { d.armed = '1'; b.textContent = 'Tap to confirm'; setTimeout(() => { if (b.isConnected) { delete d.armed; b.textContent = 'Remove'; } }, 3000); return; }
        await act({ type: 'remove', id: d.id }); break;
      case 'drop': await act({ type: 'drop', id: d.id }); break;
      case 'startDraft': await act({ type: 'startDraft' }); break;
      case 'startBuild': await act({ type: 'startBuild' }); break;
      case 'pair': await act({ type: 'pair' }); window.scrollTo({ top: $('#main').offsetTop - 10, behavior: 'smooth' }); break;
      case 'unpair': await act({ type: 'unpair' }); break;
      case 'finish': await act({ type: 'finish' }); break;
      case 'reopen': await act({ type: 'reopen' }); break;
      case 'report': {
        const m = G.rnds[d.r].pairs[d.m];
        await act({ type: 'report', r: Number(d.r), m: Number(d.m), ga: Number(d.a), gb: Number(d.b), by: host && !isMe(m.a) && !isMe(m.b) ? undefined : me });
        toast('Result saved'); break;
      }
      case 'clear': await act({ type: 'clear', r: Number(d.r), m: Number(d.m), by: me }); break;
      case 'timer': await act({ type: 'timer', op: d.op, min: Number(d.min || 0), label: d.label }, true); break;
      case 'hostlink': copy(`${shareUrl()}#host=${hostKey(id)}`, 'Host link copied'); break;
      case 'hostcancel': hostDirty = false; renderHost(); break;
      case 'reset':
        if (!d.armed) { d.armed = '1'; b.textContent = 'Tap again to reset'; setTimeout(() => { if (b.isConnected) { delete d.armed; b.textContent = 'Reset event'; } }, 3000); return; }
        await act({ type: 'reset' }); break;
    }
  } catch {}
});

document.addEventListener('change', e => {
  if (e.target.id === 'pickme' && e.target.value) { me = e.target.value; store.set(`dn:me:${id}`, me); e.target.blur(); render(); }
});
document.addEventListener('input', e => { if (e.target.closest('[data-form="settings"]')) hostDirty = true; });
document.addEventListener('toggle', e => {
  const d = e.target;
  if (d.matches?.('details.edit')) d.open ? openEdits.add(d.dataset.key) : openEdits.delete(d.dataset.key);
}, true);

document.addEventListener('submit', async e => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  try {
    if (f.dataset.form === 'join') {
      const name = $('#jname').value.trim();
      if (!name) return toast('Type your name first');
      $('#jname').blur();
      await act({ type: 'join', name });
      toast(`Welcome, ${name}`);
    } else if (f.dataset.form === 'add') {
      const where = f.dataset.where, inp = $(`#aname-${where}`), name = inp.value.trim();
      if (!name) return;
      inp.blur();
      try { await act({ type: 'add', name }, true); }
      finally {
        // The list re-renders after adding; put the cursor back in the box
        // so the host can type the next name straight away.
        const again = $(`#aname-${where}`);
        if (again) { if (again.value === name) again.value = ''; again.focus(); }
      }
    } else if (f.dataset.form === 'settings') {
      const s = Object.fromEntries(new FormData(f).entries());
      $$('.seg[data-hk]', f).forEach(g => { const on = $('button[aria-pressed="true"]', g); if (on) s[g.dataset.hk] = on.dataset.v; });
      if (s.prizes != null && !s.prizes.trim()) s.prizes = 'auto';
      document.activeElement?.blur();
      hostDirty = false;
      await act({ type: 'settings', settings: s });
      toast('Settings saved');
    }
  } catch {}
});

// ---------- boot ----------

async function boot() {
  if (!id) { showError('No game code in this link.'); return; }
  try { await load(true); }
  catch (e) { showError(e.status === 404 ? `No game with the code “${id}”. It may have expired.` : e.message); return; }
  setInterval(() => { if (!document.hidden && !busy) load().catch(() => {}); }, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load().catch(() => {}); });
  setInterval(renderTimer, 500);
}

function showError(msg) {
  $('#title').textContent = 'Game not found';
  $('#sub').textContent = msg;
  $('#phase').textContent = 'Error';
  $('#timer').hidden = true;
  appearOnce($('#heroDyn'));
  $('#main').innerHTML = '<div class="btns"><a class="btn pri" href="/new">Start a new game</a><a class="btn" href="/">Home</a></div>';
}

boot();
