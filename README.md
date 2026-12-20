# Draft night

Run Magic: The Gathering booster draft and prerelease sealed nights at home, for 4 to 8 players.

Live at **https://draft.rick.wtf**

- **Create a game** (`/new`): set, draft or prerelease sealed, packs on hand, match length and rounds. A live plan shows pack math, prize packs and a timeline for every head count from 4 to 8.
- **Share one link** (`/game?game=CODE`, with a QR code): players add their name as they arrive. Arrival order decides the round-1 bye when the count is odd.
- **Draft**: random seats, passing directions per pack, and Pick-Two by default for 4-player pods. Late arrivals get a sealed pool from the leftovers.
- **Rounds**: Swiss pairings with no rematches, a shared round timer (pause, add time), results reported from each player's phone, and standings that spell out which tiebreaker separated tied players.

## How it works

| Path | What it is |
|---|---|
| `public/` | Static pages served by [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/): `index.html` (home), `new.html` (create game), `game.html` (game), `rules.html` (house rules) |
| `public/js/core.js` | All game logic: pack math, pairings, standings and tiebreakers, and the action reducer. Shared by the browser and the Worker. |
| `src/worker.js` | The API (`/api/games`) and the `Game` Durable Object. One Durable Object per game keeps its state and applies actions one at a time, so simultaneous result reports can't clobber each other. Games are deleted 120 days after their last change. |

Pages poll the API every 3 seconds while visible. The game creator gets a host key (kept in their browser; **Copy host link** in Host controls moves it to another device). Players can report only their own match in the current round; the host can edit anything.

### API

- `POST /api/games` with settings → `{ id, key }`
- `GET /api/games/:id?v=N` → `{ g, host, now }`, or `{ same: true }` when version `N` is current
- `POST /api/games/:id` with an action such as `{ "type": "report", "r": 0, "m": 1, "ga": 2, "gb": 1, "by": "<playerId>" }` and an optional `x-host-key` header

## Rules it follows

- **Pick-Two Draft** for 4-player pods, per [Wizards of the Coast](https://magic.wizards.com/en/formats/pick-two-draft): 3 packs each, take two cards per pass, 2 rounds (winners meet in round 2). Choose 3 rounds for a full round robin.
- **3 Swiss rounds** for 5 to 8 players. Round 1 of a draft pairs players straight across the table; byes go to the last arrival in round 1, then to the lowest-ranked player with the fewest byes.
- **Tiebreakers** per Magic Tournament Rules Appendix C: opponents' match-win %, game-win %, opponents' game-win %, each floored at 33%, byes excluded from opponents.
- **End of round**: the active player finishes the turn, then 5 more turns.
- **Prerelease sealed**: 6 packs per pool by default.

## Develop

```sh
npm install
npm test        # game logic tests (node --test)
npm run dev     # local server at http://localhost:8787 with a local Durable Object
npm run deploy  # deploy to Cloudflare (needs `npx wrangler login` first)
```

`wrangler.jsonc` binds the custom domain `draft.rick.wtf`. To deploy on every push, connect this repo to the `draft-night` Worker in the Cloudflare dashboard (Workers & Pages → draft-night → Settings → Builds).

Unofficial fan tool. Magic: The Gathering is a trademark of Wizards of the Coast.
