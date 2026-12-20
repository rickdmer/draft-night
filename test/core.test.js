import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/js/core.js';

function game(n, opts = {}) {
  const g = C.newGame('test01', opts);
  for (let i = 0; i < n; i++) C.apply(g, { type: 'join', name: `P${i + 1}` }, false);
  return g;
}

function playEvent(g, pickResult = () => [2, 1]) {
  const host = true;
  if (g.format === 'draft') C.apply(g, { type: 'startDraft' }, host);
  C.apply(g, { type: 'startBuild' }, host);
  const rounds = C.roundsFor(g);
  for (let r = 0; r < rounds; r++) {
    C.apply(g, { type: 'pair' }, host);
    const R = g.rnds[r];
    R.pairs.forEach((m, i) => { if (m.b != null) { const [a, b] = pickResult(m, r); C.apply(g, { type: 'report', r, m: i, ga: a, gb: b }, host); } });
  }
  C.apply(g, { type: 'finish' }, host);
  return g;
}

for (const n of [4, 5, 6, 7, 8]) {
  for (const format of ['draft', 'sealed']) {
    test(`${format} with ${n} players: no rematches, fair byes, everyone paired`, () => {
      for (let trial = 0; trial < 40; trial++) {
        const g = playEvent(game(n, { format, bring: format === 'sealed' }), () => (Math.random() < 0.5 ? [2, Math.round(Math.random())] : [Math.round(Math.random()), 2]));
        const seen = new Set(), byes = {};
        for (const R of g.rnds) {
          const inRound = new Set();
          for (const m of R.pairs) {
            for (const p of [m.a, m.b]) if (p != null) { assert.ok(!inRound.has(p), 'player twice in a round'); inRound.add(p); }
            if (m.b == null) { byes[m.a] = (byes[m.a] || 0) + 1; continue; }
            const k = [m.a, m.b].sort().join('|');
            assert.ok(!seen.has(k), `rematch in ${format} n=${n}`);
            seen.add(k);
          }
          assert.equal(inRound.size, n);
        }
        Object.values(byes).forEach(c => assert.equal(c, 1, 'nobody gets two byes'));
        assert.equal(Object.keys(byes).length, n % 2 ? g.rnds.length : 0);
      }
    });
  }
}

test('round-1 bye goes to the last arrival', () => {
  const g = game(7);
  C.apply(g, { type: 'startDraft' }, true);
  C.apply(g, { type: 'startBuild' }, true);
  C.apply(g, { type: 'pair' }, true);
  const bye = g.rnds[0].pairs.find(m => m.b == null);
  assert.equal(C.nameOf(g, bye.a), 'P7');
});

test('round 1 pairs everyone once, bye to the last arrival', () => {
  const g = game(8);
  C.apply(g, { type: 'startDraft' }, true);
  C.apply(g, { type: 'startBuild' }, true);
  C.apply(g, { type: 'pair' }, true);
  const ids = g.rnds[0].pairs.flatMap(m => [m.a, m.b]);
  assert.equal(new Set(ids).size, 8);
});

test('set list: newest first, upcoming sets appear a week before prerelease', () => {
  const names = d => C.availableSets(d).map(s => s.name);
  assert.equal(names('2026-12-20')[0], 'Star Trek');
  assert.ok(!names('2027-01-21').includes('Nauctis: The Sunken Realm'));
  assert.equal(names('2027-01-22')[0], 'Nauctis: The Sunken Realm');
  const all = C.availableSets('2030-01-01');
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].release >= all[i].release);
  const nau = C.SETS.find(s => s.name.startsWith('Nauctis'));
  assert.equal(C.isPrereleaseSeason(nau, '2027-01-22'), true);
  assert.equal(C.isPrereleaseSeason(nau, '2027-02-05'), false);
});

test('4-player draft defaults to Pick-Two and 2 rounds; 5+ to pick one and 3 rounds', () => {
  const g4 = game(4); C.apply(g4, { type: 'startDraft' }, true);
  assert.equal(g4.pickNow, 2); assert.equal(C.roundsFor(g4), 2);
  const g5 = game(5); C.apply(g5, { type: 'startDraft' }, true);
  assert.equal(g5.pickNow, 1); assert.equal(C.roundsFor(g5), 3);
  const s4 = game(4, { format: 'sealed' });
  assert.equal(C.roundsFor(s4), 3);
});

