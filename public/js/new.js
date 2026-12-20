import { $, $$, esc, api, store, rememberGame, setPalette, syncSeg } from './ui.js';
import { defaults, cleanSettings, packPlan, roundsFor, timeline, clock, SET_SUGGESTIONS, PALETTES, guessPalette, autoPrizes, pickFor } from './core.js';

const last = store.get('dn:lastSettings', {});
const S = { ...defaults(), ...cleanSettings(last), set: defaults().set, palette: guessPalette(defaults().set) };
let paletteTouched = false;

$('#sets').innerHTML = SET_SUGGESTIONS.map(s => `<option value="${esc(s)}">`).join('');
$('#pal').innerHTML = Object.entries(PALETTES).map(([k, v]) => `<button type="button" data-v="${k}">${v}</button>`).join('');

const fields = ['set', 'start', 'cutoff', 'packs', 'perDrafter', 'pool', 'roundMin', 'notes'];
function fill() {
  fields.forEach(k => { const el = $('#' + k); if (document.activeElement !== el) el.value = S[k]; });
  $('#bring').checked = S.bring;
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function render() {
  syncSeg(document, S);
  setPalette(S.palette);
  const draft = S.format === 'draft';
  $('#pickWrap').hidden = $('#perWrap').hidden = !draft;
  $('#bringWrap').hidden = draft;
  $('#packsWrap').hidden = !draft && S.bring;
  $('#poolLbl').textContent = draft ? 'Packs per late-arrival sealed pool' : 'Packs per sealed pool';

  const g = { ...S, players: [], pickNow: null };
  const n = S.expected, p = packPlan(g, n, 0), pick = pickFor(g, n);
  $('#pickNote').textContent = draft
    ? (S.pick === 'auto' ? `Auto uses Pick-Two at 4 players (Wizards' recommended small-pod format) and one card per pick at 5 or more. With ${n} drafters that's ${pick === 2 ? 'Pick-Two' : 'one card per pick'}.` : pick === 2 ? 'Pick-Two: take two cards from each pack before passing. Built for 4-player pods; workable up to 7.' : 'Classic draft: one card per pick.')
    : '';

  const figs = p.mode === 'bring'
    ? [[S.pool, 'packs each'], [n, 'kits'], [roundsFor(g, n), 'rounds']]
    : [[p.each, draft ? 'packs per drafter' : 'packs each'], [p.used, 'packs opened'], [p.left < 0 ? `−${-p.left}` : p.left, p.left < 0 ? 'packs short' : 'left for prizes']];
  $('#figs').innerHTML = figs.map(([a, b]) => `<div style="text-align:center"><b style="display:block;font:800 clamp(30px,5vw,46px)/1 Fraunces,Georgia,serif;color:var(--hi1)">${esc(a)}</b><span class="small" style="color:var(--heroMute)">${esc(b)}</span></div>`).join('');

  let verdict, cards = [];
  if (p.mode === 'bring') {
    verdict = `${n} players, each opening their own ${S.pool}-pack prerelease kit.`;
  } else if (!p.ok) {
    verdict = `${n} players need ${p.used} packs; you have ${S.packs}.`;
    if (!draft) cards.push(['Fix it', `Drop pools to ${Math.max(0, p.maxPool)} packs each, have people bring their own kits, or switch to draft (${n * 3} packs).`, 1]);
    else cards.push(['Fix it', `Add ${-p.left} packs or plan for fewer players.`, 1]);
  } else {
    verdict = draft
      ? `${n} drafters × ${S.perDrafter} packs = ${p.used} of ${S.packs}. ${plural(p.left, 'pack')} left for prizes${p.left >= S.pool ? ` or a late-arrival pool (${Math.floor(p.left / S.pool)} would fit)` : ''}.`
      : `${n} players × ${S.pool} packs = ${p.used} of ${S.packs}. ${plural(p.left, 'pack')} left for prizes.`;
  }
  const prizes = Array.isArray(S.prizes) ? S.prizes : autoPrizes(Math.max(0, p.left), n);
  cards.push(['Prizes', prizes.length ? prizes.map((x, i) => `${['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][i]} ${x}`).join(' · ') : 'No leftover packs. Everyone keeps what they open.']);
  cards.push(['Byes', n % 2 ? 'Odd count: one player sits out each round with a free 2–0 win. Round 1 goes to the last to arrive.' : 'Even count: no byes unless someone is late or drops.']);
  $('#verdict').textContent = verdict;
  $('#plancards').innerHTML = cards.map(([h, t, w]) => `<div class="${w ? 'card warn' : ''}"><h3 style="margin-bottom:2px">${h}</h3><p style="margin:0">${esc(t)}</p></div>`).join('');

  $('#counts tbody').innerHTML = [4, 5, 6, 7, 8].map(k => {
    const q = packPlan(g, k, 0);
    return `<tr${k === n ? ' style="font-weight:700;background:var(--soft)"' : ''}><td data-l="Players">${k}</td><td data-l="Pick">${draft ? (pickFor(g, k) === 2 ? 'Two' : 'One') : 'Sealed'}</td><td class="num" data-l="Opened">${q.mode === 'bring' ? '—' : q.used}</td><td class="num" data-l="Left">${q.mode === 'bring' ? '—' : q.ok ? q.left : `<span class="err">short ${-q.left}</span>`}</td><td data-l="Rounds">${roundsFor(g, k)}${k % 2 ? ' + bye' : ''}</td></tr>`;
  }).join('');

  const st = timeline({ ...g, expected: n });
  const tot = st.reduce((a, s) => a + s.min, 0);
  $('#tl').innerHTML = st.map(s => `<div class="row"><span>${s.label}<small>${clock(S.start, s.at)} – ${clock(S.start, s.at + s.min)}</small></span><div class="bar"><i class="${s.play ? 'g' : ''}" style="left:${(s.at / tot) * 100}%;width:${(s.min / tot) * 100}%"></i></div></div>`).join('') + `<p class="mute small">Done around ${clock(S.start, tot)}.</p>`;
}

document.addEventListener('click', e => {
  const sb = e.target.closest('.seg[data-k] button');
  if (sb) {
    const k = sb.parentElement.dataset.k; let v = sb.dataset.v;
    if (['expected', 'bestOf'].includes(k) || (['pick', 'rounds'].includes(k) && v !== 'auto')) v = Number(v);
    if (k === 'bestOf' && v !== S.bestOf) S.roundMin = v === 1 ? 25 : 50;
    if (k === 'palette') paletteTouched = true;
    S[k] = v; fill(); render(); return;
  }
  const pk = e.target.closest('[data-packs]');
  if (pk) { S.packs = Number(pk.dataset.packs); fill(); render(); }
});

document.addEventListener('input', e => {
  const k = e.target.id;
  if (k === 'bring') S.bring = e.target.checked;
  else if (fields.includes(k)) {
    const v = e.target.value;
    if (e.target.type === 'number') { if (v === '') return; Object.assign(S, cleanSettings({ [k]: v }, S)); }
    else S[k] = v;
    if (k === 'set' && !paletteTouched) S.palette = guessPalette(v);
  }
  render();
});

$('#f').addEventListener('submit', async e => {
  e.preventDefault();
  $('#ferr').textContent = '';
  const btn = $('#go'); btn.disabled = true; btn.textContent = 'Creating…';
  try {
    const settings = cleanSettings(S);
    store.set('dn:lastSettings', { ...settings, set: undefined, notes: undefined });
    const { id, key } = await api('/api/games', { method: 'POST', body: settings });
    store.set(`dn:key:${id}`, key);
    rememberGame({ id, set: settings.set, format: settings.format, created: Date.now() }, { host: true });
    location.href = `/game?game=${id}`;
  } catch (err) {
    $('#ferr').textContent = err.message;
    btn.disabled = false; btn.textContent = 'Create game';
  }
});

fill();
render();
