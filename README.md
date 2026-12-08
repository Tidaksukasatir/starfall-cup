# Starfall Cup — Lantern Rovers' Road to the Final

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Tidaksukasatir/starfall-cup/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Tidaksukasatir/starfall-cup/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

An original 8v8 pixel-art cup soccer game for the [make.fun bounty **"Make the best soccer game"**](https://make.fun/bounty/best-soccer-game-20261207-1600). The Lantern Rovers (blue/gold) chase the Starfall Cup through a quarter-final, a semi-final and the final — against Ember Boots, North Pier and Aurora Air — with a full real-football matchday: pre-match lineups, the walk-out, the coin toss, kick-off, half-time, full-time handshakes, and a penalty shootout if it ends level.

## Play

```bash
node main.ts        # generates game/ (index.html, style.css, game.js)
node serve.ts       # serves game/ on http://localhost:8080
# or just open game/index.html in a desktop browser — fully offline, no network
```

`main.ts` does two jobs: run standalone it generates the game in `game/`; run by the make.fun grader it also copies `game/` + `screenshots/` to `/output` (or `MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` with the kit's vendored library.

## Controls

- **WASD / arrows** — move the controlled player (gold headband + ring)
- **Mouse** — aim passes and shots
- **Space** — pass to the best teammate in the aim direction
- **Shift + Space** — through ball into space ahead of the runner (strongest in formation C, North Wing)
- **K / mouse click (hold)** — charge a shot, release to shoot (power bar shows while charging)
- **E / L** — slide tackle
- **Shift** — sprint (drains stamina)
- **Tab** — switch to the nearest teammate to the ball
- **1 / 2 / 3 / 4** — switch formation any time (also A / B / C / D on the pre-match screen)
- **Enter** — advance: title → pre-match → walk-out → half-time → full-time
- **P / Esc** — pause, **M** — mute, **R** — restart the match

## Formations (switch any time, shown in the HUD)

- **A · Lantern Wall** — defensive deep block
- **B · Ember Press** — high press, aggressive
- **C · North Wing** — wide, through balls fly (+30% through-ball range)
- **D · Aurora Box** — compact counter-attack

## The matchday

1. **Pre-match** — pick a formation (A/B/C/D), pick an opponent (or keep the cup draw), see both teams' lineups.
2. **Entrance** — both teams walk in from the tunnels, line up at midfield, the referee blows the whistle.
3. **Coin toss** — the coin flips; the winner kicks off.
4. **Kick-off** — ball at the centre spot, "KICK OFF" banner, whistle.
5. **Half-time** — teams walk back to the tunnel for a short break; second half, ends switch.
6. **Full-time** — both teams shake hands at midfield, then the match report (shots, saves, possession, fouls) and the cup outcome. Win and you advance to the next round; win the final and you lift the Starfall Cup.
7. **Penalties** — a draw at full-time goes to a shootout: aim with the mouse, set power, shoot; defend by moving the keeper with A/D and diving with Space.

## Diving keepers

Keepers track the ball and dive left or right when a shot is close — a clear stretch/slide animation, timed to the ball's arrival. A red **SHOT!** arrow and a flashing goal warn you a shot is coming. Good timing and the right line = a **catch** or a **punch** clear; a dive the wrong way, or a powerful shot, = a goal.

## Features

- 8v8 pixel-art football: pitch with mow stripes and full markings, two goals with nets, two 8-player teams in distinct kits, ball with spin and trail, scoreboard + match clock + half always visible, mini radar
- Night stadium: stands packed with colourful pixel crowds (they wave after goals), floodlight glow, advertising hoardings
- Through balls, charge shots with a power bar, slide tackles, stamina and sprint
- Goal celebrations with confetti, screen shake and a crowd roar — then a **simple replay** of the goal before the restart
- Broadcast presentation: TV score bug, formation pill (A/B/C/D + name), live clock, full-time match report
- Simple but smart AI: pressing, support runs, dribbling, passing under pressure, shooting in range, keeper distribution
- Synthesised sound: kicks, whistles, crowd cheers (WebAudio, no files), **M** to mute
- Cup progression: quarter-final vs Ember Boots → semi-final vs North Pier → the final vs Aurora Air

## Files

- `main.ts` — the entrypoint: generates `game/` and writes the dossier
- `game/` — the game itself (static files, no network): `index.html`, `style.css`, `game.js`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
- `screenshots/` — 4 real renders of the game (kick-off, through ball, diving save, full-time)
- `shots.json` — the screenshot list with their `?shot=` queries
