import { $, $$, esc, api, store, hostKey, rememberGame, toast, copy, mmss, setPalette, syncSeg } from './ui.js';
import * as C from './core.js';

const params = new URLSearchParams(location.search);
const id = (params.get('game') || '').toLowerCase().trim();
const hm = location.hash.match(/host=([a-z0-9]+)/i);
if (id && hm) { store.set(`dn:key:${id}`, hm[1]); history.replaceState(null, '', location.pathname + location.search); }

let G = null, host = false, offset = 0, me = store.get(`dn:me:${id}`), busy = 0, hostDirty = false, qrShown = false;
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

function resultText(m) {
  if (m.b == null) return `${N(m.a)} has the bye (counts as a 2–0 win)`;
  if (m.ga == null) return 'Waiting for a result';
  if (m.ga === m.gb) return `Draw, ${m.ga}–${m.gb}`;
  const [w, s] = m.ga > m.gb ? [m.a, `${m.ga}–${m.gb}`] : [m.b, `${m.gb}–${m.ga}`];
  return `${N(w)} won ${s}`;
}
const reporter = m => m.by == null ? '' : m.by === 'host' ? 'host' : C.nameOf(G, m.by);

// ---------- render ----------

function render() {
  if (!G) return;
  setPalette(G.palette);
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
  renderDiagram();
  if (!editing($('#main'))) renderMain();
  renderStandings();
  if (!editing($('#plan'))) renderPlan();
  $('#hostP').hidden = !host;
  if (host && !hostDirty && !editing($('#hostc'))) renderHost();
}

function renderMe() {
  const el = $('#mebar');
  const p = myPlayer();
  const joinable = G.phase !== 'play' && G.phase !== 'done';
  if (p) {
    el.innerHTML = `<p style="margin:0">You're <b>${esc(p.name)}</b>${p.late && G.format === 'draft' ? ' (late arrival: sealed pool)' : ''}. <button class="btn sm" data-act="notme">Not you?</button></p>`;
    return;
  }
  const opts = G.players.map(q => `<option value="${q.id}">${esc(q.name)}</option>`).join('');
  el.innerHTML = (joinable ? `
    <form class="btns" data-form="join" style="margin:0 0 10px">
      <label class="f" for="jname" style="flex-basis:100%;margin:0;color:var(--heroMute)">Here to play? Add your name.</label>
      <input type="text" id="jname" maxlength="24" placeholder="Your name" style="max-width:14em" autocomplete="nickname">
      <button class="btn pri" type="submit">Join game</button>
    </form>` : '') + (G.players.length ? `
    <div class="btns" style="margin:0;align-items:center">
      <label class="f" for="pickme" style="margin:0;color:var(--heroMute)">${joinable ? 'Already joined?' : 'Pick your name to report results:'}</label>
      <select id="pickme" style="max-width:14em;width:auto"><option value="">Choose…</option>${opts}</select>
    </div>` : '');
}

