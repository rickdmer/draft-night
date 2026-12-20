import { $, $$, esc, api, store, rememberGame, syncSeg, reveal } from './ui.js';
import { defaults, cleanSettings, packPlan, roundsFor, timeline, clock, availableSets, isPrereleaseSeason, localISO, autoPrizes, pickFor } from './core.js';

const today = localISO();
const sets = availableSets(today);
const OTHER_LABEL = 'Other set…';
const last = store.get('dn:lastSettings', {});
const S = { ...defaults(), ...cleanSettings(last), set: sets[0]?.name || defaults().set };
let formatTouched = false;

const fmtDate = iso => new Date(`${iso}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
const tagFor = (s, i) => isPrereleaseSeason(s, today) ? (today < s.prerelease ? `Prerelease ${fmtDate(s.prerelease)}` : 'Prerelease now') : i === 0 ? 'Newest' : '';
const ITEMS = sets.map((s, i) => ({ name: s.name, tag: tagFor(s, i) }));

// ---------- set picker: a combobox you can type into to filter ----------

const box = $('#setpick'), list = $('#setlist');
let matches = [], active = 0, otherMode = false;
const norm = t => t.toLowerCase().replace(/[^a-z0-9]/g, '');
const shown = () => (otherMode ? OTHER_LABEL : S.set);

function paint() {
  list.innerHTML = matches.map((x, i) => `<li role="option" id="opt${i}" data-i="${i}" aria-selected="${i === active}"${x.other ? ' class="other"' : ''}><span>${esc(x.name)}</span>${x.tag ? `<small>${esc(x.tag)}</small>` : ''}</li>`).join('');
  box.setAttribute('aria-activedescendant', matches.length ? `opt${active}` : '');
  $(`#opt${active}`)?.scrollIntoView({ block: 'nearest' });
}

function open(query) {
  const q = norm(query);
  if (q) {
    matches = ITEMS.filter(x => norm(x.name).includes(q));
    // Nothing matches: treat what they typed as the set's name.
    if (!matches.length) { useOther(query.trim()); return; }
    active = 0;
  } else {
    matches = [...ITEMS, { name: OTHER_LABEL, other: true }];
    active = otherMode ? matches.length - 1 : Math.max(0, matches.findIndex(x => x.name === S.set));
  }
  list.hidden = false;
  box.setAttribute('aria-expanded', 'true');
  paint();
}

function close() {
  list.hidden = true;
  box.setAttribute('aria-expanded', 'false');
  box.removeAttribute('aria-activedescendant');
}

function choose(item) {
  if (item.other) { useOther($('#set').value || ''); return; }
  otherMode = false;
  S.set = item.name;
  box.value = item.name;
  close();
  setChosen(item.name);
  render();
}

function useOther(name) {
  otherMode = true;
  close();
  box.value = OTHER_LABEL;
  S.set = name;
  setChosen(null);
  const inp = $('#set');
  inp.value = name;
  inp.focus();
  inp.setSelectionRange(name.length, name.length);
  render();
}

box.addEventListener('focus', () => { box.select(); open(''); });
box.addEventListener('click', () => { if (list.hidden) { box.select(); open(''); } });
box.addEventListener('input', () => open(box.value));
box.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (list.hidden) { open(''); return; }
    active = (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
    paint();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (!list.hidden && matches[active]) choose(matches[active]);
  } else if (e.key === 'Escape') {
    close(); box.value = shown(); box.select();
  }
});
box.addEventListener('blur', () => setTimeout(() => {
  if (document.activeElement === box) return;
  close();
  if (!otherMode || box.value !== OTHER_LABEL) box.value = shown();
}, 0));
list.addEventListener('mousedown', e => e.preventDefault());
list.addEventListener('click', e => {
  const li = e.target.closest('li[data-i]');
  if (li) choose(matches[Number(li.dataset.i)]);
});

function setChosen(name) {
  const known = sets.find(s => s.name === name);
  $('#otherWrap').hidden = !!known;
  const note = $('#setNote');
  if (known && isPrereleaseSeason(known, today)) {
    note.hidden = false;
    note.textContent = `Prerelease weekend starts ${fmtDate(known.prerelease)}; the set is out ${fmtDate(known.release)}.${formatTouched ? '' : ' Switched the format to prerelease sealed.'}`;
    if (!formatTouched) S.format = 'sealed';
  } else note.hidden = true;
}

// ---------- the rest of the form ----------

