// Browser helpers shared by every page.

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

export const hostKey = id => store.get(`dn:key:${id}`);
export const myGames = () => store.get('dn:games', []);
export function rememberGame(g, extra = {}) {
  const list = myGames().filter(x => x.id !== g.id);
  list.unshift({ id: g.id, set: g.set, format: g.format, created: g.created, ...extra });
  store.set('dn:games', list.slice(0, 30));
}
export function forgetGame(id) { store.set('dn:games', myGames().filter(x => x.id !== id)); }

export async function api(path, { method = 'GET', body, key } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (key) headers['x-host-key'] = key;
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}

let toastTimer;
export function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3200);
}

export async function copy(text, done = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch { window.prompt('Copy this link:', text); }
}

export const mmss = ms => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
};

export function setPalette(p) { document.documentElement.dataset.palette = p || 'abyss'; }

// Segmented button groups: <div class="seg" data-k="key"><button data-v="..">
export function syncSeg(root, values) {
  $$('.seg[data-k]', root).forEach(g => $$('button', g).forEach(b => b.setAttribute('aria-pressed', String(String(values[g.dataset.k]) === b.dataset.v))));
}