function renderTimer() {
  const el = $('#timer');
  if (!G) return;
  const t = G.timer;
  const left = C.timerLeft(t, now());
  const ctl = host && t ? `<div class="btns" style="margin-top:6px">${t.paused != null ? '<button class="btn sm" data-act="timer" data-op="resume">Resume</button>' : '<button class="btn sm" data-act="timer" data-op="pause">Pause</button>'}<button class="btn sm" data-act="timer" data-op="add" data-min="1">+1 min</button><button class="btn sm" data-act="timer" data-op="add" data-min="5">+5</button><button class="btn sm" data-act="timer" data-op="stop">Stop</button></div>` : '';
  if (!t) {
    el.className = 'timer';
    el.innerHTML = `<span class="lbl">No timer running</span><span class="t" style="opacity:.5">–:––</span><span class="small" style="color:var(--heroMute)">${host ? 'Rounds start their timer automatically. You can also start one in Host controls.' : 'The host starts the clock each round.'}</span>`;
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

function renderDiagram() {
  const seats = G.seats && G.format === 'draft' ? G.seats.filter(pid => G.players.some(p => p.id === pid && !p.dropped)) : null;
  const R = curRound();
  let order = seats ? [...seats] : C.active(G).map(p => p.id);
  if (seats && R) C.active(G).forEach(p => { if (!order.includes(p.id)) order.push(p.id); });
  const box = $('#diagram');
  if (order.length < 2 || (!seats && !R)) { box.hidden = true; return; }
  box.hidden = false;
  const n = order.length, c = 170, Rr = 124, sr = 33;
  const pos = k => { const a = (-90 + (k * 360) / n) * Math.PI / 180; return [c + Rr * Math.cos(a), c + Rr * Math.sin(a)]; };
  const at = {}; order.forEach((pid, k) => (at[pid] = k));
  const bye = R?.pairs.find(m => m.b == null)?.a;
  let s = `<circle cx="${c}" cy="${c}" r="82" fill="var(--table)"/><circle cx="${c}" cy="${c}" r="75" fill="none" stroke="var(--tableInk)" stroke-opacity=".15" stroke-width="3"/>`;
  if (seats && G.phase === 'draft') {
    s += `<path d="M ${c + 50} ${c - 34} A 60 60 0 0 1 ${c + 50} ${c + 34}" fill="none" stroke="var(--tableInk)" stroke-opacity=".45" stroke-width="3"/><path d="M ${c + 41} ${c + 30} L ${c + 50} ${c + 35} L ${c + 54} ${c + 25}" fill="none" stroke="var(--tableInk)" stroke-opacity=".45" stroke-width="3" stroke-linejoin="round"/>`;
  }
  if (R) R.pairs.forEach(m => {
    if (m.b == null || at[m.a] == null || at[m.b] == null) return;
    const [x1, y1] = pos(at[m.a]), [x2, y2] = pos(at[m.b]);
    s += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--hi2)" stroke-width="${isMe(m.a) || isMe(m.b) ? 6 : 4}" stroke-linecap="round" stroke-opacity="${m.ga != null ? .45 : 1}"/>`;
  });
  order.forEach((pid, k) => {
    const [x, y] = pos(k);
    const p = G.players.find(q => q.id === pid);
    const nm = p.name.length > 8 ? p.name.slice(0, 7) + '…' : p.name;
    const isBye = pid === bye;
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${sr}" fill="${isBye ? 'var(--hi2)' : '#fff'}" stroke="var(--tableInk)" stroke-width="${isMe(pid) ? 4 : 2}"/>`;
    s += `<text x="${x.toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-family="Figtree,sans-serif" font-size="13" font-weight="700" fill="#14202a">${seats && at[pid] < seats.length ? `Seat ${k + 1}` : isBye ? 'bye' : p.late ? 'late' : ''}</text>`;
    s += `<text x="${x.toFixed(1)}" y="${(y + 13).toFixed(1)}" text-anchor="middle" font-family="Figtree,sans-serif" font-size="14" fill="#14202a">${esc(nm)}</text>`;
  });
  $('#tbl').innerHTML = s;
  $('#tcap').textContent = R
    ? `Lines join round ${G.rnds.length} opponents${bye ? `; ${C.nameOf(G, bye)} has the bye` : ''}. Faded lines are finished.`
    : `Numbered clockwise from the top. Pass packs 1 and 3 left (clockwise), pack 2 right.`;
}

function playerList(opts = {}) {
  const late = G.format === 'draft';
  return `<ol class="plist">${G.players.map((p, i) => `
    <li${p.dropped ? ' style="opacity:.55"' : ''}>
      <span class="ord">${i + 1}.</span><span class="nm">${esc(p.name)}</span>
      ${isMe(p.id) ? '<span class="chip you">You</span>' : ''}
      ${late && p.late ? `<span class="chip">Late: ${G.pool}-pack sealed pool</span>` : ''}
      ${p.dropped ? '<span class="chip">Dropped</span>' : ''}
      ${host && opts.controls ? `<span style="display:flex;gap:6px;flex-wrap:wrap">
        ${opts.order ? `<button class="btn sm" data-act="move" data-id="${p.id}" data-dir="-1" aria-label="Move ${esc(p.name)} earlier" ${i ? '' : 'disabled'}>↑</button><button class="btn sm" data-act="move" data-id="${p.id}" data-dir="1" aria-label="Move ${esc(p.name)} later" ${i < G.players.length - 1 ? '' : 'disabled'}>↓</button>` : ''}
        ${late && opts.late ? `<button class="btn sm" data-act="late" data-id="${p.id}">${p.late ? 'Seat in draft' : 'Make late'}</button>` : ''}
        ${opts.remove ? `<button class="btn sm" data-act="remove" data-id="${p.id}">Remove</button>` : ''}
        ${opts.drop ? `<button class="btn sm" data-act="drop" data-id="${p.id}">${p.dropped ? 'Undrop' : 'Drop'}</button>` : ''}
      </span>` : ''}
    </li>`).join('')}</ol>`;
}

const addForm = () => host ? `<form class="btns" data-form="add" style="margin-top:12px"><input type="text" id="aname" maxlength="24" placeholder="Add a player" style="max-width:14em" aria-label="Player name"><button class="btn" type="submit">Add</button></form>` : '';

function matchCard(r, i, m, mine) {
  const cur = r === G.rnds.length - 1;
  const can = m.b != null && (host || (cur && G.phase === 'play' && (isMe(m.a) || isMe(m.b))));
  const opts = C.resultOptions(G.bestOf);
  return `<div class="match${mine ? ' mine' : ''}">
    <div class="vs"><span>${N(m.a)}</span>${m.b != null ? `<span class="mute">vs</span><span>${N(m.b)}</span>` : ''}${mine ? '<span class="chip you">Your match</span>' : ''}</div>
    <div class="${m.ga != null && m.b != null ? '' : 'mute'}">${resultText(m)}${m.by != null && m.b != null ? ` <span class="mute small">· reported by ${esc(reporter(m))}</span>` : ''}</div>
    ${can ? `<div><span class="small mute">Games won, ${N(m.a)} first:</span><div class="res" role="group" aria-label="Result for ${N(m.a)} against ${N(m.b)}">${opts.map(([t, a, b]) => `<button data-act="report" data-r="${r}" data-m="${i}" data-a="${a}" data-b="${b}" aria-pressed="${m.ga === a && m.gb === b}">${t}</button>`).join('')}${m.ga != null ? `<button data-act="clear" data-r="${r}" data-m="${i}">Clear</button>` : ''}</div></div>` : ''}
  </div>`;
}

function renderMain() {
  const el = $('#main');
  const n = C.active(G).length, pack = C.packPlan(G), pick = C.pickFor(G);
  const notes = G.notes ? `<div class="card"><h3>Notes from the host</h3><p style="white-space:pre-wrap;margin:0">${esc(G.notes)}</p></div>` : '';
  const warnCount = n < C.MIN_PLAYERS ? `<p class="err">This tool is set up for ${C.MIN_PLAYERS} to ${C.MAX_PLAYERS} players; ${n} have joined so far.</p>` : '';
  let h = '';

  if (G.phase === 'setup') {
    h = `<div class="two"><div class="sect">
      <h2 style="margin:0">Who's here</h2>
      <p class="mute" style="margin:0">In arrival order. ${n % 2 ? 'With an odd count, the last person on this list gets the round-1 bye.' : 'Join as you arrive; the last to arrive takes the round-1 bye if the count ends up odd.'}</p>
      ${G.players.length ? playerList({ controls: true, order: true, late: true, remove: true }) : '<p class="mute">Nobody yet. Share the link or the QR code.</p>'}
      ${addForm()}
    </div><div class="sect">
      <div class="card"><h3>${G.format === 'draft' ? 'Ready to draft?' : 'Ready to open packs?'}</h3>
        <p>${n} player${n === 1 ? '' : 's'}${G.format === 'draft' && C.lateCount(G) ? `, ${C.lateCount(G)} on a late sealed pool` : ''}. ${pack.mode === 'bring' ? 'Everyone opens their own kit.' : pack.ok ? `Opens ${pack.used} of ${G.packs} packs, ${pack.left} left for prizes.` : `<span class="err">Needs ${pack.used} packs; you have ${G.packs}.</span>`}</p>
        ${G.format === 'draft' && n ? `<p class="mute small">${pick === 2 ? 'Pick-Two: take two cards from each pack before passing.' : 'One card per pick.'} ${G.perDrafter} packs each.</p>` : ''}
        ${warnCount}
        ${host ? `<div class="btns">${G.format === 'draft' ? `<button class="btn pri" data-act="startDraft" ${n < 2 ? 'disabled' : ''}>Start the draft</button>` : `<button class="btn pri" data-act="startBuild" ${n < 2 ? 'disabled' : ''}>Open packs and start building</button>`}</div>` : '<p class="mute small" style="margin:0">The host starts things when everyone is here.</p>'}
      </div>${notes}
    </div></div>`;
  }

  if (G.phase === 'draft') {
    const packsTxt = Array.from({ length: G.perDrafter }, (_, i) => `<li><b>Pack ${i + 1}:</b> pass ${i % 2 ? 'right' : 'left (clockwise)'}</li>`).join('');
    const late = C.active(G).filter(p => p.late);
    h = `<div class="two"><div class="sect">
      <div class="card"><h2>Draft: take ${pick === 2 ? 'two cards' : 'one card'}, then pass</h2>
        <ul style="margin:0 0 10px;padding-left:1.2em">${packsTxt}</ul>
        <p class="mute small" style="margin:0">${pick === 2 ? "Take two cards from each pack before passing it on. When a pack has one card left, the next player takes it." : 'Take one card and pass. Packs come back around in small pods; that\'s normal.'} No talking about picks.</p>
      </div>
      <div class="card"><h3>Seats</h3><p style="margin:0">${G.seats.map((pid, k) => `<span style="white-space:nowrap">${k + 1}. ${N(pid)}${isMe(pid) ? ' (you)' : ''}</span>`).join(' · ')}</p></div>
      ${late.length ? `<div class="card"><h3>Late arrivals</h3><p style="margin:0">${late.map(p => esc(p.name)).join(', ')} ${late.length > 1 ? 'each get' : 'gets'} a ${G.pool}-pack sealed pool and builds while the draft finishes.</p></div>` : ''}
      ${host ? `<div class="btns"><button class="btn pri" data-act="startBuild">Draft's done: start deck building</button><button class="btn" data-act="reseat">Reshuffle seats</button></div>` : ''}
    </div><div class="sect">
      <h3 style="margin:0">Players</h3>${playerList({ controls: true, late: true, remove: true })}${addForm()}${notes}
    </div></div>`;
  }

  if (G.phase === 'build') {
    h = `<div class="two"><div class="sect">
      <div class="card"><h2>Build your deck</h2><p>40 cards minimum. Basic lands are free; 17 lands and 23 spells is the usual start. Everything else is your sideboard, and you can swap cards between games.</p>${warnCount}
      ${host ? `<div class="btns"><button class="btn pri" data-act="pair" ${n < 2 ? 'disabled' : ''}>Pair round 1</button></div><p class="mute small">Round 1: ${G.format === 'draft' ? 'opponents sit straight across the table.' : 'random pairings.'} ${n % 2 ? `Odd count, so ${esc(C.active(G).at(-1)?.name)} (last to arrive) gets the bye.` : ''}</p>` : '<p class="mute small" style="margin:0">Pairings show up here when the host starts round 1.</p>'}</div>
    </div><div class="sect"><h3 style="margin:0">Players</h3>${playerList({ controls: true, late: true, remove: true })}${addForm()}${notes}</div></div>`;
  }

  if (G.phase === 'play' || G.phase === 'done') {
    const R = curRound(), r = G.rnds.length - 1, total = C.roundsFor(G);
    const mineIdx = R.pairs.findIndex(m => isMe(m.a) || isMe(m.b));
    const done = roundDone(R);
    let top = '';
    if (G.phase === 'done') {
      const st = C.standings(G).filter(x => !x.dropped);
      const w = st[0];
      top = `<div class="card" style="border:2px solid var(--hi2)"><h2 style="margin-bottom:4px">${esc(w.name)} wins${st[1] && st[1].mp === w.mp ? ' on tiebreakers' : ''}</h2><p style="margin:0">${w.w}–${w.l}${w.d ? `–${w.d}` : ''} in matches. Final standings and prize packs are below.</p>${host ? '<div class="btns"><button class="btn" data-act="reopen">Reopen the event</button></div>' : ''}</div>`;
    } else if (mineIdx >= 0) {
      top = `<h2 style="margin:0">Your round ${r + 1}</h2>` + matchCard(r, mineIdx, R.pairs[mineIdx], true);
    }
    const hostBtns = host && G.phase === 'play' ? `<div class="btns">
      ${r + 1 < total ? `<button class="btn pri" data-act="pair" ${done ? '' : 'disabled'}>Pair round ${r + 2}</button>` : `<button class="btn pri" data-act="finish" ${done ? '' : 'disabled'}>Finish the event</button><button class="btn" data-act="pair" ${done ? '' : 'disabled'}>Add an extra round</button>`}
      <button class="btn" data-act="unpair">Undo round ${r + 1} pairings</button></div>
      ${done ? '' : `<p class="mute small">${R.pairs.filter(m => m.ga == null).length} result(s) still to come.</p>`}` : '';
    h = `${top}
      <div class="sect"><h2 style="margin:0">Round ${r + 1}${G.phase === 'play' ? ` of ${Math.max(total, r + 1)}` : ''}</h2>
      <div class="ms">${R.pairs.map((m, i) => (i === mineIdx && G.phase === 'play' ? '' : matchCard(r, i, m, false))).join('')}</div>${hostBtns}</div>
      ${G.rnds.length > 1 ? `<details class="panel"><summary>Earlier rounds</summary><div class="sect">${G.rnds.slice(0, -1).map((Rx, k) => `<h3 style="margin:8px 0 0">Round ${k + 1}</h3><div class="ms">${Rx.pairs.map((m, i) => matchCard(k, i, m, false)).join('')}</div>`).reverse().join('')}</div></details>` : ''}
      ${notes}`;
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
  $('#stand').innerHTML = `<h2>${final ? 'Final standings' : settled ? `Standings after round ${G.rnds.length}` : `Standings (round ${G.rnds.length} in progress)`}</h2>
    <div class="tw"><table class="stack"><thead><tr><th class="num">#</th><th>Player</th><th>Record</th><th class="num">Points</th><th class="num" title="Opponents' match-win %">Opp. match</th><th class="num" title="Game-win %">Games</th><th class="num" title="Opponents' game-win %">Opp. games</th><th class="num">Prize packs</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="mute small">${anyTie ? 'Tied on points? The grey line under a name says which tiebreaker put them ahead. ' : ''}Ties are broken in this order: opponents' match-win %, game-win %, then opponents' game-win % (each counts as at least 33%; byes don't count as opponents). Match win 3 points, draw 1.${final ? '' : ' Prize packs show the split if the night ended now.'}</p>`;
}

function renderPlan() {
  const p = C.packPlan(G), n = C.headCount(G);
  const prizes = C.prizesFor(G);
  const st = C.timeline(G), tot = st.reduce((a, s) => a + s.min, 0);
  const packLine = p.mode === 'bring' ? `Everyone brings their own ${G.pool}-pack prerelease kit.`
    : p.mode === 'sealed' ? `${n} players × ${G.pool} packs = ${p.used} of ${G.packs} packs.`
    : `${p.drafters} drafter${p.drafters === 1 ? '' : 's'} × ${G.perDrafter} packs${p.late ? ` + ${p.late} late pool${p.late > 1 ? 's' : ''} × ${G.pool}` : ''} = ${p.used} of ${G.packs} packs.`;
  $('#plan').innerHTML = `<div class="cards">
      <div class="card"><h3>Packs</h3><p style="margin:0">${packLine} ${p.mode === 'bring' ? '' : p.ok ? `<b class="k">${p.left} left over.</b>` : `<span class="err">${-p.left} short.</span>`}</p></div>
      <div class="card"><h3>Prize packs</h3><p style="margin:0">${prizes.length ? prizes.map((x, i) => `${ORD[i]} ${x}`).join(' · ') : 'None left over. Everyone keeps what they open.'}${Array.isArray(G.prizes) ? ' (set by the host)' : ''}</p></div>
      <div class="card"><h3>Matches</h3><p style="margin:0">Best of ${G.bestOf}, ${G.roundMin} minutes, ${C.roundsFor(G)} rounds of Swiss. ${n % 2 ? 'Odd count, so one bye per round.' : ''}</p></div>
    </div>
    <h3 style="margin-top:20px">Timeline</h3><div class="tl">${st.map(s => `<div class="row"><span>${s.label}<small>${C.clock(G.start, s.at)} – ${C.clock(G.start, s.at + s.min)}</small></span><div class="bar"><i class="${s.play ? 'g' : ''}" style="left:${(s.at / tot) * 100}%;width:${(s.min / tot) * 100}%"></i></div></div>`).join('')}</div>
    <p class="mute small">Planned finish around ${C.clock(G.start, tot)}. <a href="/rules">House rules</a></p>`;
}

function renderHost() {
  const el = $('#hostc');
  const lockedPick = G.pickNow != null;
  const seg = (k, opts) => `<div class="seg" data-hk="${k}">${opts.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${String(G[k]) === String(v)}">${t}</button>`).join('')}</div>`;
  el.innerHTML = `<div class="sect">
    <div><h3>Timer</h3><div class="btns" style="margin-top:0">
      <button class="btn sm" data-act="timer" data-op="start" data-min="${G.roundMin}" data-label="Round ${Math.max(1, G.rnds.length)}">Start round timer (${G.roundMin} min)</button>
      <button class="btn sm" data-act="timer" data-op="start" data-min="${C.buildMinFor(G)}" data-label="Deck building">Deck building (${C.buildMinFor(G)} min)</button>
      <button class="btn sm" data-act="timer" data-op="start" data-min="10" data-label="Break">10-minute break</button>
    </div></div>
    <div><h3>Players</h3>${playerList({ controls: true, order: !G.rnds.length, late: G.format === 'draft' && G.phase !== 'play' && G.phase !== 'done', remove: !G.rnds.length, drop: G.rnds.length > 0 })}${addForm()}</div>
    <form data-form="settings" class="sect">
      <h3 style="margin:0">Settings</h3>
      <div class="fields">
        <div class="field"><label class="f" for="h_set">Set</label><input type="text" id="h_set" name="set" maxlength="60" value="${esc(G.set)}"></div>
        <div class="field"><span class="f">Colors</span>${seg('palette', Object.entries(C.PALETTES))}</div>
        <div class="field"><span class="f">Match length</span>${seg('bestOf', [[3, 'Best of 3'], [1, 'Best of 1']])}</div>
        <div class="field"><label class="f" for="h_roundMin">Minutes per round</label><input type="number" id="h_roundMin" name="roundMin" min="10" max="120" value="${G.roundMin}"></div>
        <div class="field"><span class="f">Rounds</span>${seg('rounds', [['auto', `Auto (${C.roundsFor({ ...G, rounds: 'auto' })})`], [2, '2'], [3, '3'], [4, '4'], [5, '5']])}</div>
        ${G.format === 'draft' ? `<div class="field"><span class="f">Cards per pick${lockedPick ? ' (locked once drafting starts)' : ''}</span>${lockedPick ? `<p style="margin:0">${G.pickNow === 2 ? 'Two' : 'One'}</p>` : seg('pick', [['auto', 'Auto'], [1, 'One'], [2, 'Two']])}</div>` : ''}
        <div class="field"><label class="f" for="h_packs">Packs on hand</label><input type="number" id="h_packs" name="packs" min="0" max="300" value="${G.packs}"></div>
        ${G.format === 'draft' ? `<div class="field"><label class="f" for="h_per">Packs per drafter</label><input type="number" id="h_per" name="perDrafter" min="1" max="5" value="${G.perDrafter}"></div>` : ''}
        <div class="field"><label class="f" for="h_pool">${G.format === 'draft' ? 'Late-arrival pool size' : 'Packs per sealed pool'}</label><input type="number" id="h_pool" name="pool" min="2" max="10" value="${G.pool}"></div>
        <div class="field"><label class="f" for="h_prizes">Prize packs by place (blank = auto)</label><input type="text" id="h_prizes" name="prizes" placeholder="${esc(C.autoPrizes(Math.max(0, C.packPlan(G).left), C.headCount(G)).join(', ') || 'none')}" value="${Array.isArray(G.prizes) ? G.prizes.join(', ') : ''}"></div>
        <div class="field"><label class="f" for="h_start">Start time</label><input type="time" id="h_start" name="start" value="${G.start}"></div>
      </div>
      <div class="field"><label class="f" for="h_notes">Notes for players</label><textarea id="h_notes" name="notes" maxlength="600">${esc(G.notes)}</textarea></div>
      <div class="btns" style="margin:0"><button class="btn pri" type="submit">Save settings</button><button class="btn" type="button" data-act="hostcancel">Discard changes</button></div>
    </form>
    <div><h3>Host on another device</h3><p class="mute small" style="margin-top:0">This link includes your host key. Keep it to yourself.</p><div class="btns" style="margin-top:0"><button class="btn sm" data-act="hostlink">Copy host link</button></div></div>
    <div><h3>Start over</h3><p class="mute small" style="margin-top:0">Clears seats, rounds and results but keeps the player list.</p><button class="btn sm" data-act="reset">Reset event</button></div>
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
    box.innerHTML = `<div class="qr"><img alt="QR code for ${esc(shareUrl())}" src="${q.createDataURL(8, 2)}"></div><p class="small" style="color:var(--heroMute);flex-basis:100%;margin:0">${esc(shareUrl())}</p>`;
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
      case 'reseat': await act({ type: 'reseat' }); break;
      case 'startBuild': await act({ type: 'startBuild' }); break;
      case 'pair': await act({ type: 'pair' }); window.scrollTo({ top: $('#main').offsetTop - 10, behavior: 'smooth' }); break;
      case 'unpair': await act({ type: 'unpair' }); break;
      case 'finish': await act({ type: 'finish' }); break;
      case 'reopen': await act({ type: 'reopen' }); break;
      case 'report': await act({ type: 'report', r: Number(d.r), m: Number(d.m), ga: Number(d.a), gb: Number(d.b), by: host && !isMe(G.rnds[d.r].pairs[d.m].a) && !isMe(G.rnds[d.r].pairs[d.m].b) ? undefined : me }); toast('Result saved'); break;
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
  if (e.target.id === 'pickme' && e.target.value) { me = e.target.value; store.set(`dn:me:${id}`, me); render(); }
});
document.addEventListener('input', e => { if (e.target.closest('[data-form="settings"]')) hostDirty = true; });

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
      const inp = $('#aname', f), name = inp.value.trim();
      if (!name) return;
      inp.value = ''; inp.blur();
      await act({ type: 'add', name });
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
  if (!id) { showError('No game code in this link.', true); return; }
  try { await load(true); }
  catch (e) { showError(e.status === 404 ? `No game with the code “${id}”. It may have expired.` : e.message, true); return; }
  setInterval(() => { if (!document.hidden && !busy) load().catch(() => {}); }, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load().catch(() => {}); });
  setInterval(renderTimer, 500);
}

function showError(msg) {
  $('#title').textContent = 'Game not found';
  $('#sub').textContent = msg;
  $('#phase').textContent = 'Error';
  $('#diagram').hidden = true;
  $('#timer').hidden = true;
  $('#main').innerHTML = '<p><a class="btn pri" href="/new">Start a new game</a> <a class="btn" href="/">Home</a></p>';
}

boot();
