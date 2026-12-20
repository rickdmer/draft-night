import { $, esc, myGames, forgetGame, hostKey, reveal } from './ui.js';

function codeFrom(text) {
  const t = text.trim();
  try { const u = new URL(t); return u.searchParams.get('game') || ''; } catch {}
  return t.toLowerCase().replace(/[^a-z0-9]/g, '');
}

$('#join').addEventListener('submit', e => {
  e.preventDefault();
  const id = codeFrom($('#code').value);
  if (id) location.href = `/game?game=${encodeURIComponent(id)}`;
});

function render() {
  const list = myGames();
  $('#mine').hidden = !list.length;
  $('#mylist').innerHTML = list.map(g => `
    <div class="card" data-k="g:${esc(g.id)}">
      <h3><a href="/game?game=${esc(g.id)}">${esc(g.set)}</a></h3>
      <p class="mute small">${g.format === 'sealed' ? 'Prerelease sealed' : 'Draft'} · ${new Date(g.created).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} · code ${esc(g.id)}${hostKey(g.id) ? ' · you host' : ''}</p>
      <div class="btns tight"><a class="btn sm" href="/game?game=${esc(g.id)}">Open</a><button class="btn sm" data-forget="${esc(g.id)}">Remove from list</button></div>
    </div>`).join('');
  reveal($('#mylist'));
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-forget]');
  if (b) { forgetGame(b.dataset.forget); render(); }
});
render();
