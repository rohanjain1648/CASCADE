# CASCADE

**A workshop of falling things.** A daily physics puzzle for Reddit, built on [Devvit Web](https://developers.reddit.com/docs/capabilities/devvit-web/devvit_web_overview). Drop a marble down a vertical shaft, place two parts to guide it into a lantern-lit goal, then race the ghosts of everyone else who solved it today. Tomorrow's level is built by another redditor.

Built for Reddit's Games Hackathon (June 17 – July 15, 2026).

---

## Table of contents

- [What it is](#what-it-is)
- [Why it's built this way](#why-its-built-this-way)
- [How to play](#how-to-play)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [The simulation core](#the-simulation-core)
- [Data model (Redis)](#data-model-redis)
- [API reference](#api-reference)
- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Determinism & anti-cheat](#determinism--anti-cheat)
- [Known limitations / roadmap](#known-limitations--roadmap)
- [Tech stack](#tech-stack)

---

## What it is

CASCADE is a **daily marble-drop puzzle** wrapped around a self-feeding content loop:

1. A marble falls down a vertical shaft. You place a small, fixed budget of parts — a tiltable **Plank Bridge** and a bouncy **Spring Cap** — to deflect it sideways into an offset goal.
2. Every solve is recorded as a **ghost**. The next time anyone opens the post, they race against the best ghosts from that level, rendered as real translucent marbles running the same physics in parallel — not a video, an actual second (and third, and eighth) simulation stepping alongside yours.
3. Players can **build their own level** in the same 3D shaft (place up to 3 pegs, choose the goal position, set the solver's budget), and must **prove it's solvable** before it can be submitted.
4. Submitted levels go into a **community playtest queue**; other players rate them 1–5, and the highest-rated pending level is automatically featured as tomorrow's post by a scheduled job.

One mechanic (drop-and-deflect physics), four systems (daily post, ghosts, editor, queue) feeding each other.

## Why it's built this way

The hackathon's prize structure rewards four overlapping things — a retentive "hook," best use of Phaser, best use of retention mechanics, and best use of user-generated content. Rather than bolt four separate features together, CASCADE is architected so each system feeds the next:

- Players **create** the levels (UGC) →
- the community **curates** them via rating →
- the best one gets **featured daily** (retention) →
- everyone races the crowd's ghosts on it (the hook).

**3D, but Phaser-eligible.** The marble-run world is genuine 3D — a real Rapier3D physics simulation rendered with Three.js, not an isometric illusion. Phaser sits on top as a transparent canvas and owns the entire interaction layer: the HUD, tap-to-place input, the editor, results screens, and scene transitions. Nothing about the game would work without Phaser driving it, so the hybrid keeps CASCADE eligible for the Best Use of Phaser track while still delivering true 3D.

**Cozy-nightmare art direction.** Deep purple fog, a single warm lantern marking the goal, gothic-cute proportions. Chosen specifically so the game reads as *its own thing* rather than generic default-Phaser output.

## How to play

- Open the post. The marble sits at the top of a tall shaft; the goal is a glowing lantern column off to one side.
- Tap **Plank Bridge** or **Spring Cap**, then tap inside the shaft to place it. Tap a placed part again to remove it and get the budget back.
- Tap **GO**. Gravity does the rest — watch your marble (and everyone else's ghosts) fall through the shaft in real time.
- Land in the lantern column and you've solved it. Your run is scored on speed and part-efficiency and saved as a ghost for the next player to race.
- Miss, and you can reset and try again — no penalty, no limited attempts.

## Architecture

```
┌───────────────────────────────────────────────────────────┐
│  INTERACTIVE POST (webview, dual entrypoint)               │
│                                                              │
│  splash.html — fast inline card shown in the feed           │
│    "Play today's level" → requestExpandedMode('game')       │
│                                                              │
│  game.html — expanded view, two stacked canvases:            │
│  ┌────────────────────────────────────────────────────┐    │
│  │ #three-container (z:0)   Three.js + Rapier3D         │   │
│  │   real 3D scene, live physics, renders every frame    │   │
│  ├────────────────────────────────────────────────────┤    │
│  │ #game-container  (z:1)   Phaser 3, transparent bg     │   │
│  │   HUD / palette / GO / editor UI / scene machine      │   │
│  │   owns all pointer input, raycasts into the 3D scene  │   │
│  └────────────────────────────────────────────────────┘    │
└───────────────────────┬──────────────────────────────────┬─┘
                         │ fetch()                          │
                         ▼                                  │
┌───────────────────────────────────────────────────────────┐
│  DEVVIT SERVER — Hono app (src/server)                     │
│  /api/level/today   /api/solve                              │
│  /api/levels/submit  /api/levels/playtest  /api/levels/rate │
│  /api/levels/:id                                             │
│  /internal/menu/*   /internal/triggers/*   /internal/cron/*  │
└───────────┬───────────────────┬───────────────────┬─────────┘
            ▼                   ▼                   ▼
      ┌──────────┐       ┌────────────┐      ┌──────────────┐
      │  Redis   │       │ Reddit API │      │  Scheduler   │
      │ leaderb- │       │ posts,     │      │ daily cron   │
      │ oards,   │       │ flair      │      │ (13:00 UTC)  │
      │ streaks, │       └────────────┘      └──────────────┘
      │ levels   │
      └──────────┘
```

The **client and server share one simulation module** (`src/shared/sim/`). Both sides build the exact same Rapier3D world from a `LevelDef` and a list of `Placement`s. The client steps it once per animation frame so you watch it happen; the server fast-forwards it in a tight loop with no rendering, purely to check the outcome. Same code, same physics, two different clocks.

## Project structure

```
src/
  shared/
    api.ts                 Request/response contracts between client and server
    sim/
      types.ts             Vec3, PartType, Placement, Score
      parts.ts              Ramp/Bouncer physical specs (friction, restitution, geometry)
      level.ts              LevelDef, the seed level, shaft bounds, custom-level builder
      quat.ts               Yaw+pitch quaternion math (no three.js dependency, used server-side)
      buildWorld.ts          Constructs a Rapier3D World from a level + placements
      simulate.ts            Headless fast-forward simulation + shared scoring formula

  client/
    game.ts                 Bootstraps the Three.js World, then the Phaser Game on top of it
    game.html / game.css     The two stacked canvases
    splash.html / splash.ts  The fast inline feed card
    three/
      World.ts               Owns the Three.js scene + live Rapier3D world; the only class
                              that touches WebGL or physics objects directly
    scenes/
      Boot.ts, Preloader.ts   Phaser boot sequence (no assets to preload — 3D is the visual)
      MainMenu.ts             Play / Build a level / Playtest community levels
      Hud.ts                  Today's level: palette, tap-to-place, GO, ghost race
      Results.ts               Solved/failed summary, streak, "new best today"
      Editor.ts                Level editor: place pegs/goal, set budget, test-solve, submit
      Playtest.ts              Community queue: play a pending level, then rate it

  server/
    index.ts                 Hono app wiring (api / internal routes)
    core/
      sim.ts                  Lazy singleton RAPIER.init() for the server process
      streak.ts                UTC-day streak tracking
      ghosts.ts                Per-level leaderboard (Redis sorted set) + ghost storage
      flair.ts                 Milestone streak flair (3/7/14/30/60/100 days)
      levels.ts                Level resolution, custom-level queue, post↔level binding
      post.ts                  createDailyPost() — the one function menu/trigger/cron all call
    routes/
      api.ts                   /api/* — level fetch, solve, submit, playtest, rate
      menu.ts                   Moderator "create post" menu item
      triggers.ts                onAppInstall
      cron.ts                    The scheduled daily-level task
```

## The simulation core

A level (`LevelDef`) is: a marble start point, a goal (position + half-extents — the goal is a *tall vertical column*, not a tight box, so landing anywhere in that x/z slice at any height counts, which keeps aim forgiving), a fixed set of static geometry (floor + invisible containment walls), and a parts budget.

A **placement** is `{ part, position, rotationY, tilt }`. `buildWorld()` turns a level + a placement list into a real Rapier3D `World`: static geometry becomes fixed rigid bodies, each placement becomes a fixed rigid body with a box or cylinder collider (rotation composed from yaw then pitch via a small hand-written quaternion helper — deliberately not a `three.js` dependency, so the server bundle doesn't need to import a 3D rendering library just for quaternion math), and the marble is a single dynamic ball body (radius `0.35`, density `2.5`, gravity `-18` on Y — tuned stronger than Earth gravity for a snappier drop).

`simulateLevel()` steps that world at a fixed `1/60s` timestep for up to `level.maxSimSeconds` (10s), checking each step whether the marble fell below `y = -3` (fail) or entered the goal column (solved). The **same scoring formula** (`scoreFrom`) runs on both sides:

```
styleScore = solved ? max(0, 10000 − timeMs − partsUsed × 500) : 0
```

Faster and leaner solves score higher. The server's result is the only one ever persisted.

## Data model (Redis)

| Key | Type | Purpose |
|---|---|---|
| `post:{postId}:levelId` | string | Which level a specific post shows (bound at post-creation time) |
| `customlevel:{levelId}` | hash | `{ def, creatorUsername, ratingSum, ratingCount, createdAt }` — `def` is the full serialized `LevelDef` |
| `customlevel:counter` | int | Monotonic id source for new submissions (`custom-{n}`) |
| `queue:pending` | sorted set | Pending community levels, scored by average rating; top score wins the next daily slot |
| `leaderboard:{levelId}` | sorted set | Every solver's best `styleScore` on that level |
| `ghost:{levelId}:{username}` | hash | That user's best placements + timeMs for replay |
| `user:{username}:streak` / `:lastSolveDate` | string | Consecutive-UTC-day streak tracking |
| `playtest:{levelId}:{username}` | string | Marks a level already rated by a user (prevents double-rating) |

Ghosts and leaderboards are keyed by **level id, not post id** — if the same level content is ever featured on more than one post (e.g. repeated fallbacks to the seed level while the community queue is empty), those posts intentionally share one leaderboard, since it's the same puzzle.

## API reference

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/level/today` | GET | Resolves the level bound to the current post; returns level + streak + top ghosts + today's best score |
| `/api/solve` | POST | Re-simulates the submitted placements **server-side** (never trusts the client score), updates streak/leaderboard/flair |
| `/api/levels/submit` | POST | Validates + re-verifies a creator's solvability proof, then queues the level for playtesting |
| `/api/levels/playtest` | GET | Lists pending community levels |
| `/api/levels/rate` | POST | 1–5 rating; rejects self-rating and double-rating |
| `/api/levels/:id` | GET | Fetches a specific level definition (used by the Playtest scene) |
| `/internal/menu/post-create` | POST | Moderator menu item — posts the next daily level immediately |
| `/internal/triggers/on-app-install` | POST | Creates the first post on install |
| `/internal/cron/daily-level` | POST | Scheduled task (13:00 UTC daily) — posts the top-rated pending level |

## Getting started

Requires Node ≥ 22.2.

```bash
npm install
npm run login      # opens a browser — log in with the Reddit account that will own the app
npm run dev         # devvit playtest — installs to a test subreddit, live-reloads on save
```

`npm run dev` prints a link to your test subreddit. Every file save triggers a rebuild and a fresh install.

To check the project compiles without running a live playtest session:

```bash
npm run type-check   # tsc --build, strict mode across client/server/shared
npm run lint          # eslint
npm run build          # vite build — produces dist/client and dist/server
```

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | `devvit playtest` — live development on a test subreddit |
| `npm run build` | Builds client + server bundles into `dist/` |
| `npm run type-check` | `tsc --build` across all four tsconfig projects (client/server/shared/vite) |
| `npm run lint` | ESLint over `src/**/*.ts` |
| `npm run deploy` | Type-check + lint, then `devvit upload` |
| `npm run launch` | `deploy`, then `devvit publish` (submits for review) |
| `npm run login` / `logout` | Devvit CLI auth |

## Determinism & anti-cheat

Rapier3D isn't guaranteed bit-identical across every device, so CASCADE doesn't try to make ghosts frame-perfect across machines. Instead:

- **Ghosts are stored as placements, not recorded frames.** A ghost is a few hundred bytes — cheap to store, cheap to fetch in bulk, and it replays through whatever physics engine version is running locally.
- **The server is the only source of truth for scoring.** `/api/solve` always re-runs `simulateLevel()` itself against the submitted placements; a client can claim anything it wants and it will still be re-verified before touching a leaderboard or a streak.
- **The same rule protects level submissions.** A creator's "proof" that their level is solvable is re-simulated server-side before the level is ever queued — a client can't submit an unsolvable level by lying about its own test run.
- **Community-submitted geometry is pure numeric data** (peg positions, a goal position, a part budget) — never free text or arbitrary code — so the abuse surface is small by construction, and everything is clamped server-side (`sanitizeCustomLevelInput`) regardless of what the client sends.

## Known limitations / roadmap

Being upfront about what's still a v1:

- **Bundle size**: the `game.html` bundle (Phaser + Three.js + Rapier's WASM) is a few megabytes. It only loads after the splash screen's "Play" tap, so the feed card itself stays fast — but it's a candidate for further code-splitting.
- **Single fixed camera angle / shaft layout.** The editor lets you move the goal, add up to 3 pegs, and set the budget — it doesn't yet let you reshape the shaft itself.
- **No cosmetics/unlocks yet.** Streak flair exists; visual marble/part skins from the original design doc don't, yet.
- **Timezone**: streaks and the daily post use UTC calendar days, not the subreddit's local time.
- **Playtest queue has no anti-spam throttling** beyond the solvability gate and the one-rating-per-user rule — fine for a hackathon-scale subreddit, would need submission rate limits at larger scale.

## Tech stack

[Devvit Web](https://developers.reddit.com/docs/capabilities/devvit-web/devvit_web_overview) · [Three.js](https://threejs.org/) · [Rapier3D](https://rapier.rs/) (`@dimforge/rapier3d-compat`) · [Phaser 3](https://phaser.io/) · [Hono](https://hono.dev/) · TypeScript (strict) · Vite · Redis (via `@devvit/redis`)