const fields = ['start', 'cutoff', 'packs', 'perDrafter', 'pool', 'roundMin', 'notes'];
function fill() {
  fields.forEach(k => { const el = $('#' + k); if (document.activeElement !== el) el.value = S[k]; });
  $('#bring').checked = S.bring;
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

function render() {
  syncSeg(document, S);
  $$('[data-packs]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.packs) === S.packs)));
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
  $('#figs').innerHTML = figs.map(([a, b], i) => `<div style="text-align:center" data-k="fig${i}"><b style="display:block;font:800 clamp(30px,5vw,46px)/1 Fraunces,Georgia,serif;color:var(--gold)">${esc(a)}</b><span class="small" style="color:var(--heroMute)">${esc(b)}</span></div>`).join('');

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
  cards.push(['Prizes', prizes.length ? prizes.map((x, i) => `${ORD[i]} ${x}`).join(' · ') : 'No leftover packs. Everyone keeps what they open.']);
  cards.push(['Byes', n % 2 ? 'Odd count: one player sits out each round with a free 2–0 win. Round 1 goes to the last to arrive.' : 'Even count: no byes unless someone is late or drops.']);
  $('#verdict').textContent = verdict;
  $('#plancards').innerHTML = cards.map(([h, t, w]) => `<div class="${w ? 'card warn' : 'stack'}" style="gap:4px" data-k="pc:${h}"><h3>${h}</h3><p>${esc(t)}</p></div>`).join('');

  $('#counts tbody').innerHTML = [4, 5, 6, 7, 8].map(k => {
    const q = packPlan(g, k, 0);
    return `<tr data-k="row${k}"${k === n ? ' style="font-weight:700;background:var(--soft)"' : ''}><td data-l="Players">${k}</td><td data-l="Pick">${draft ? (pickFor(g, k) === 2 ? 'Two' : 'One') : 'Sealed'}</td><td class="num" data-l="Opened">${q.mode === 'bring' ? '—' : q.used}</td><td class="num" data-l="Left">${q.mode === 'bring' ? '—' : q.ok ? q.left : `<span class="err">short ${-q.left}</span>`}</td><td data-l="Rounds">${roundsFor(g, k)}${k % 2 ? ' + bye' : ''}</td></tr>`;
  }).join('');

  const st = timeline({ ...g, expected: n });
  const tot = st.reduce((a, s) => a + s.min, 0);
  $('#tl').innerHTML = st.map(s => `<div class="row" data-k="tl:${s.label}"><span>${s.label}<small>${clock(S.start, s.at)} – ${clock(S.start, s.at + s.min)}</small></span><div class="bar"><i class="${s.play ? 'g' : ''}" style="left:${(s.at / tot) * 100}%;width:${(s.min / tot) * 100}%"></i></div></div>`).join('') + `<p class="mute small">Done around ${clock(S.start, tot)}.</p>`;

  ['#figs', '#plancards', '#counts', '#tl'].forEach(sel => reveal($(sel)));
}

document.addEventListener('click', e => {
  const sb = e.target.closest('.seg[data-k] button');
  if (sb) {
    const k = sb.parentElement.dataset.k; let v = sb.dataset.v;
    if (['expected', 'bestOf'].includes(k) || (['pick', 'rounds'].includes(k) && v !== 'auto')) v = Number(v);
    if (k === 'bestOf' && v !== S.bestOf) S.roundMin = v === 1 ? 25 : 50;
    if (k === 'format') { formatTouched = true; $('#setNote').textContent = $('#setNote').textContent.replace(' Switched the format to prerelease sealed.', ''); }
    S[k] = v; fill(); render(); return;
  }
  const pk = e.target.closest('[data-packs]');
  if (pk) { S.packs = Number(pk.dataset.packs); fill(); render(); }
});

document.addEventListener('input', e => {
  const k = e.target.id;
  if (k === 'setpick') return;
  if (k === 'bring') S.bring = e.target.checked;
  else if (k === 'set') S.set = e.target.value;
  else if (fields.includes(k)) {
    const v = e.target.value;
    if (e.target.type === 'number') { if (v === '') return; Object.assign(S, cleanSettings({ [k]: v }, S)); }
    else S[k] = v;
  }
  render();
});

$('#f').addEventListener('submit', async e => {
  e.preventDefault();
  $('#ferr').textContent = '';
  if (!S.set.trim()) { $('#ferr').textContent = 'Type the set name.'; $('#set').focus(); return; }
  const btn = $('#go'); btn.disabled = true; btn.textContent = 'Creating…';
  try {
    const settings = cleanSettings(S);
    store.set('dn:lastSettings', { ...settings, set: undefined, notes: undefined, format: undefined });
    const { id, key } = await api('/api/games', { method: 'POST', body: settings });
    store.set(`dn:key:${id}`, key);
    rememberGame({ id, set: settings.set, format: settings.format, created: Date.now() }, { host: true });
    location.href = `/game?game=${id}`;
  } catch (err) {
    $('#ferr').textContent = err.message;
    btn.disabled = false; btn.textContent = 'Create game';
  }
});

box.value = S.set;
setChosen(S.set);
fill();
render();