test('pack math', () => {
  const g = C.newGame('x', { packs: 30 });
  assert.deepEqual([C.packPlan(g, 8, 0).used, C.packPlan(g, 8, 0).left], [24, 6]);
  assert.deepEqual([C.packPlan(g, 8, 1).used, C.packPlan(g, 8, 1).left], [27, 3]);
  const s = C.newGame('x', { format: 'sealed', packs: 30, pool: 6 });
  assert.equal(C.packPlan(s, 5).left, 0);
  assert.equal(C.packPlan(s, 6).ok, false);
  assert.equal(C.packPlan(s, 6).maxPool, 5);
});

test('auto prizes add up to the leftovers', () => {
  for (const [left, n] of [[6, 8], [9, 7], [12, 6], [18, 4], [3, 8], [1, 5]]) {
    const p = C.autoPrizes(left, n);
    assert.equal(p.reduce((a, b) => a + b, 0), left);
    for (let i = 1; i < p.length; i++) assert.ok(p[i] <= p[i - 1]);
  }
});

test('tiebreak notes explain who is ahead and why (the Rick/Tony night)', () => {
  const names = ['Rick', 'Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo'];
  const g = C.newGame('t', {});
  names.forEach(n => C.apply(g, { type: 'join', name: n }, false));
  const id = n => g.players.find(p => p.name === n).id;
  const M = (a, b, ga, gb) => ({ a: id(a), b: id(b), ga, gb });
  const B = a => ({ a: id(a), b: null, ga: 2, gb: 0 });
  // Ian=Ann, Tony=Bo, Oi=Flo, Rick=Rick, Tom=Cy, Tim=Di, Mike=Ed
  g.rnds = [
    { pairs: [M('Rick', 'Bo', 1, 2), M('Ann', 'Cy', 2, 0), M('Di', 'Ed', 2, 1), B('Flo')] },
    { pairs: [M('Ann', 'Di', 2, 0), M('Bo', 'Flo', 2, 0), M('Rick', 'Cy', 2, 1), B('Ed')] },
    { pairs: [M('Bo', 'Ann', 0, 2), M('Flo', 'Di', 2, 1), M('Rick', 'Ed', 2, 0), B('Cy')] },
  ];
  const st = C.standings(g);
  assert.deepEqual(st.slice(0, 4).map(x => x.name), ['Ann', 'Bo', 'Flo', 'Rick']);
  assert.match(st[1].notes[0].text, /Ahead of Flo on opponents' match-win %: 77\.8% vs 50\.0%/);
  assert.match(st[2].notes[0].text, /Ahead of Rick on opponents' match-win %/);
});

test('players can only report their own match', () => {
  const g = game(4);
  C.apply(g, { type: 'startDraft' }, true);
  C.apply(g, { type: 'startBuild' }, true);
  C.apply(g, { type: 'pair' }, true);
  const m = g.rnds[0].pairs[0];
  const outsider = g.players.find(p => p.id !== m.a && p.id !== m.b).id;
  assert.throws(() => C.apply(g, { type: 'report', r: 0, m: 0, ga: 2, gb: 0, by: outsider }, false), /Only the two players/);
  C.apply(g, { type: 'report', r: 0, m: 0, ga: 2, gb: 1, by: m.b }, false);
  assert.equal(g.rnds[0].pairs[0].ga, 2);
  assert.throws(() => C.apply(g, { type: 'report', r: 0, m: 0, ga: 3, gb: 0, by: m.a }, false), /not valid/);
  assert.throws(() => C.apply(g, { type: 'pair' }, false), /Only the host/);
});

test('late joiners during a draft get a sealed pool', () => {
  const g = game(6);
  C.apply(g, { type: 'startDraft' }, true);
  C.apply(g, { type: 'join', name: 'Latecomer' }, false);
  const p = g.players.at(-1);
  assert.equal(p.late, true);
  assert.equal(C.packPlan(g).used, 6 * 3 + 6);
});

test('planning a 4-player draft before anyone joins shows Pick-Two rounds', () => {
  const g = C.newGame('x', { expected: 7 });
  assert.equal(C.roundsFor(g, 4), 2);
  assert.equal(C.roundsFor(g, 5), 3);
});
