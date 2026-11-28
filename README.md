# FluxGrid Daily — Reddit's Game of the Day

A deterministic daily 5×5 energy-relay puzzle built for Reddit Interactive Posts using **Devvit Web**, React 19, Tailwind CSS, Hono, and Devvit Redis.

## How to Play

1. Every day at `00:00 UTC`, all players receive the exact same **5×5 FluxGrid puzzle** with a **Power Source** (`⚡`) and **3 Target Nodes**.
2. Tap or click any rotatable conduit tile to rotate it **90° clockwise**.
3. Route the glowing energy beam from `⚡` to **all 3 Target Nodes simultaneously** in as few moves as possible (beat or match **Par**!).
4. Use **Undo**, **Hint**, **Reset**, or toggle synthesized **Web Audio SFX** (`🔊`/`🔇`) anytime while solving.
5. Once solved:
   - Your daily **streak** (`🔥`), **percentile**, and **fastest-engineer leaderboard** are saved via Devvit Redis.
   - Preview your spoiler-free 5×5 emoji grid and click **Post Score to Comments** to share directly in the Reddit post comments.
   - Switch to **Archive** (past 6 days of daily boards) or **Practice** mode to play unlimited procedural circuits anytime.

## Architecture

- `src/shared/puzzle.ts` — Deterministic seeded daily generator (guaranteed solvable spanning-tree construction + BFS circuit simulator + spoiler-free share card)
- `src/server/routes/api.ts` — Hono API routes (`/api/daily`, `/api/complete`, `/api/share-comment`) backed by `@devvit/web/server` Redis and Reddit comment/user APIs
- `src/client/splash.tsx` — Fast inline Reddit feed preview card (`requestExpandedMode`)
- `src/client/game.tsx` — Expanded interactive 5×5 circuit board, leaderboard, and share panel

## Development & Playtest

```bash
npm install
npm run test:unit
npm run test:types
npm run lint
npm run build
npx devvit login
npm run dev
```

## License

BSD-3-Clause — see [LICENSE](LICENSE).
