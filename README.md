# Noctiluca

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/GAD2412/noctiluca-observatory/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/GAD2412/noctiluca-observatory/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

The Meridian Observatory is an astronomical labyrinth. Align its orreries to open bridges and gates in Solar or Lunar light. Restore both lenses and escape through the Zenith Gate. A secret vault lies off the main route.

![Solar alignment extends the bridge into the Crown Observatory](screenshots/01-solar-alignment.jpg)

## Play

Run `node serve.ts` with Node.js 22.18 or later, then open http://localhost:8080 in desktop Chrome. The game runs offline with its included files.

- Move with WASD or the arrow keys. Click a known cell to follow a charted path.
- Press **E** or click the action at an instrument, lens, relic or gate.
- Pause with **Esc**. Replay the same layout or start a new seed after escape.

## Verify

Run `node --test tests/maze.test.mjs` to verify seed determinism, maze reachability, phase safety, map discovery and completion. The official hand-in program is `main.ts`. Set `MAKEFUN_OUTPUT_DIR` to an empty local directory to build its dossier and game files.

MIT licensed.
