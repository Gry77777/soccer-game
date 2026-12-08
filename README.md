# soccer-game

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Gry77777/soccer-game/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Gry77777/soccer-game/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Pocket League is a complete little soccer game that plays offline in a desktop browser from the static files in `game/` — no build step, no network, no libraries, just vanilla JavaScript on a canvas. You manage Ember Athletic (amber and red) against Harbor Rovers over two 75-second halves: move your player with WASD or the arrows (he switches automatically), pass with J or by clicking any spot on the pitch, hold K to charge a shot and release to fire it, and sprint on a stamina bar with Shift. Teammates hold a shape that slides with the ball, the nearest opponent presses the carrier while the second contains, forwards run beyond the ball, and keepers track, rush and dive. Throw-ins, corners, goal kicks, tackles, a live scoreboard and match clock, goal celebrations with a reacting crowd, a full-time results panel, synthesized WebAudio whistles, kicks and crowd noise, and an AI-versus-AI auto demo that starts when nobody is playing round it out. The source is split by job — pitch, ball, players, ai, match, input, audio, demo — under `game/src/`.

## Run it

```sh
node main.ts
```

That only hands the game in (it copies `game/` and `screenshots/` to `/output`, or to `$MAKEFUN_OUTPUT_DIR`, and writes `dossier.json`). To play the game itself, serve the folder with any static file server, for example `python3 -m http.server --directory game 8080`, then open http://localhost:8080 in a desktop browser.

---

<sub>Entered on [make.fun](https://make.fun/?ref=gry77777&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
