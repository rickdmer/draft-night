import { DurableObject } from 'cloudflare:workers';
import { newGame, apply } from '../public/js/core.js';

const ID_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const ID_RE = /^[a-hj-km-np-z2-9]{6}$/;
const KEEP_DAYS = 120;

const rand = (n, chars) => {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b, x => chars[x % chars.length]).join('');
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

// One Durable Object per game. All actions for a game run here one at a
// time, so two players reporting at once can't overwrite each other.
export class Game extends DurableObject {
  async init(game, key) {
    if (await this.ctx.storage.get('g')) return false;
    await this.ctx.storage.put({ g: game, key });
    await this.ctx.storage.setAlarm(Date.now() + KEEP_DAYS * 86400000);
    return true;
  }

  async read(key) {
    const g = await this.ctx.storage.get('g');
    if (!g) return null;
    return { g, host: !!key && key === (await this.ctx.storage.get('key')) };
  }

  async act(action, key) {
    const g = await this.ctx.storage.get('g');
    if (!g) return { error: 'This game does not exist.', status: 404 };
    const host = !!key && key === (await this.ctx.storage.get('key'));
    try {
      const extra = apply(g, action, host, Date.now());
      await this.ctx.storage.put('g', g);
      await this.ctx.storage.setAlarm(Date.now() + KEEP_DAYS * 86400000);
      return { g, host, ...extra };
    } catch (e) {
      return { error: e.message, status: 400 };
    }
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

async function body(req) {
  const text = await req.text();
  if (text.length > 20000) throw new Error('Request too large.');
  return text ? JSON.parse(text) : {};
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);

    try {
      if (url.pathname === '/api/games' && req.method === 'POST') {
        const opts = await body(req);
        const key = rand(24, ID_CHARS);
        for (let i = 0; i < 5; i++) {
          const id = rand(6, ID_CHARS);
          const stub = env.GAME.get(env.GAME.idFromName(id));
          if (await stub.init(newGame(id, opts), key)) return json({ id, key }, 201);
        }
        return json({ error: 'Could not create a game. Try again.' }, 500);
      }

      const m = url.pathname.match(/^\/api\/games\/([^/]+)$/);
      if (m) {
        const id = m[1];
        if (!ID_RE.test(id)) return json({ error: 'That game code does not look right.' }, 404);
        const stub = env.GAME.get(env.GAME.idFromName(id));
        const key = req.headers.get('x-host-key') || '';
        if (req.method === 'GET') {
          const r = await stub.read(key);
          if (!r) return json({ error: 'No game with that code.' }, 404);
          const v = Number(url.searchParams.get('v'));
          if (v && v === r.g.v) return json({ same: true, host: r.host, now: Date.now() });
          return json({ g: r.g, host: r.host, now: Date.now() });
        }
        if (req.method === 'POST') {
          const r = await stub.act(await body(req), key);
          if (r.error) return json({ error: r.error }, r.status || 400);
          return json({ ...r, now: Date.now() });
        }
        return json({ error: 'Method not allowed.' }, 405);
      }
      return json({ error: 'Not found.' }, 404);
    } catch (e) {
      return json({ error: e.message || 'Something went wrong.' }, 400);
    }
  },
};
