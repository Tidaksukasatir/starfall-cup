// Starfall Cup — Lantern Rovers' Road to the Final
// A complete, original 8v8 pixel-art cup soccer game for make.fun's
// "Make the best soccer game" bounty (best-soccer-game-20261207-1600).
// Node 22+, standard library only. One file, two jobs:
//   1) when run, it GENERATES the game (index.html, style.css, game.js) from
//      the embedded strings below — the game opens in a desktop browser from
//      game/index.html with no network requests, fully offline. The files go
//      straight into the output directory (MAKEFUN_OUTPUT_DIR, default
//      /output); a copy is also left in game/ next to main.ts when the repo
//      is writable, for plain local use.
//   2) it then hands the game in the way the kit starter does: it copies
//      screenshots/ to /output and writes /output/dossier.json with the
//      vendored make.fun library, so the judge can read it.
// Serve it locally with `node serve.ts`, then open http://localhost:8080.

import { chmodSync, cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

// ---------------------------------------------------------------------------
// game/index.html
// ---------------------------------------------------------------------------
const INDEX_HTML = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Starfall Cup — Lantern Rovers\' Road to the Final</title>\n<link rel="stylesheet" href="./style.css">\n</head>\n<body>\n<div id="wrap">\n<canvas id="game" width="1280" height="720" aria-label="Starfall Cup: 8v8 pixel-art cup soccer"></canvas>\n<div id="hint">WASD move &nbsp;·&nbsp; SPACE pass &nbsp;·&nbsp; SHIFT+SPACE through ball &nbsp;·&nbsp; K / CLICK shoot &nbsp;·&nbsp; E slide tackle &nbsp;·&nbsp; 1-4 formation &nbsp;·&nbsp; P pause &nbsp;·&nbsp; M mute</div>\n</div>\n<p id="status" role="status" aria-live="polite"></p>\n<script src="./game.js"></script>\n</body>\n</html>\n';

// ---------------------------------------------------------------------------
// game/style.css
// ---------------------------------------------------------------------------
const STYLE_CSS = 'html,body{margin:0;height:100%;background:#070b16;overflow:hidden}\n#wrap{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#070b16}\n#game{display:block;width:min(100vw,calc((100vh - 32px)*1.7778));height:min(56.25vw,calc(100vh - 32px));image-rendering:pixelated;image-rendering:crisp-edges;background:#0a2a12;box-shadow:0 0 60px rgba(0,0,0,.8)}\n#hint{color:#8fa3c8;font:12px/1.5 monospace,monospace;letter-spacing:.5px;padding:8px 10px 0;text-align:center}\n#status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}\n';

// ---------------------------------------------------------------------------
// game/game.js  (single classic script, no modules, no network)
// ---------------------------------------------------------------------------
const GAME_JS = '\'use strict\';\n' +
'// Starfall Cup - Lantern Rovers\' Road to the Final. 8v8 pixel-art cup soccer.\n' +
'// All code written originally for this entry. Canvas-drawn pixel sprites only.\n' +
'var cv = document.getElementById(\'game\');\n' +
'var ctx = cv.getContext(\'2d\');\n' +
'ctx.imageSmoothingEnabled = false;\n' +
'var W = 1280, H = 720;\n' +
'var P = { x: 100, y: 116, w: 1080, h: 496 };\n' +
'var CX = P.x + P.w / 2, CY = P.y + P.h / 2;\n' +
'var GOAL = { top: 304, bot: 424, depth: 26 };\n' +
'function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }\n' +
'function lerp(a, b, t) { return a + (b - a) * t; }\n' +
'function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }\n' +
'function mulberry32(seed) { var a = seed >>> 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }\n' +
'var rng = mulberry32(20261208);\n' +
'function rr(a, b) { return a + rng() * (b - a); }\n' +
'function ri(a, b) { return Math.floor(rr(a, b + 1)); }\n' +
'function pick(arr) { return arr[Math.floor(rng() * arr.length)]; }\n' +
'\n' +
'// ---------------- audio (WebAudio synth, no files) ----------------\n' +
'var AC = null, muted = false;\n' +
'function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } } if (AC && AC.state === \'suspended\') AC.resume(); return AC; }\n' +
'function beep(f0, f1, dur, type, vol) {\n' +
'  if (muted) return; var c = ac(); if (!c) return;\n' +
'  var o = c.createOscillator(), g = c.createGain();\n' +
'  o.type = type || \'square\'; o.frequency.setValueAtTime(f0, c.currentTime);\n' +
'  o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), c.currentTime + dur);\n' +
'  g.gain.setValueAtTime(vol || 0.12, c.currentTime);\n' +
'  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);\n' +
'  o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + dur);\n' +
'}\n' +
'function noiseBurst(dur, vol, freq) {\n' +
'  if (muted) return; var c = ac(); if (!c) return;\n' +
'  var len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);\n' +
'  for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);\n' +
'  var src = c.createBufferSource(); src.buffer = buf;\n' +
'  var f = c.createBiquadFilter(); f.type = \'lowpass\'; f.frequency.value = freq || 1200;\n' +
'  var g = c.createGain(); g.gain.value = vol || 0.2;\n' +
'  src.connect(f); f.connect(g); g.connect(c.destination); src.start();\n' +
'}\n' +
'function sfx(name) {\n' +
'  if (name === \'kick\') { beep(160, 60, 0.09, \'triangle\', 0.22); noiseBurst(0.05, 0.1, 900); }\n' +
'  else if (name === \'pass\') { beep(220, 140, 0.06, \'triangle\', 0.1); }\n' +
'  else if (name === \'whistle\') { beep(2350, 2350, 0.16, \'square\', 0.08); setTimeout(function () { beep(2350, 2350, 0.3, \'square\', 0.08); }, 180); }\n' +
'  else if (name === \'whistle3\') { beep(2350, 2350, 0.14, \'square\', 0.08); setTimeout(function () { beep(2350, 2350, 0.14, \'square\', 0.08); }, 170); setTimeout(function () { beep(2350, 2350, 0.4, \'square\', 0.09); }, 340); }\n' +
'  else if (name === \'goal\') { noiseBurst(0.9, 0.3, 1600); beep(392, 392, 0.18, \'square\', 0.1); setTimeout(function () { beep(523, 523, 0.18, \'square\', 0.1); }, 180); setTimeout(function () { beep(659, 659, 0.4, \'square\', 0.12); }, 360); }\n' +
'  else if (name === \'save\') { noiseBurst(0.35, 0.25, 1000); beep(300, 90, 0.2, \'triangle\', 0.18); }\n' +
'  else if (name === \'click\') { beep(700, 700, 0.05, \'square\', 0.07); }\n' +
'  else if (name === \'coin\') { beep(900, 1500, 0.12, \'sine\', 0.1); }\n' +
'}\n' +
'\n' +
'// ---------------- data: teams, formations, names ----------------\n' +
'var TEAMS = {\n' +
'  LAN: { name: \'Lantern Rovers\', short: \'LAN\', shirt: \'#2456d8\', trim: \'#f5c542\', shorts: \'#f2f2f2\', socks: \'#2456d8\', skin: \'#e8b98a\', rating: 3 },\n' +
'  EMB: { name: \'Ember Boots\', short: \'EMB\', shirt: \'#e2481f\', trim: \'#ffd23e\', shorts: \'#20242c\', socks: \'#e2481f\', skin: \'#c98d5f\', rating: 2 },\n' +
'  NOR: { name: \'North Pier\', short: \'NOR\', shirt: \'#0e9a8a\', trim: \'#ffffff\', shorts: \'#12303a\', socks: \'#0e9a8a\', skin: \'#d9a06b\', rating: 3 },\n' +
'  AUR: { name: \'Aurora Air\', short: \'AUR\', shirt: \'#7a3fd1\', trim: \'#54e0ff\', shorts: \'#241433\', socks: \'#7a3fd1\', skin: \'#e8b98a\', rating: 4 }\n' +
'};\n' +
'var CUP = [\n' +
'  { stage: \'QUARTER-FINAL\', opp: \'EMB\', label: \'Quarter-final\' },\n' +
'  { stage: \'SEMI-FINAL\', opp: \'NOR\', label: \'Semi-final\' },\n' +
'  { stage: \'THE FINAL\', opp: \'AUR\', label: \'The Final\' }\n' +
'];\n' +
'// 8v8 shapes: GK + 7 outfield, [x (0 own goal .. 1 opp goal), y (0 top .. 1 bottom)]\n' +
'// A Lantern Wall: deep block. B Ember Press: high press. C North Wing: wide,\n' +
'// through balls fly furthest here. D Aurora Box: compact counter-attack.\n' +
'var FORMATIONS = {\n' +
'  \'A\': { name: \'Lantern Wall\', desc: \'Defensive deep block\', spots: [[0.16, 0.22], [0.16, 0.50], [0.16, 0.78], [0.34, 0.22], [0.34, 0.50], [0.34, 0.78], [0.52, 0.50]], through: 1.0 },\n' +
'  \'B\': { name: \'Ember Press\', desc: \'High press, aggressive\', spots: [[0.30, 0.26], [0.30, 0.74], [0.52, 0.22], [0.52, 0.50], [0.52, 0.78], [0.72, 0.30], [0.72, 0.70]], through: 1.0 },\n' +
'  \'C\': { name: \'North Wing\', desc: \'Wide - through balls fly\', spots: [[0.22, 0.18], [0.22, 0.82], [0.46, 0.14], [0.46, 0.50], [0.46, 0.86], [0.70, 0.16], [0.70, 0.84]], through: 1.3 },\n' +
'  \'D\': { name: \'Aurora Box\', desc: \'Compact counter-attack\', spots: [[0.24, 0.32], [0.24, 0.50], [0.24, 0.68], [0.44, 0.32], [0.44, 0.50], [0.44, 0.68], [0.64, 0.50]], through: 1.0 }\n' +
'};\n' +
'var FORM_KEYS = [\'A\', \'B\', \'C\', \'D\'];\n' +
'var FIRST = [\'Arlo\', \'Bram\', \'Cato\', \'Dario\', \'Ezra\', \'Finn\', \'Gus\', \'Hugo\', \'Ivo\', \'Jasper\', \'Kai\', \'Luka\', \'Milo\', \'Nico\', \'Owen\', \'Pip\', \'Quinn\', \'Rory\', \'Silas\', \'Theo\', \'Umar\', \'Vince\'];\n' +
'var LAST = [\'Lantern\', \'Ashford\', \'Briar\', \'Cobble\', \'Drift\', \'Ember\', \'Flint\', \'Gale\', \'Harbor\', \'Irons\', \'Juniper\', \'Kestrel\', \'Locke\', \'Marsh\', \'North\', \'Oakes\', \'Pike\', \'Quill\', \'Rowan\', \'Stone\', \'Tide\', \'Vale\'];\n' +
'function makeName(seed) { var r = mulberry32(seed); return FIRST[Math.floor(r() * FIRST.length)] + \' \' + LAST[Math.floor(r() * LAST.length)]; }\n' +
'\n' +
'// ---------------- state ----------------\n' +
'var G = {\n' +
'  screen: \'title\', phase: \'title\', t: 0, screenT: 0,\n' +
'  cupRound: 0, formation: \'A\', oppKey: \'EMB\',\n' +
'  score: [0, 0], half: 1, playT: 0, halfLen: 60,\n' +
'  kickoffTeam: 0, coinWinner: 0, possession: [50, 50], possT: [0, 0],\n' +
'  shots: [0, 0], saves: [0, 0], fouls: [0, 0],\n' +
'  banner: \'\', bannerT: 0, sub: \'\', subT: 0,\n' +
'  goalScorer: null, goalTeam: 0, replay: [], replayT: 0,\n' +
'  pen: null, penLog: [],\n' +
'  shake: 0, slowmo: 0, crowdWave: 0, shotFlash: 0, shotArrow: 0,\n' +
'  active: 0, charge: 0, charging: false, aimX: 0, aimY: 0,\n' +
'  paused: false, muted: false, won: false, cupWon: false,\n' +
'  entStep: 0, htStep: 0, ftStep: 0, coinY: 0, coinSpin: 0,\n' +
'  msg: \'\', msgT: 0\n' +
'};\n' +
'var players = [];\n' +
'var ball = { x: CX, y: CY, vx: 0, vy: 0, z: 0, vz: 0, owner: null, spin: 0, trail: [] };\n' +
'var keys = {};\n' +
'var mouse = { x: CX, y: CY, down: false };\n' +
'var crowd = [];\n' +
'for (var ci = 0; ci < 900; ci++) {\n' +
'  var side = ci % 4;\n' +
'  var cxp = 0, cyp = 0;\n' +
'  if (side === 0) { cxp = rr(20, 1260); cyp = rr(8, 92); }\n' +
'  else if (side === 1) { cxp = rr(20, 1260); cyp = rr(628, 712); }\n' +
'  else if (side === 2) { cxp = rr(12, 84); cyp = rr(100, 620); }\n' +
'  else { cxp = rr(1196, 1268); cyp = rr(100, 620); }\n' +
'  crowd.push({ x: cxp, y: cyp, c: pick([\'#e8e8e8\', \'#f5c542\', \'#e2481f\', \'#54e0ff\', \'#7a3fd1\', \'#8fd14f\', \'#ff8fb2\']), ph: rr(0, 6.28) });\n' +
'}\n' +
'var shotMode = null, shotSeed = 1;\n' +
'try {\n' +
'  var qp = new URLSearchParams(location.search);\n' +
'  if (qp.get(\'shot\')) shotMode = qp.get(\'shot\');\n' +
'  if (qp.get(\'seed\')) shotSeed = parseInt(qp.get(\'seed\'), 10) || 1;\n' +
'  if (qp.get(\'half\')) G.halfLen = Math.max(6, parseInt(qp.get(\'half\'), 10) || 60);\n' +
'} catch (e) {}\n' +
'\n' +
'// ---------------- teams & setup ----------------\n' +
'function buildTeams() {\n' +
'  players = [];\n' +
'  var defs = [[0, \'LAN\'], [1, G.oppKey]];\n' +
'  for (var d = 0; d < 2; d++) {\n' +
'    var team = defs[d][0], tk = defs[d][1];\n' +
'    var dir = team === 0 ? 1 : -1;\n' +
'    for (var i = 0; i < 8; i++) {\n' +
'      var role = i === 0 ? \'GK\' : (i <= 3 ? \'DF\' : (i <= 5 ? \'MF\' : \'FW\'));\n' +
'      players.push({\n' +
'        team: team, key: tk, idx: i, role: role, num: i === 0 ? 1 : i + 1,\n' +
'        name: makeName(1000 + team * 100 + i * 7 + G.cupRound * 13),\n' +
'        x: CX, y: CY, vx: 0, vy: 0, dir: dir, home: [0.1, 0.5],\n' +
'        run: 0, moving: false, stamina: 100, speed: team === 0 ? 2.7 : 2.5 + TEAMS[tk].rating * 0.06,\n' +
'        dive: 0, diveT: 0, diveDir: 0, diveY: 0, slide: 0, slideT: 0, cool: 0, hasBall: false,\n' +
'        face: dir, kickFlash: 0\n' +
'      });\n' +
'    }\n' +
'  }\n' +
'  applyFormation();\n' +
'}\n' +
'function applyFormation() {\n' +
'  var f = FORMATIONS[G.formation];\n' +
'  for (var t = 0; t < 2; t++) {\n' +
'    var dir = t === 0 ? 1 : -1;\n' +
'    var base = t === 0 ? P.x : P.x + P.w;\n' +
'    for (var i = 0; i < 8; i++) {\n' +
'      var p = players[t * 8 + i];\n' +
'      if (i === 0) { p.home = [0.045, 0.5]; continue; }\n' +
'      var s = f.spots[i - 1];\n' +
'      p.home = [s[0], s[1]];\n' +
'    }\n' +
'  }\n' +
'}\n' +
'function homeXY(p) {\n' +
'  var dir = p.team === 0 ? 1 : -1;\n' +
'  var fx = p.home[0], fy = p.home[1];\n' +
'  var hx = dir === 1 ? P.x + fx * P.w : P.x + P.w - fx * P.w;\n' +
'  var hy = P.y + fy * P.h;\n' +
'  return [hx, hy];\n' +
'}\n' +
'function placeKickoff(team) {\n' +
'  for (var i = 0; i < players.length; i++) {\n' +
'    var p = players[i];\n' +
'    var h = homeXY(p);\n' +
'    if (p.idx === 0) { p.x = h[0]; p.y = h[1]; continue; }\n' +
'    var dir = p.team === 0 ? 1 : -1;\n' +
'    var fx = p.home[0];\n' +
'    var kx = fx < 0.5 ? (dir === 1 ? P.x + fx * P.w : P.x + P.w - fx * P.w) : CX + (dir === 1 ? -46 : 46) + (p.idx % 3 - 1) * 26;\n' +
'    var ky = CY + (p.home[1] - 0.5) * 260;\n' +
'    p.x = clamp(kx, P.x + 20, P.x + P.w - 20);\n' +
'    p.y = clamp(ky, P.y + 24, P.y + P.h - 24);\n' +
'    p.vx = 0; p.vy = 0; p.dive = 0; p.slide = 0;\n' +
'  }\n' +
'  ball.x = CX; ball.y = CY; ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0; ball.owner = null; ball.trail = [];\n' +
'  var kicker = players[team * 8 + 6];\n' +
'  kicker.x = CX - 14; kicker.y = CY + 8;\n' +
'  var mate = players[team * 8 + 7];\n' +
'  mate.x = CX + 14; mate.y = CY - 8;\n' +
'  ball.owner = kicker; kicker.hasBall = true;\n' +
'  if (team === 0) G.active = 6; else G.active = 14;\n' +
'}\n' +
'function teamOf(p) { return p.team; }\n' +
'function oppTeam(t) { return 1 - t; }\n' +
'function gkOf(team) { return players[team * 8]; }\n' +
'function ballOwner() { return ball.owner; }\n' +
'function nearestToBall(team) {\n' +
'  var best = null, bd = 1e9;\n' +
'  for (var i = 0; i < players.length; i++) {\n' +
'    var p = players[i];\n' +
'    if (p.team !== team || p.idx === 0) continue;\n' +
'    var d = dist(p.x, p.y, ball.x, ball.y);\n' +
'    if (d < bd) { bd = d; best = p; }\n' +
'  }\n' +
'  return best;\n' +
'}\n' +
'function switchActive() {\n' +
'  var n = nearestToBall(0);\n' +
'  if (n) G.active = n.idx;\n' +
'}\n' +
'function setBanner(txt, sub, dur) { G.banner = txt; G.sub = sub || \'\'; G.bannerT = dur || 2.2; G.subT = dur || 2.2; }\n' +
'function setMsg(txt, dur) { G.msg = txt; G.msgT = dur || 2.5; }\n' +
'\n' +
'// ---------------- input ----------------\n' +
'var keyMap = { KeyW: \'up\', ArrowUp: \'up\', KeyS: \'down\', ArrowDown: \'down\', KeyA: \'left\', ArrowLeft: \'left\', KeyD: \'right\', ArrowRight: \'right\' };\n' +
'window.addEventListener(\'keydown\', function (e) {\n' +
'  if (e.code === \'Space\') e.preventDefault();\n' +
'  if (e.repeat) return;\n' +
'  keys[e.code] = true;\n' +
'  ac();\n' +
'  if (e.code === \'KeyM\') { muted = !muted; G.muted = muted; }\n' +
'  if (e.code === \'KeyP\' || e.code === \'Escape\') { if (G.screen === \'play\') G.paused = !G.paused; }\n' +
'  if (e.code === \'Enter\') onEnter();\n' +
'  if (e.code === \'Tab\') { e.preventDefault(); if (G.screen === \'play\') switchActive(); }\n' +
'  if (e.code === \'Digit1\') setFormation(\'A\');\n' +
'  if (e.code === \'Digit2\') setFormation(\'B\');\n' +
'  if (e.code === \'Digit3\') setFormation(\'C\');\n' +
'  if (e.code === \'Digit4\') setFormation(\'D\');\n' +
'  // A/B/C/D pick a formation on the pre-match screen (during play A/D are movement keys).\n' +
'  if (G.screen === \'prematch\') {\n' +
'    if (e.code === \'KeyA\') setFormation(\'A\');\n' +
'    if (e.code === \'KeyB\') setFormation(\'B\');\n' +
'    if (e.code === \'KeyC\') setFormation(\'C\');\n' +
'    if (e.code === \'KeyD\') setFormation(\'D\');\n' +
'  }\n' +
'  if (e.code === \'Space\') onPassKey();\n' +
'  if (e.code === \'KeyK\') { G.charging = true; }\n' +
'  if (e.code === \'KeyE\' || e.code === \'KeyL\') onTackle();\n' +
'  if (e.code === \'KeyR\') { if (G.screen === \'play\' || G.screen === \'fulltime\') startMatch(); }\n' +
'});\n' +
'window.addEventListener(\'keyup\', function (e) {\n' +
'  keys[e.code] = false;\n' +
'  if (e.code === \'KeyK\' && G.charging) { G.charging = false; onShoot(G.charge); G.charge = 0; }\n' +
'});\n' +
'cv.addEventListener(\'mousemove\', function (e) {\n' +
'  var r = cv.getBoundingClientRect();\n' +
'  mouse.x = (e.clientX - r.left) * (W / r.width);\n' +
'  mouse.y = (e.clientY - r.top) * (H / r.height);\n' +
'});\n' +
'cv.addEventListener(\'mousedown\', function (e) {\n' +
'  ac();\n' +
'  mouse.down = true;\n' +
'  var r = cv.getBoundingClientRect();\n' +
'  mouse.x = (e.clientX - r.left) * (W / r.width);\n' +
'  mouse.y = (e.clientY - r.top) * (H / r.height);\n' +
'  if (G.screen === \'prematch\') onPrematchClick(mouse.x, mouse.y);\n' +
'  else if (G.screen === \'play\') { G.charging = true; }\n' +
'  else if (G.screen === \'penalty\') onPenClick();\n' +
'  else onEnter();\n' +
'});\n' +
'window.addEventListener(\'mouseup\', function () {\n' +
'  if (mouse.down && G.charging && G.screen === \'play\') { onShoot(G.charge); G.charge = 0; }\n' +
'  mouse.down = false; G.charging = false;\n' +
'});\n' +
'function moveInput() {\n' +
'  var x = 0, y = 0;\n' +
'  if (keys.KeyW || keys.ArrowUp) y -= 1;\n' +
'  if (keys.KeyS || keys.ArrowDown) y += 1;\n' +
'  if (keys.KeyA || keys.ArrowLeft) x -= 1;\n' +
'  if (keys.KeyD || keys.ArrowRight) x += 1;\n' +
'  if (x !== 0 && y !== 0) { x *= 0.7071; y *= 0.7071; }\n' +
'  return [x, y];\n' +
'}\n' +
'function setFormation(key) {\n' +
'  if (FORMATIONS[key] && G.formation !== key) {\n' +
'    G.formation = key; applyFormation(); sfx(\'click\');\n' +
'    if (G.screen === \'play\') setMsg(\'Formation: \' + FORMATIONS[key].name, 2);\n' +
'  }\n' +
'}\n' +
'\n' +
'// ---------------- screen flow ----------------\n' +
'function go(screen) { G.screen = screen; G.phase = screen; G.screenT = 0; }\n' +
'function startMatch() {\n' +
'  G.score = [0, 0]; G.half = 1; G.playT = 0; G.shots = [0, 0]; G.saves = [0, 0]; G.possT = [0, 0];\n' +
'  G.pen = null; G.penLog = []; G.won = false; G.cupWon = false;\n' +
'  buildTeams();\n' +
'  go(\'entrance\'); G.entStep = 0;\n' +
'  setBanner(CUP[G.cupRound].stage, TEAMS.LAN.name + \' vs \' + TEAMS[G.oppKey].name, 2.4);\n' +
'}\n' +
'function startCoinToss() {\n' +
'  G.coinWinner = rng() < 0.5 ? 0 : 1;\n' +
'  G.kickoffTeam = G.coinWinner;\n' +
'  go(\'coin\'); G.coinY = 0; G.coinSpin = 0;\n' +
'  sfx(\'coin\');\n' +
'}\n' +
'function startKickoff() {\n' +
'  placeKickoff(G.kickoffTeam);\n' +
'  go(\'kickoff\');\n' +
'  setBanner(\'KICK OFF\', (G.kickoffTeam === 0 ? TEAMS.LAN.name : TEAMS[G.oppKey].name) + \' to start\', 1.8);\n' +
'  sfx(\'whistle\');\n' +
'}\n' +
'function startPlay() { go(\'play\'); }\n' +
'function startHalftime() {\n' +
'  go(\'halftime\'); G.htStep = 0;\n' +
'  setBanner(\'HALF-TIME\', scoreLine() + \' — teams head to the tunnel\', 3);\n' +
'  sfx(\'whistle\');\n' +
'}\n' +
'function startSecondHalf() {\n' +
'  G.half = 2; G.playT = 0;\n' +
'  G.kickoffTeam = oppTeam(G.coinWinner);\n' +
'  applyFormation();\n' +
'  startKickoff();\n' +
'}\n' +
'function startFulltime() {\n' +
'  go(\'fulltime\'); G.ftStep = 0;\n' +
'  sfx(\'whistle3\');\n' +
'  if (G.score[0] > G.score[1]) { G.won = true; if (G.cupRound === 2) G.cupWon = true; }\n' +
'  else if (G.score[0] < G.score[1]) { G.won = false; }\n' +
'  else { startPenalties(); return; }\n' +
'  setBanner(\'FULL-TIME\', scoreLine(), 3);\n' +
'}\n' +
'function scoreLine() { return TEAMS.LAN.short + \' \' + G.score[0] + \' - \' + G.score[1] + \' \' + TEAMS[G.oppKey].short; }\n' +
'function onEnter() {\n' +
'  if (G.screen === \'title\') { go(\'prematch\'); sfx(\'click\'); }\n' +
'  else if (G.screen === \'prematch\') { startMatch(); }\n' +
'  else if (G.screen === \'halftime\' && G.htStep >= 2) { startSecondHalf(); }\n' +
'  else if (G.screen === \'fulltime\' && G.ftStep >= 2) {\n' +
'    if (G.won && G.cupRound < 2) { G.cupRound++; go(\'prematch\'); }\n' +
'    else if (G.cupWon) { go(\'title\'); G.cupRound = 0; }\n' +
'    else { go(\'prematch\'); }\n' +
'  }\n' +
'}\n' +
'function onPrematchClick(x, y) {\n' +
'  for (var i = 0; i < 4; i++) {\n' +
'    var bx = 150 + i * 250, by = 168, bw = 230, bh = 82;\n' +
'    if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) { setFormation(FORM_KEYS[i]); return; }\n' +
'  }\n' +
'  var opps = [\'EMB\', \'NOR\', \'AUR\'];\n' +
'  for (var j = 0; j < 3; j++) {\n' +
'    var ox = 150 + j * 250, oy = 306, ow = 230, oh = 64;\n' +
'    if (x >= ox && x <= ox + ow && y >= oy && y <= oy + oh) {\n' +
'      G.oppKey = opps[j];\n' +
'      for (var c = 0; c < 3; c++) if (CUP[c].opp === opps[j]) G.cupRound = c;\n' +
'      buildTeams(); sfx(\'click\'); return;\n' +
'    }\n' +
'  }\n' +
'}\n' +
'\n' +
'// ---------------- play logic ----------------\n' +
'function aimDir() {\n' +
'  var p = players[G.active];\n' +
'  var dx = mouse.x - p.x, dy = mouse.y - p.y;\n' +
'  var d = Math.sqrt(dx * dx + dy * dy);\n' +
'  if (d < 12) { dx = p.face; dy = 0; d = 1; }\n' +
'  return [dx / d, dy / d];\n' +
'}\n' +
'function onPassKey() {\n' +
'  if (G.screen !== \'play\' || G.paused) return;\n' +
'  var carrier = ball.owner;\n' +
'  if (!carrier || carrier.team !== 0) return;\n' +
'  var through = !!(keys.ShiftLeft || keys.ShiftRight);\n' +
'  doPass(carrier, through);\n' +
'}\n' +
'function doPass(carrier, through) {\n' +
'  var a = aimDir();\n' +
'  var best = null, bestScore = -1e9;\n' +
'  for (var i = 0; i < players.length; i++) {\n' +
'    var p = players[i];\n' +
'    if (p.team !== carrier.team || p === carrier || p.idx === 0) continue;\n' +
'    var dx = p.x - carrier.x, dy = p.y - carrier.y;\n' +
'    var d = Math.sqrt(dx * dx + dy * dy);\n' +
'    if (d < 20 || d > 520) continue;\n' +
'    var dot = (dx * a[0] + dy * a[1]) / d;\n' +
'    var fwd = p.team === 0 ? 1 : -1;\n' +
'    var prog = (dx * fwd) / 520;\n' +
'    var s = dot * 2 + prog * 0.8 - d / 520;\n' +
'    if (through) { var lead = (p.vx * fwd > 0 ? 1 : 0.4); s += lead * 0.5; }\n' +
'    if (s > bestScore) { bestScore = s; best = p; }\n' +
'  }\n' +
'  if (!best) return;\n' +
'  var mult = through ? 1.25 * FORMATIONS[G.formation].through : 1.0;\n' +
'  var tx = best.x, ty = best.y;\n' +
'  if (through) {\n' +
'    var fwd2 = best.team === 0 ? 1 : -1;\n' +
'    tx = best.x + fwd2 * 70 * mult + best.vx * 6;\n' +
'    ty = best.y + best.vy * 6;\n' +
'    tx = clamp(tx, P.x + 30, P.x + P.w - 30);\n' +
'    ty = clamp(ty, P.y + 30, P.y + P.h - 30);\n' +
'    setMsg(through && G.formation === \'C\' ? \'THROUGH BALL! North Wing!\' : \'THROUGH BALL!\', 1.6);\n' +
'  }\n' +
'  var dx2 = tx - ball.x, dy2 = ty - ball.y;\n' +
'  var d2 = Math.sqrt(dx2 * dx2 + dy2 * dy2) || 1;\n' +
'  var spd = clamp(d2 / 14, 4.5, 8.5) * (through ? 1.12 : 1);\n' +
'  ball.vx = dx2 / d2 * spd; ball.vy = dy2 / d2 * spd;\n' +
'  ball.z = 0; ball.vz = 0;\n' +
'  carrier.hasBall = false; ball.owner = null;\n' +
'  ball.passTarget = best; ball.passThrough = through;\n' +
'  sfx(\'pass\');\n' +
'  if (carrier.team === 0) { G.active = best.idx; }\n' +
'}\n' +
'function onShoot(power) {\n' +
'  if (G.screen !== \'play\' || G.paused) return;\n' +
'  var carrier = ball.owner;\n' +
'  if (!carrier || carrier.team !== 0) return;\n' +
'  shootBall(carrier, power);\n' +
'}\n' +
'function shootBall(shooter, power) {\n' +
'  var a = aimDir();\n' +
'  var p = clamp(power == null ? 0.6 : power, 0.25, 1);\n' +
'  var spd = 5.5 + p * 6.5;\n' +
'  ball.vx = a[0] * spd; ball.vy = a[1] * spd;\n' +
'  ball.vz = p * 2.2; ball.z = 0;\n' +
'  ball.shot = true; ball.shooter = shooter;\n' +
'  shooter.hasBall = false; ball.owner = null; ball.passTarget = null;\n' +
'  G.shots[shooter.team]++;\n' +
'  G.shotFlash = 0.5; G.shotArrow = 0.8;\n' +
'  var gk = gkOf(oppTeam(shooter.team));\n' +
'  var goalX = shooter.team === 0 ? P.x + P.w : P.x;\n' +
'  var distGoal = Math.abs(goalX - ball.x);\n' +
'  if (distGoal < 420) keeperDive(gk, shooter.team, p);\n' +
'  sfx(\'kick\');\n' +
'  shooter.kickFlash = 0.25;\n' +
'}\n' +
'function keeperDive(gk, atkTeam, power) {\n' +
'  if (gk.dive > 0) return;\n' +
'  var goalX = atkTeam === 0 ? P.x + P.w : P.x;\n' +
'  var t = Math.abs(goalX - ball.x) / Math.max(1, Math.abs(ball.vx));\n' +
'  var predY = ball.y + ball.vy * t;\n' +
'  predY = clamp(predY, GOAL.top + 8, GOAL.bot - 8);\n' +
'  var err = (power > 0.75 ? rr(-34, 34) : rr(-20, 20)) + (TEAMS[gk.key].rating - 2) * -6;\n' +
'  var targetY = clamp(predY + err, GOAL.top + 6, GOAL.bot - 6);\n' +
'  gk.dive = 1; gk.diveT = 0; gk.diveDir = targetY >= gk.y ? 1 : -1; gk.diveY = targetY;\n' +
'  var tSec = Math.abs(goalX - ball.x) / (Math.abs(ball.vx) * 60 + 1);\n' +
'  gk.diveRate = 1 / Math.max(0.3, tSec * 0.9);\n' +
'  gk.diveReach = clamp(0.55 + (1 - power) * 0.35 + (TEAMS[gk.key].rating - 2) * 0.05, 0.4, 0.95);\n' +
'}\n' +
'function onTackle() {\n' +
'  if (G.screen !== \'play\' || G.paused) return;\n' +
'  var p = players[G.active];\n' +
'  if (p.slide > 0 || p.cool > 0) return;\n' +
'  p.slide = 1; p.slideT = 0; p.cool = 0.9;\n' +
'  var carrier = ball.owner;\n' +
'  if (carrier && carrier.team !== 0 && dist(p.x, p.y, carrier.x, carrier.y) < 46) {\n' +
'    if (rng() < 0.62) {\n' +
'      ball.owner = p; p.hasBall = true; carrier.hasBall = false;\n' +
'      ball.vx = 0; ball.vy = 0;\n' +
'      setMsg(\'Tackle won!\', 1.2);\n' +
'    } else { G.fouls[0]++; setMsg(\'Foul! Free ball\', 1.2); ball.owner = null; carrier.hasBall = false; ball.vx = p.face * 3; ball.vy = rr(-2, 2); }\n' +
'  }\n' +
'}\n' +
'function movePlayer(p, tx, ty, spd, dt) {\n' +
'  var dx = tx - p.x, dy = ty - p.y;\n' +
'  var d = Math.sqrt(dx * dx + dy * dy);\n' +
'  if (d < 4) { p.vx *= 0.7; p.vy *= 0.7; p.moving = false; return; }\n' +
'  var s = Math.min(spd, d * 0.12);\n' +
'  p.vx = dx / d * s; p.vy = dy / d * s;\n' +
'  p.x += p.vx * dt * 60; p.y += p.vy * dt * 60;\n' +
'  p.face = dx >= 0 ? 1 : -1;\n' +
'  p.moving = true;\n' +
'  p.run += d > 2 ? 0.35 : 0.12;\n' +
'}\n' +
'function clampToPitch(p, m) {\n' +
'  p.x = clamp(p.x, P.x + (m || 14), P.x + P.w - (m || 14));\n' +
'  p.y = clamp(p.y, P.y + (m || 14), P.y + P.h - (m || 14));\n' +
'}\n' +
'function updatePlay(dt) {\n' +
'  if (G.paused) return;\n' +
'  G.playT += dt;\n' +
'  var halfSecs = G.playT;\n' +
'  var matchMin = Math.floor(halfSecs / G.halfLen * 45) + (G.half === 2 ? 45 : 0);\n' +
'  G.matchMin = Math.min(90, matchMin);\n' +
'  G.matchSec = Math.floor((halfSecs / G.halfLen * 45 % 1) * 60);\n' +
'  if (halfSecs >= G.halfLen) {\n' +
'    if (G.half === 1) { startHalftime(); return; }\n' +
'    startFulltime(); return;\n' +
'  }\n' +
'  if (Math.abs(G.score[0] - G.score[1]) >= 5 && halfSecs > G.halfLen * 0.5) { startFulltime(); return; }\n' +
'  // possession clock\n' +
'  var o = ball.owner;\n' +
'  if (o) G.possT[o.team] += dt;\n' +
'  var tot = G.possT[0] + G.possT[1];\n' +
'  if (tot > 0) { G.possession = [Math.round(G.possT[0] / tot * 100), Math.round(G.possT[1] / tot * 100)]; }\n' +
'  // charge shot power\n' +
'  if (G.charging) G.charge = Math.min(1, G.charge + dt * 1.4);\n' +
'  // --- human controlled player ---\n' +
'  var me = players[G.active];\n' +
'  if (me) {\n' +
'    var mv = moveInput();\n' +
'    var sprint = keys.ShiftLeft || keys.ShiftRight;\n' +
'    var spd = me.speed * (sprint && me.stamina > 5 ? 1.35 : 1);\n' +
'    if (sprint && (mv[0] !== 0 || mv[1] !== 0)) me.stamina = Math.max(0, me.stamina - dt * 22);\n' +
'    else me.stamina = Math.min(100, me.stamina + dt * 9);\n' +
'    if (me.slide > 0) { me.slideT += dt; me.x += me.face * 3.4; me.y += 0; if (me.slideT > 0.32) me.slide = 0; }\n' +
'    else if (mv[0] !== 0 || mv[1] !== 0) {\n' +
'      me.x += mv[0] * spd * dt * 60;\n' +
'      me.y += mv[1] * spd * dt * 60;\n' +
'      me.face = mv[0] !== 0 ? (mv[0] > 0 ? 1 : -1) : me.face;\n' +
'      me.moving = true; me.run += 0.35;\n' +
'    } else { me.moving = false; me.vx *= 0.7; me.vy *= 0.7; }\n' +
'    if (me.cool > 0) me.cool -= dt;\n' +
'    clampToPitch(me, 14);\n' +
'  }\n' +
'  // --- AI: teammates + opponents ---\n' +
'  for (var i = 0; i < players.length; i++) {\n' +
'    var p = players[i];\n' +
'    if (p.team === 0 && p.idx === G.active) continue;\n' +
'    if (p.idx === 0) { updateGK(p, dt); continue; }\n' +
'    updateOutfieldAI(p, dt);\n' +
'  }\n' +
'  // --- ball ---\n' +
'  updateBall(dt);\n' +
'  // --- replay ring buffer ---\n' +
'  G.replay.push(snapshot());\n' +
'  if (G.replay.length > 240) G.replay.shift();\n' +
'  // --- timers ---\n' +
'  if (G.shotFlash > 0) G.shotFlash -= dt;\n' +
'  if (G.shotArrow > 0) G.shotArrow -= dt;\n' +
'  if (G.shake > 0) G.shake -= dt;\n' +
'  if (G.crowdWave > 0) G.crowdWave -= dt;\n' +
'  for (var j = 0; j < players.length; j++) if (players[j].kickFlash > 0) players[j].kickFlash -= dt;\n' +
'}\n' +
'function snapshot() {\n' +
'  var s = { bx: ball.x, by: ball.y, bz: ball.z, ps: [] };\n' +
'  for (var i = 0; i < players.length; i++) s.ps.push([players[i].x, players[i].y, players[i].dive]);\n' +
'  return s;\n' +
'}\n' +
'function updateGK(p, dt) {\n' +
'  if (p.dive > 0) {\n' +
'    p.diveT += dt * (p.diveRate || 1.8);\n' +
'    var k = Math.min(1, p.diveT);\n' +
'    var gy = p.y + (p.diveY - p.y) * Math.min(1, k * 1.6);\n' +
'    p.y = gy;\n' +
'    if (p.diveT > 1.4) { p.dive = 0; p.diveT = 0; }\n' +
'    return;\n' +
'  }\n' +
'  var goalX = p.team === 0 ? P.x + 14 : P.x + P.w - 14;\n' +
'  var tx = goalX;\n' +
'  var ty = clamp(ball.y, GOAL.top + 14, GOAL.bot - 14);\n' +
'  var ballClose = Math.abs(ball.x - goalX) < 300;\n' +
'  var sp = ballClose ? p.speed * 1.15 : p.speed * 0.5;\n' +
'  movePlayer(p, tx, ty, sp, dt);\n' +
'  clampToPitch(p, 14);\n' +
'  // pick up loose balls near the goal\n' +
'  if (!ball.owner && dist(p.x, p.y, ball.x, ball.y) < 20 && Math.abs(ball.vx) < 4 && Math.abs(ball.vy) < 4) {\n' +
'    ball.owner = p; p.hasBall = true; ball.vx = 0; ball.vy = 0;\n' +
'    setTimeout(function () { if (ball.owner === p) gkDistribute(p); }, 700);\n' +
'  }\n' +
'}\n' +
'function gkDistribute(p) {\n' +
'  if (ball.owner !== p) return;\n' +
'  var mates = [];\n' +
'  for (var i = 0; i < players.length; i++) if (players[i].team === p.team && players[i].idx !== 0) mates.push(players[i]);\n' +
'  var m = mates[Math.floor(rng() * mates.length)];\n' +
'  var dx = m.x - ball.x, dy = m.y - ball.y;\n' +
'  var d = Math.sqrt(dx * dx + dy * dy) || 1;\n' +
'  ball.vx = dx / d * 6; ball.vy = dy / d * 6;\n' +
'  p.hasBall = false; ball.owner = null; ball.passTarget = m;\n' +
'  sfx(\'pass\');\n' +
'}\n' +
'function updateOutfieldAI(p, dt) {\n' +
'  var h = homeXY(p);\n' +
'  var owner = ball.owner;\n' +
'  var ballLoose = !owner;\n' +
'  var myBall = owner === p;\n' +
'  var atkDir = p.team === 0 ? 1 : -1;\n' +
'  var goalX = p.team === 0 ? P.x + P.w : P.x;\n' +
'  var goalY = CY;\n' +
'  if (myBall) {\n' +
'    // dribble toward goal, pass if pressed, shoot if close\n' +
'    var dGoal = dist(p.x, p.y, goalX, goalY);\n' +
'    var press = 0;\n' +
'    for (var i = 0; i < players.length; i++) {\n' +
'      var q = players[i];\n' +
'      if (q.team !== p.team && dist(q.x, q.y, p.x, p.y) < 60) press++;\n' +
'    }\n' +
'    if (dGoal < 240 && rng() < 0.05) { shootBall(p, rr(0.5, 0.95)); return; }\n' +
'    if (press >= 2 && rng() < 0.06) { doPassAI(p); return; }\n' +
'    var tx = goalX - atkDir * 40, ty = goalY + (p.y - goalY) * 0.4;\n' +
'    movePlayer(p, tx, ty, p.speed * 0.92, dt);\n' +
'    clampToPitch(p, 14);\n' +
'    return;\n' +
'  }\n' +
'  if (owner && owner.team === p.team) {\n' +
'    // support run: push up, stay in a lane\n' +
'    var hx = h[0] + atkDir * 60, hy = h[1];\n' +
'    movePlayer(p, hx, hy, p.speed * 0.8, dt);\n' +
'    clampToPitch(p, 14);\n' +
'    return;\n' +
'  }\n' +
'  // defending / loose ball: nearest 2 press, rest hold shape\n' +
'  var isChaser = false;\n' +
'  var dBall = dist(p.x, p.y, ball.x, ball.y);\n' +
'  var nearer = 0;\n' +
'  for (var j = 0; j < players.length; j++) {\n' +
'    var r = players[j];\n' +
'    if (r.team === p.team && r.idx !== 0 && dist(r.x, r.y, ball.x, ball.y) < dBall) nearer++;\n' +
'  }\n' +
'  if (nearer < 2) isChaser = true;\n' +
'  if (isChaser) {\n' +
'    var px = ball.x + (ball.vx || 0) * 4, py = ball.y + (ball.vy || 0) * 4;\n' +
'    movePlayer(p, px, py, p.speed, dt);\n' +
'  } else {\n' +
'    var bx = ball.x, by = ball.y;\n' +
'    var pull = 0.35;\n' +
'    var mx = h[0] + (bx - h[0]) * pull, my = h[1] + (by - h[1]) * pull;\n' +
'    movePlayer(p, mx, my, p.speed * 0.85, dt);\n' +
'  }\n' +
'  clampToPitch(p, 14);\n' +
'  // steal a loose ball\n' +
'  if (ballLoose && dist(p.x, p.y, ball.x, ball.y) < 16 && Math.abs(ball.vx) < 5 && Math.abs(ball.vy) < 5) {\n' +
'    ball.owner = p; p.hasBall = true; ball.vx = 0; ball.vy = 0; ball.passTarget = null;\n' +
'    if (p.team === 0) { G.active = p.idx; }\n' +
'  }\n' +
'}\n' +
'function doPassAI(p) {\n' +
'  var atkDir = p.team === 0 ? 1 : -1;\n' +
'  var best = null, bd = 1e9;\n' +
'  for (var i = 0; i < players.length; i++) {\n' +
'    var q = players[i];\n' +
'    if (q.team !== p.team || q === p || q.idx === 0) continue;\n' +
'    var fwd = (q.x - p.x) * atkDir;\n' +
'    if (fwd < 10) continue;\n' +
'    var d = dist(p.x, p.y, q.x, q.y);\n' +
'    if (d < bd) { bd = d; best = q; }\n' +
'  }\n' +
'  if (!best) return;\n' +
'  var dx = best.x - ball.x, dy = best.y - ball.y;\n' +
'  var d2 = Math.sqrt(dx * dx + dy * dy) || 1;\n' +
'  var spd = clamp(d2 / 14, 4.5, 8);\n' +
'  ball.vx = dx / d2 * spd; ball.vy = dy / d2 * spd;\n' +
'  p.hasBall = false; ball.owner = null; ball.passTarget = best;\n' +
'  sfx(\'pass\');\n' +
'}\n' +
'function updateBall(dt) {\n' +
'  var o = ball.owner;\n' +
'  if (o) {\n' +
'    ball.x = o.x + o.face * 14;\n' +
'    ball.y = o.y + 10;\n' +
'    ball.vx = 0; ball.vy = 0;\n' +
'    ball.z = 0;\n' +
'    return;\n' +
'  }\n' +
'  ball.x += ball.vx * dt * 60;\n' +
'  ball.y += ball.vy * dt * 60;\n' +
'  ball.spin += Math.abs(ball.vx) * 0.1;\n' +
'  if (ball.z > 0 || ball.vz !== 0) {\n' +
'    ball.vz -= 0.12;\n' +
'    ball.z += ball.vz;\n' +
'    if (ball.z <= 0) { ball.z = 0; ball.vz = 0; }\n' +
'  }\n' +
'  ball.vx *= 0.992; ball.vy *= 0.992;\n' +
'  if (Math.abs(ball.vx) < 0.05) ball.vx = 0;\n' +
'  if (Math.abs(ball.vy) < 0.05) ball.vy = 0;\n' +
'  ball.trail.push([ball.x, ball.y]);\n' +
'  if (ball.trail.length > 14) ball.trail.shift();\n' +
'  // walls: top/bottom always bounce; left/right bounce except goal mouths\n' +
'  if (ball.y < P.y + 7) { ball.y = P.y + 7; ball.vy = Math.abs(ball.vy) * 0.7; }\n' +
'  if (ball.y > P.y + P.h - 7) { ball.y = P.y + P.h - 7; ball.vy = -Math.abs(ball.vy) * 0.7; }\n' +
'  var inMouth = ball.y > GOAL.top && ball.y < GOAL.bot;\n' +
'  if (ball.x < P.x + 7) {\n' +
'    if (inMouth && ball.z < 26) { goalScored(1); return; }\n' +
'    ball.x = P.x + 7; ball.vx = Math.abs(ball.vx) * 0.7;\n' +
'  }\n' +
'  if (ball.x > P.x + P.w - 7) {\n' +
'    if (inMouth && ball.z < 26) { goalScored(0); return; }\n' +
'    ball.x = P.x + P.w - 7; ball.vx = -Math.abs(ball.vx) * 0.7;\n' +
'  }\n' +
'  // keeper save check: diving GK body blocks the ball\n' +
'  for (var t = 0; t < 2; t++) {\n' +
'    var gk = gkOf(t);\n' +
'    if (gk.dive > 0 && !ball.owner) {\n' +
'      var gd = dist(gk.x, gk.y, ball.x, ball.y);\n' +
'      var reach = 40;\n' +
'      if (gd < reach && ball.z < 30) {\n' +
'        if (gk.diveT > 0.1 && gk.diveT < 1.35) {\n' +
'          // save! catch or punch\n' +
'          G.saves[t]++;\n' +
'          ball.shot = false;\n' +
'          var fast = Math.abs(ball.vx) + Math.abs(ball.vy) > 9;\n' +
'          if (fast || rng() < 0.4) {\n' +
'            ball.vx = (t === 0 ? 1 : -1) * rr(4, 7); ball.vy = rr(-4, 4);\n' +
'            setMsg((t === 0 ? TEAMS.LAN.short : TEAMS[G.oppKey].short) + \' keeper PUNCHES it clear!\', 1.8);\n' +
'          } else {\n' +
'            ball.owner = gk; gk.hasBall = true; ball.vx = 0; ball.vy = 0;\n' +
'            setMsg((t === 0 ? TEAMS.LAN.short : TEAMS[G.oppKey].short) + \' keeper CATCHES it!\', 1.8);\n' +
'            setTimeout(function () { if (ball.owner === gk) gkDistribute(gk); }, 700);\n' +
'          }\n' +
'          sfx(\'save\');\n' +
'          G.crowdWave = 1.2;\n' +
'          return;\n' +
'        }\n' +
'      }\n' +
'    }\n' +
'  }\n' +
'  // pass reception: target collects the ball when it arrives\n' +
'  var pt = ball.passTarget;\n' +
'  if (pt && !ball.owner) {\n' +
'    if (dist(pt.x, pt.y, ball.x, ball.y) < 18) {\n' +
'      ball.owner = pt; pt.hasBall = true; ball.vx = 0; ball.vy = 0; ball.passTarget = null;\n' +
'      if (pt.team === 0) G.active = pt.idx;\n' +
'    }\n' +
'  }\n' +
'  // loose-ball interception by a nearby player\n' +
'  if (!ball.owner && Math.abs(ball.vx) + Math.abs(ball.vy) < 7) {\n' +
'    for (var i = 0; i < players.length; i++) {\n' +
'      var p = players[i];\n' +
'      if (p.idx === 0) continue;\n' +
'      if (dist(p.x, p.y, ball.x, ball.y) < 15) {\n' +
'        ball.owner = p; p.hasBall = true; ball.vx = 0; ball.vy = 0; ball.passTarget = null;\n' +
'        if (p.team === 0) G.active = p.idx;\n' +
'        break;\n' +
'      }\n' +
'    }\n' +
'  }\n' +
'}\n' +
'function goalScored(team) {\n' +
'  G.score[team]++;\n' +
'  G.goalTeam = team;\n' +
'  var scorer = ball.shooter && ball.shooter.team === team ? ball.shooter : nearestToBall(team);\n' +
'  G.goalScorer = scorer;\n' +
'  ball.shot = false;\n' +
'  ball.owner = null;\n' +
'  G.shake = 0.6; G.crowdWave = 2.5; G.slowmo = 0.9;\n' +
'  sfx(\'goal\');\n' +
'  go(\'goal\');\n' +
'  G.replayT = 0;\n' +
'  setBanner(\'GOAL!\', (team === 0 ? TEAMS.LAN.name : TEAMS[G.oppKey].name) + \' score — \' + scoreLine(), 3.2);\n' +
'}\n' +
'\n' +
'// ---------------- penalties ----------------\n' +
'function startPenalties() {\n' +
'  G.pen = { round: 1, turn: 0, score: [0, 0], kicks: [0, 0], sub: \'aim\', t: 0, aimX: 0, aimY: 0, power: 0, powerDir: 1, gkX: 0, gkDive: 0, gkDiveT: 0, ballT: 0, result: \'\', done: false };\n' +
'  G.penLog = [];\n' +
'  go(\'penalty\');\n' +
'  setBanner(\'PENALTY SHOOTOUT\', \'Draw at full-time — spot kicks decide the cup\', 3);\n' +
'  sfx(\'whistle\');\n' +
'}\n' +
'function penShooterTeam() { return G.pen.turn === 0 ? 0 : 1; }\n' +
'function penKickoff() {\n' +
'  var p = G.pen;\n' +
'  p.sub = \'aim\'; p.t = 0; p.power = 0; p.powerDir = 1;\n' +
'  p.aimX = 0; p.aimY = 0; p.gkX = 0; p.gkDive = 0; p.gkDiveT = 0; p.ballT = 0; p.result = \'\';\n' +
'  ball.x = CX; ball.y = P.y + P.h - 130; ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0; ball.owner = null;\n' +
'}\n' +
'function onPenClick() {\n' +
'  var p = G.pen;\n' +
'  if (!p || p.done) return;\n' +
'  if (p.sub === \'aim\') {\n' +
'    if (penShooterTeam() === 0) {\n' +
'      p.sub = \'power\';\n' +
'    }\n' +
'  } else if (p.sub === \'power\') {\n' +
'    penTakeKick(p.power);\n' +
'  }\n' +
'}\n' +
'function penTakeKick(power) {\n' +
'  var p = G.pen;\n' +
'  var team = penShooterTeam();\n' +
'  var goalX = P.x + P.w / 2;\n' +
'  var tx, ty;\n' +
'  if (team === 0) {\n' +
'    tx = clamp(mouse.x, P.x + 40, P.x + P.w - 40);\n' +
'    ty = clamp(mouse.y, GOAL.top + 10, GOAL.bot - 10);\n' +
'    tx = CX + (tx - CX) * 0.5;\n' +
'  } else {\n' +
'    tx = CX + rr(-220, 220);\n' +
'    ty = rr(GOAL.top + 12, GOAL.bot - 12);\n' +
'  }\n' +
'  var gk = gkOf(oppTeam(team));\n' +
'  // keeper dives: AI reads the shot with error; player GK dives with A/D + Space\n' +
'  var gkDiveTo = 0;\n' +
'  if (team === 0) {\n' +
'    gkDiveTo = (tx - CX) + rr(-90, 90);\n' +
'  } else {\n' +
'    var mv = moveInput();\n' +
'    gkDiveTo = mv[0] * 220;\n' +
'  }\n' +
'  p.gkDive = gkDiveTo;\n' +
'  p.gkDiveT = 0;\n' +
'  var err = Math.abs(gkDiveTo - (tx - CX));\n' +
'  var scored = err > 70 || power < 0.25;\n' +
'  if (power < 0.25) scored = false;\n' +
'  p.sub = \'flight\'; p.ballT = 0;\n' +
'  p.targetX = tx; p.targetY = ty; p.scored = scored;\n' +
'  p.kickTeam = team;\n' +
'  ball.vx = 0; ball.vy = 0;\n' +
'  sfx(\'kick\');\n' +
'}\n' +
'function penResolve() {\n' +
'  var p = G.pen;\n' +
'  var team = p.kickTeam;\n' +
'  p.kicks[team]++;\n' +
'  if (p.scored) {\n' +
'    p.score[team]++;\n' +
'    p.result = (team === 0 ? TEAMS.LAN.short : TEAMS[G.oppKey].short) + \' SCORES!\';\n' +
'    sfx(\'goal\');\n' +
'  } else {\n' +
'    p.result = (team === 0 ? TEAMS.LAN.short : TEAMS[G.oppKey].short) + \' keeper SAVES it!\';\n' +
'    G.saves[oppTeam(team)]++;\n' +
'    sfx(\'save\');\n' +
'  }\n' +
'  G.penLog.push(p.result);\n' +
'  p.sub = \'result\'; p.t = 0;\n' +
'}\n' +
'function penNext() {\n' +
'  var p = G.pen;\n' +
'  var a = p.score[0], b = p.score[1], ka = p.kicks[0], kb = p.kicks[1];\n' +
'  if (ka >= 5 && kb >= 5) {\n' +
'    if (a !== b) { penFinish(a > b ? 0 : 1); return; }\n' +
'    p.round++;\n' +
'  } else if (ka >= 5 && kb >= 5) { penFinish(a > b ? 0 : 1); return; }\n' +
'  else if (ka === 5 && a > b + (5 - kb)) { penFinish(0); return; }\n' +
'  else if (kb === 5 && b > a + (5 - ka)) { penFinish(1); return; }\n' +
'  else if (ka > 5 || kb > 5) {\n' +
'    if (a !== b) { penFinish(a > b ? 0 : 1); return; }\n' +
'  }\n' +
'  p.turn = 1 - p.turn;\n' +
'  penKickoff();\n' +
'}\n' +
'function penFinish(winner) {\n' +
'  var p = G.pen;\n' +
'  p.done = true;\n' +
'  G.won = winner === 0;\n' +
'  if (G.won && G.cupRound === 2) G.cupWon = true;\n' +
'  G.score = [G.score[0], G.score[1]];\n' +
'  go(\'fulltime\'); G.ftStep = 0;\n' +
'  sfx(\'whistle3\');\n' +
'  setBanner(\'FULL-TIME\', scoreLine() + \' (pens \' + p.score[0] + \'-\' + p.score[1] + \')\', 3);\n' +
'}\n' +
'\n' +
'// ---------------- screen updates ----------------\n' +
'function update(dt) {\n' +
'  G.t += dt;\n' +
'  G.screenT += dt;\n' +
'  if (G.bannerT > 0) G.bannerT -= dt;\n' +
'  if (G.subT > 0) G.subT -= dt;\n' +
'  if (G.msgT > 0) G.msgT -= dt;\n' +
'  if (G.slowmo > 0) G.slowmo -= dt;\n' +
'  if (G.screen === \'title\') { updateTitle(dt); return; }\n' +
'  if (G.screen === \'prematch\') { updatePrematch(dt); return; }\n' +
'  if (G.screen === \'entrance\') { updateEntrance(dt); return; }\n' +
'  if (G.screen === \'coin\') { updateCoin(dt); return; }\n' +
'  if (G.screen === \'kickoff\') { if (G.screenT > 1.6) startPlay(); return; }\n' +
'  if (G.screen === \'play\') { updatePlay(dt); return; }\n' +
'  if (G.screen === \'goal\') { updateGoal(dt); return; }\n' +
'  if (G.screen === \'halftime\') { updateHalftime(dt); return; }\n' +
'  if (G.screen === \'penalty\') { updatePenalty(dt); return; }\n' +
'  if (G.screen === \'fulltime\') { updateFulltime(dt); return; }\n' +
'}\n' +
'function updateTitle(dt) {\n' +
'  if (G.screenT > 0.2 && !G._titleBuilt) { G._titleBuilt = true; buildTeams(); placeKickoff(0); }\n' +
'}\n' +
'function updatePrematch(dt) {\n' +
'  if (!players.length) { buildTeams(); placeKickoff(0); }\n' +
'}\n' +
'function updateEntrance(dt) {\n' +
'  var step = G.entStep;\n' +
'  var t = G.screenT;\n' +
'  if (step === 0) {\n' +
'    // teams walk in from the tunnels\n' +
'    for (var i = 0; i < players.length; i++) {\n' +
'      var p = players[i];\n' +
'      var target = p.team === 0 ? (P.x - 30 + (i % 8) * 10) : (P.x + P.w + 30 - (i % 8) * 10);\n' +
'      var ty = CY - 90 + (i % 8) * 26;\n' +
'      if (p.team === 0) { p.x = lerp(p.x, CX - 120, 0.02); }\n' +
'      else { p.x = lerp(p.x, CX + 120, 0.02); }\n' +
'      p.y = lerp(p.y, ty, 0.05);\n' +
'      p.run += 0.25; p.moving = true;\n' +
'    }\n' +
'    if (t > 2.6) { G.entStep = 1; sfx(\'whistle\'); setBanner(\'BOTH TEAMS ARE OUT\', \'Line up at midfield — referee blows the whistle\', 2); }\n' +
'  } else if (step === 1) {\n' +
'    for (var j = 0; j < players.length; j++) {\n' +
'      var q = players[j];\n' +
'      var lx = q.team === 0 ? CX - 90 : CX + 90;\n' +
'      var ly = CY - 105 + (q.idx * 30);\n' +
'      q.x = lerp(q.x, lx, 0.08); q.y = lerp(q.y, ly, 0.08);\n' +
'      q.run += 0.1; q.moving = true;\n' +
'    }\n' +
'    if (t > 4.6) { G.entStep = 2; startCoinToss(); }\n' +
'  }\n' +
'}\n' +
'function updateCoin(dt) {\n' +
'  G.coinSpin += dt * 9;\n' +
'  G.coinY = Math.abs(Math.sin(G.coinSpin)) * 60;\n' +
'  if (G.screenT > 1.8) {\n' +
'    setBanner((G.coinWinner === 0 ? TEAMS.LAN.name : TEAMS[G.oppKey].name) + \' WIN THE TOSS\', \'They will kick off\', 1.4);\n' +
'  }\n' +
'  if (G.screenT > 3.2) startKickoff();\n' +
'}\n' +
'function updateGoal(dt) {\n' +
'  G.replayT += dt;\n' +
'  var total = 4.2;\n' +
'  if (G.replayT > total) {\n' +
'    var conceding = oppTeam(G.goalTeam);\n' +
'    G.kickoffTeam = conceding;\n' +
'    placeKickoff(conceding);\n' +
'    startKickoff();\n' +
'  }\n' +
'}\n' +
'function updateHalftime(dt) {\n' +
'  var t = G.screenT;\n' +
'  if (G.htStep === 0) {\n' +
'    for (var i = 0; i < players.length; i++) {\n' +
'      var p = players[i];\n' +
'      var tx = p.team === 0 ? P.x - 60 : P.x + P.w + 60;\n' +
'      p.x = lerp(p.x, tx, 0.03);\n' +
'      p.run += 0.2; p.moving = true;\n' +
'    }\n' +
'    if (t > 2.2) G.htStep = 1;\n' +
'  } else if (G.htStep === 1) {\n' +
'    for (var j = 0; j < players.length; j++) players[j].moving = false;\n' +
'    if (t > 3.2) G.htStep = 2;\n' +
'  }\n' +
'}\n' +
'function updatePenalty(dt) {\n' +
'  var p = G.pen;\n' +
'  if (!p) return;\n' +
'  p.t += dt;\n' +
'  if (p.sub === \'power\') {\n' +
'    p.power += p.powerDir * dt * 1.8;\n' +
'    if (p.power >= 1) { p.power = 1; p.powerDir = -1; }\n' +
'    if (p.power <= 0) { p.power = 0; p.powerDir = 1; }\n' +
'  } else if (p.sub === \'flight\') {\n' +
'    p.ballT += dt;\n' +
'    var k = Math.min(1, p.ballT / 0.45);\n' +
'    ball.x = lerp(CX, p.targetX, k);\n' +
'    ball.y = lerp(P.y + P.h - 130, p.targetY, k);\n' +
'    ball.z = Math.sin(k * Math.PI) * 18;\n' +
'    if (p.ballT >= 0.45) { ball.z = 0; penResolve(); }\n' +
'  } else if (p.sub === \'result\') {\n' +
'    if (p.t > 1.6 && !p.done) penNext();\n' +
'  } else if (p.sub === \'aim\') {\n' +
'    // AI shooter picks its spot; player aims with the mouse\n' +
'    if (penShooterTeam() === 1 && p.t > 1.2) { penTakeKick(rr(0.5, 0.9)); }\n' +
'  }\n' +
'}\n' +
'function updateFulltime(dt) {\n' +
'  var t = G.screenT;\n' +
'  if (G.ftStep === 0) {\n' +
'    for (var i = 0; i < players.length; i++) {\n' +
'      var p = players[i];\n' +
'      var lx = p.team === 0 ? CX - 60 : CX + 60;\n' +
'      var ly = 480 + ((p.idx % 4) * 30);\n' +
'      p.x = lerp(p.x, lx, 0.05); p.y = lerp(p.y, ly, 0.05);\n' +
'      p.run += 0.12; p.moving = true;\n' +
'    }\n' +
'    if (t > 2.4) G.ftStep = 1;\n' +
'  } else if (G.ftStep === 1) {\n' +
'    for (var j = 0; j < players.length; j++) {\n' +
'      var q = players[j];\n' +
'      q.moving = false;\n' +
'      q.x += Math.sin(G.t * 3 + j) * 0.4;\n' +
'    }\n' +
'    if (t > 3.4) G.ftStep = 2;\n' +
'  }\n' +
'}\n' +
'\n' +
'// ---------------- rendering ----------------\n' +
'function rect(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }\n' +
'function txt(s, x, y, size, color, align, bold) {\n' +
'  ctx.font = (bold === false ? \'\' : \'bold \') + size + \'px monospace, monospace\';\n' +
'  ctx.fillStyle = color;\n' +
'  ctx.textAlign = align || \'left\';\n' +
'  ctx.textBaseline = \'alphabetic\';\n' +
'  ctx.fillText(s, Math.round(x), Math.round(y));\n' +
'}\n' +
'function drawPitch() {\n' +
'  // night sky + stands\n' +
'  rect(0, 0, W, H, \'#0a1030\');\n' +
'  rect(0, 0, W, 92, \'#101a3e\');\n' +
'  rect(0, 628, W, 92, \'#101a3e\');\n' +
'  rect(0, 92, 84, 536, \'#101a3e\');\n' +
'  rect(1196, 92, 84, 536, \'#101a3e\');\n' +
'  // floodlight glow\n' +
'  var gl = ctx.createRadialGradient(90, 90, 10, 90, 90, 220);\n' +
'  gl.addColorStop(0, \'rgba(255,244,180,0.28)\'); gl.addColorStop(1, \'rgba(255,244,180,0)\');\n' +
'  ctx.fillStyle = gl; ctx.fillRect(0, 0, 320, 320);\n' +
'  var gr = ctx.createRadialGradient(1190, 90, 10, 1190, 90, 220);\n' +
'  gr.addColorStop(0, \'rgba(255,244,180,0.28)\'); gr.addColorStop(1, \'rgba(255,244,180,0)\');\n' +
'  ctx.fillStyle = gr; ctx.fillRect(960, 0, 320, 320);\n' +
'  // crowd: pixel people\n' +
'  for (var i = 0; i < crowd.length; i++) {\n' +
'    var c = crowd[i];\n' +
'    var bob = G.crowdWave > 0 ? Math.abs(Math.sin(G.t * 6 + c.ph)) * 3 : 0;\n' +
'    rect(c.x, c.y - 5 - bob, 4, 5, c.c);\n' +
'    rect(c.x + 1, c.y - 8 - bob, 2, 3, \'#e8b98a\');\n' +
'  }\n' +
'  // ad boards\n' +
'  var boards = [[\'STARFALL CUP\', \'#2456d8\'], [\'MAKE.FUN\', \'#f5c542\'], [\'LANTERN ROVERS\', \'#e2481f\'], [\'ZERO-G\', \'#0e9a8a\']];\n' +
'  for (var b = 0; b < 4; b++) {\n' +
'    var bx = 150 + b * 260;\n' +
'    rect(bx, 94, 240, 16, boards[b][1]);\n' +
'    txt(boards[b][0], bx + 120, 106, 11, b === 1 ? \'#20242c\' : \'#ffffff\', \'center\');\n' +
'    rect(bx, 614, 240, 16, boards[b][1]);\n' +
'    txt(boards[b][0], bx + 120, 626, 11, b === 1 ? \'#20242c\' : \'#ffffff\', \'center\');\n' +
'  }\n' +
'  // pitch grass with mow stripes\n' +
'  for (var s = 0; s < 10; s++) rect(P.x + s * (P.w / 10), P.y, P.w / 10, P.h, s % 2 ? \'#2f9e44\' : \'#2a8f3c\');\n' +
'  // worn goalmouths\n' +
'  rect(P.x, CY - 70, 60, 140, \'rgba(220,220,180,0.16)\');\n' +
'  rect(P.x + P.w - 60, CY - 70, 60, 140, \'rgba(220,220,180,0.16)\');\n' +
'  // lines\n' +
'  ctx.strokeStyle = \'#ffffff\'; ctx.lineWidth = 3;\n' +
'  ctx.strokeRect(P.x + 1.5, P.y + 1.5, P.w - 3, P.h - 3);\n' +
'  ctx.beginPath(); ctx.moveTo(CX, P.y); ctx.lineTo(CX, P.y + P.h); ctx.stroke();\n' +
'  ctx.beginPath(); ctx.arc(CX, CY, 62, 0, 6.2832); ctx.stroke();\n' +
'  ctx.fillStyle = \'#ffffff\'; ctx.fillRect(CX - 3, CY - 3, 6, 6);\n' +
'  // boxes\n' +
'  ctx.strokeRect(P.x, CY - 110, 120, 220);\n' +
'  ctx.strokeRect(P.x, CY - 60, 52, 120);\n' +
'  ctx.strokeRect(P.x + P.w - 120, CY - 110, 120, 220);\n' +
'  ctx.strokeRect(P.x + P.w - 52, CY - 60, 52, 120);\n' +
'  ctx.fillRect(P.x + 82, CY - 3, 6, 6);\n' +
'  ctx.fillRect(P.x + P.w - 88, CY - 3, 6, 6);\n' +
'  // corner arcs\n' +
'  ctx.beginPath(); ctx.arc(P.x, P.y, 16, 0, 1.5708); ctx.stroke();\n' +
'  ctx.beginPath(); ctx.arc(P.x + P.w, P.y, 16, 1.5708, 3.1416); ctx.stroke();\n' +
'  ctx.beginPath(); ctx.arc(P.x, P.y + P.h, 16, 4.7124, 6.2832); ctx.stroke();\n' +
'  ctx.beginPath(); ctx.arc(P.x + P.w, P.y + P.h, 16, 3.1416, 4.7124); ctx.stroke();\n' +
'  drawGoalPosts(P.x, 0);\n' +
'  drawGoalPosts(P.x + P.w, 1);\n' +
'}\n' +
'function drawGoalPosts(gx, side) {\n' +
'  var x0 = side === 0 ? gx - GOAL.depth : gx;\n' +
'  rect(x0, GOAL.top - 6, GOAL.depth, GOAL.bot - GOAL.top + 12, \'rgba(255,255,255,0.10)\');\n' +
'  ctx.strokeStyle = \'rgba(255,255,255,0.35)\'; ctx.lineWidth = 1;\n' +
'  for (var i = 0; i <= 4; i++) {\n' +
'    var gy = GOAL.top + (GOAL.bot - GOAL.top) * i / 4;\n' +
'    ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x0 + GOAL.depth, gy); ctx.stroke();\n' +
'  }\n' +
'  for (var j = 0; j <= 3; j++) {\n' +
'    var gx2 = x0 + GOAL.depth * j / 3;\n' +
'    ctx.beginPath(); ctx.moveTo(gx2, GOAL.top); ctx.lineTo(gx2, GOAL.bot); ctx.stroke();\n' +
'  }\n' +
'  rect(gx - 3, GOAL.top - 4, 6, GOAL.bot - GOAL.top + 8, \'#ffffff\');\n' +
'  rect(gx - 3, GOAL.top - 4, 6, 6, \'#e2481f\');\n' +
'  rect(gx - 3, GOAL.bot - 2, 6, 6, \'#e2481f\');\n' +
'}\n' +
'function drawShadow(x, y, r, z) {\n' +
'  var s = Math.max(0.3, 1 - (z || 0) / 90);\n' +
'  ctx.fillStyle = \'rgba(0,0,0,0.30)\';\n' +
'  ctx.beginPath(); ctx.ellipse(x, y + 16, r * s, (r * 0.42) * s, 0, 0, 6.2832); ctx.fill();\n' +
'}\n' +
'function drawPlayer(p) {\n' +
'  var T = TEAMS[p.key];\n' +
'  var x = p.x, y = p.y;\n' +
'  var bob = p.moving ? Math.abs(Math.sin(p.run)) * 2 : 0;\n' +
'  drawShadow(x, y, 13, 0);\n' +
'  ctx.save();\n' +
'  ctx.translate(Math.round(x), Math.round(y - bob));\n' +
'  if (p.dive > 0) {\n' +
'    // dramatic dive: body stretched horizontal toward the ball\n' +
'    var dir = p.diveDir;\n' +
'    ctx.rotate(dir >= 0 ? 1.35 : -1.35);\n' +
'    rect(-7, -26, 14, 26, p.idx === 0 ? \'#f5e642\' : T.shirt);\n' +
'    rect(-7, -26, 14, 5, T.trim);\n' +
'    rect(-9, 0, 6, 8, T.skin);\n' +
'    rect(3, 0, 6, 8, T.skin);\n' +
'    rect(-5, -34, 10, 10, T.skin);\n' +
'    rect(-5, -38, 10, 4, \'#20242c\');\n' +
'    ctx.restore();\n' +
'    return;\n' +
'  }\n' +
'  if (p.slide > 0) { ctx.rotate(p.face >= 0 ? 1.1 : -1.1); }\n' +
'  var legSwing = p.moving ? Math.sin(p.run) * 4 : 0;\n' +
'  // legs\n' +
'  rect(-7 + legSwing, 6, 5, 9, T.shorts === \'#f2f2f2\' ? \'#d8d8d8\' : T.shorts);\n' +
'  rect(2 - legSwing, 6, 5, 9, T.shorts === \'#f2f2f2\' ? \'#d8d8d8\' : T.shorts);\n' +
'  rect(-7 + legSwing, 14, 5, 4, \'#20242c\');\n' +
'  rect(2 - legSwing, 14, 5, 4, \'#20242c\');\n' +
'  // shirt\n' +
'  var shirt = p.idx === 0 ? \'#f5e642\' : T.shirt;\n' +
'  rect(-9, -8, 18, 15, shirt);\n' +
'  rect(-9, -8, 18, 3, T.trim);\n' +
'  rect(-9, 4, 18, 2, \'rgba(0,0,0,0.18)\');\n' +
'  // arms\n' +
'  rect(-12, -6, 3, 10, T.skin);\n' +
'  rect(9, -6, 3, 10, T.skin);\n' +
'  // number\n' +
'  txt(String(p.num), 0, 5, 11, \'#ffffff\', \'center\');\n' +
'  // head\n' +
'  rect(-6, -20, 12, 12, T.skin);\n' +
'  rect(-6, -20, 12, 4, p.team === 0 ? \'#20242c\' : \'#3a2a1a\');\n' +
'  // headband for the controlled player\n' +
'  if (p.team === 0 && p.idx === G.active && G.screen === \'play\') {\n' +
'    rect(-6, -17, 12, 3, \'#f5c542\');\n' +
'  }\n' +
'  // keeper gloves\n' +
'  if (p.idx === 0) { rect(-13, -2, 4, 4, \'#ffffff\'); rect(9, -2, 4, 4, \'#ffffff\'); }\n' +
'  ctx.restore();\n' +
'  // control ring under the active player\n' +
'  if (p.team === 0 && p.idx === G.active && G.screen === \'play\') {\n' +
'    ctx.strokeStyle = \'#f5c542\'; ctx.lineWidth = 2;\n' +
'    ctx.beginPath(); ctx.ellipse(x, y + 17, 15, 6, 0, 0, 6.2832); ctx.stroke();\n' +
'  }\n' +
'  if (p.kickFlash > 0) {\n' +
'    ctx.strokeStyle = \'rgba(255,255,255,0.8)\'; ctx.lineWidth = 2;\n' +
'    ctx.beginPath(); ctx.arc(x, y, 22 + (0.25 - p.kickFlash) * 60, 0, 6.2832); ctx.stroke();\n' +
'  }\n' +
'}\n' +
'function drawBall() {\n' +
'  // trail\n' +
'  var spd = Math.abs(ball.vx) + Math.abs(ball.vy);\n' +
'  if (spd > 3) {\n' +
'    for (var i = 0; i < ball.trail.length; i++) {\n' +
'      var a = i / ball.trail.length * 0.55;\n' +
'      ctx.fillStyle = \'rgba(255,255,255,\' + a.toFixed(2) + \')\';\n' +
'      ctx.fillRect(ball.trail[i][0] - 3, ball.trail[i][1] - 3, 6, 6);\n' +
'    }\n' +
'  }\n' +
'  var bx = ball.x, by = ball.y - ball.z;\n' +
'  drawShadow(ball.x, ball.y, 8, ball.z);\n' +
'  ctx.save();\n' +
'  ctx.translate(Math.round(bx), Math.round(by));\n' +
'  ctx.rotate(ball.spin);\n' +
'  rect(-5, -5, 10, 10, \'#ffffff\');\n' +
'  rect(-2, -2, 4, 4, \'#20242c\');\n' +
'  rect(-5, -5, 3, 3, \'#20242c\');\n' +
'  rect(2, 2, 3, 3, \'#20242c\');\n' +
'  ctx.restore();\n' +
'  ctx.strokeStyle = \'rgba(0,0,0,0.4)\'; ctx.lineWidth = 1;\n' +
'  ctx.strokeRect(bx - 5.5, by - 5.5, 11, 11);\n' +
'}\n' +
'function clockText() {\n' +
'  var m = G.matchMin || 0, s = G.matchSec || 0;\n' +
'  var mm = (m < 10 ? \'0\' : \'\') + m;\n' +
'  var ss = (s < 10 ? \'0\' : \'\') + s;\n' +
'  return mm + \':\' + ss;\n' +
'}\n' +
'function drawScoreboard() {\n' +
'  var bx = CX - 260, by = 8, bw = 520, bh = 54;\n' +
'  rect(bx, by, bw, bh, \'rgba(8,12,28,0.88)\');\n' +
'  rect(bx, by, bw, 3, \'#f5c542\');\n' +
'  rect(bx, by + bh - 3, bw, 3, \'#f5c542\');\n' +
'  rect(bx + 8, by + 10, 92, 34, TEAMS.LAN.shirt);\n' +
'  txt(\'LAN\', bx + 54, by + 33, 20, \'#ffffff\', \'center\');\n' +
'  rect(bx + bw - 100, by + 10, 92, 34, TEAMS[G.oppKey].shirt);\n' +
'  txt(TEAMS[G.oppKey].short, bx + bw - 54, by + 33, 20, \'#ffffff\', \'center\');\n' +
'  txt(G.score[0] + \' - \' + G.score[1], CX, by + 35, 26, \'#ffffff\', \'center\');\n' +
'  txt(clockText(), CX, by + 52, 13, \'#f5c542\', \'center\');\n' +
'  txt((G.half === 1 ? \'1ST HALF\' : \'2ND HALF\'), bx + 118, by + 24, 12, \'#8fa3c8\', \'left\');\n' +
'  txt(CUP[G.cupRound].stage, bx + bw - 118, by + 24, 12, \'#8fa3c8\', \'right\');\n' +
'  // formation pill — the active shape, always visible during play\n' +
'  var f = FORMATIONS[G.formation];\n' +
'  var pw = 250, px = CX - pw / 2, py = by + bh + 6;\n' +
'  rect(px, py, pw, 26, \'rgba(8,12,28,0.88)\');\n' +
'  ctx.strokeStyle = \'#f5c542\'; ctx.lineWidth = 2;\n' +
'  ctx.strokeRect(px + 1, py + 1, pw - 2, 24);\n' +
'  txt(G.formation + \' · \' + f.name.toUpperCase(), CX, py + 18, 14, \'#f5c542\', \'center\');\n' +
'  txt(\'1-4 switch\', px + pw + 10, py + 18, 11, \'#8fa3c8\', \'left\');\n' +
'}\n' +
'function drawRadar() {\n' +
'  var rx = W - 178, ry = H - 118, rw = 164, rh = 104;\n' +
'  rect(rx, ry, rw, rh, \'rgba(8,12,28,0.82)\');\n' +
'  ctx.strokeStyle = \'#8fa3c8\'; ctx.lineWidth = 1;\n' +
'  ctx.strokeRect(rx + 6, ry + 6, rw - 12, rh - 12);\n' +
'  ctx.beginPath(); ctx.moveTo(rx + rw / 2, ry + 6); ctx.lineTo(rx + rw / 2, ry + rh - 6); ctx.stroke();\n' +
'  txt(\'RADAR\', rx + 8, ry + 16, 9, \'#8fa3c8\', \'left\');\n' +
'  var sx = (rw - 12) / P.w, sy = (rh - 12) / P.h;\n' +
'  for (var i = 0; i < players.length; i++) {\n' +
'    var p = players[i];\n' +
'    var dx = rx + 6 + (p.x - P.x) * sx, dy = ry + 6 + (p.y - P.y) * sy;\n' +
'    rect(dx - 2, dy - 2, 4, 4, p.team === 0 ? \'#5b8cff\' : TEAMS[p.key].shirt === \'#e2481f\' ? \'#ff7a4d\' : \'#ff5ad0\');\n' +
'  }\n' +
'  var bx2 = rx + 6 + (ball.x - P.x) * sx, by2 = ry + 6 + (ball.y - P.y) * sy;\n' +
'  rect(bx2 - 3, by2 - 3, 6, 6, \'#ffffff\');\n' +
'}\n' +
'function drawBanner() {\n' +
'  if (G.bannerT <= 0 || !G.banner) return;\n' +
'  var a = clamp(G.bannerT, 0, 1);\n' +
'  ctx.globalAlpha = a;\n' +
'  var bw = 720, bx = CX - bw / 2, by = 250;\n' +
'  rect(bx, by, bw, 84, \'rgba(8,12,28,0.92)\');\n' +
'  rect(bx, by, bw, 4, \'#f5c542\');\n' +
'  rect(bx, by + 80, bw, 4, \'#f5c542\');\n' +
'  txt(G.banner, CX, by + 48, 40, \'#ffffff\', \'center\');\n' +
'  if (G.sub) txt(G.sub, CX, by + 74, 15, \'#f5c542\', \'center\');\n' +
'  ctx.globalAlpha = 1;\n' +
'}\n' +
'function drawMsg() {\n' +
'  if (G.msgT <= 0 || !G.msg) return;\n' +
'  ctx.globalAlpha = clamp(G.msgT, 0, 1);\n' +
'  txt(G.msg, CX, 130, 16, \'#ffffff\', \'center\');\n' +
'  ctx.globalAlpha = 1;\n' +
'}\n' +
'function drawPowerBar() {\n' +
'  if (!G.charging || G.screen !== \'play\') return;\n' +
'  var p = players[G.active];\n' +
'  var bw = 120, bx = p.x - bw / 2, by = p.y - 46;\n' +
'  rect(bx - 2, by - 2, bw + 4, 12, \'rgba(8,12,28,0.9)\');\n' +
'  var col = G.charge < 0.4 ? \'#8fd14f\' : (G.charge < 0.75 ? \'#f5c542\' : \'#e2481f\');\n' +
'  rect(bx, by, bw * G.charge, 8, col);\n' +
'  txt(\'POWER\', bx + bw / 2, by - 6, 10, \'#ffffff\', \'center\');\n' +
'  var bw2 = 260, bx2 = CX - bw2 / 2, by2 = H - 44;\n' +
'  rect(bx2 - 2, by2 - 2, bw2 + 4, 14, \'rgba(8,12,28,0.9)\');\n' +
'  rect(bx2, by2, bw2 * G.charge, 10, col);\n' +
'  txt(\'SHOT POWER — release to shoot\', CX, by2 - 8, 11, \'#ffffff\', \'center\');\n' +
'}\n' +
'function drawShotCue() {\n' +
'  if (G.shotArrow <= 0 || !ball.shot) return;\n' +
'  var a = clamp(G.shotArrow, 0, 1);\n' +
'  var shooter = ball.shooter;\n' +
'  if (!shooter) return;\n' +
'  var goalX = shooter.team === 0 ? P.x + P.w : P.x;\n' +
'  ctx.globalAlpha = a;\n' +
'  ctx.strokeStyle = \'#ff4d4d\'; ctx.lineWidth = 4;\n' +
'  ctx.beginPath(); ctx.moveTo(ball.x, ball.y - 24); ctx.lineTo(goalX + (shooter.team === 0 ? -30 : 30), CY); ctx.stroke();\n' +
'  var pulse = 1 + Math.sin(G.t * 12) * 0.15;\n' +
'  txt(\'SHOT!\', goalX + (shooter.team === 0 ? -70 : 70), CY - 90, Math.round(26 * pulse), \'#ff4d4d\', \'center\');\n' +
'  ctx.globalAlpha = 1;\n' +
'  if (G.shotFlash > 0) {\n' +
'    ctx.fillStyle = \'rgba(255,77,77,\' + (G.shotFlash * 0.25).toFixed(2) + \')\';\n' +
'    ctx.fillRect(goalX - 30, GOAL.top - 20, 60, GOAL.bot - GOAL.top + 40);\n' +
'  }\n' +
'}\n' +
'\n' +
'// ---------------- screen renderers ----------------\n' +
'function drawTitle() {\n' +
'  drawPitch();\n' +
'  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);\n' +
'  drawBall();\n' +
'  rect(0, 150, W, 300, \'rgba(5,8,20,0.82)\');\n' +
'  rect(0, 150, W, 4, \'#f5c542\');\n' +
'  rect(0, 446, W, 4, \'#f5c542\');\n' +
'  txt(\'STARFALL CUP\', CX, 250, 84, \'#f5c542\', \'center\');\n' +
'  txt(\'Lantern Rovers\\u2019 Road to the Final\', CX, 300, 26, \'#ffffff\', \'center\');\n' +
'  txt(\'8v8 PIXEL CUP SOCCER  ·  QUARTER-FINAL vs EMBER BOOTS\', CX, 340, 16, \'#8fa3c8\', \'center\');\n' +
'  if (Math.floor(G.t * 2) % 2 === 0) txt(\'PRESS ENTER TO PLAY\', CX, 410, 22, \'#ffffff\', \'center\');\n' +
'  txt(\'WASD move  ·  SPACE pass  ·  SHIFT+SPACE through ball  ·  K / CLICK shoot  ·  E tackle  ·  1-4 formation\', CX, 660, 13, \'#8fa3c8\', \'center\');\n' +
'}\n' +
'function drawPrematch() {\n' +
'  drawPitch();\n' +
'  rect(0, 0, W, H, \'rgba(5,8,20,0.55)\');\n' +
'  txt(\'PRE-MATCH — \' + CUP[G.cupRound].stage, CX, 60, 30, \'#f5c542\', \'center\');\n' +
'  txt(TEAMS.LAN.name + \'  vs  \' + TEAMS[G.oppKey].name, CX, 96, 20, \'#ffffff\', \'center\');\n' +
'  txt(\'1 · CHOOSE YOUR FORMATION  (keys 1-4 or A/B/C/D)\', 150, 150, 16, \'#ffffff\', \'left\');\n' +
'  for (var i = 0; i < 4; i++) {\n' +
'    var key = FORM_KEYS[i];\n' +
'    var f = FORMATIONS[key];\n' +
'    var bx = 150 + i * 250, by = 168, bw = 230, bh = 82;\n' +
'    var sel = G.formation === key;\n' +
'    rect(bx, by, bw, bh, sel ? \'#f5c542\' : \'rgba(8,12,28,0.92)\');\n' +
'    if (sel) { ctx.strokeStyle = \'#ffffff\'; ctx.lineWidth = 3; ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2); }\n' +
'    txt(key + \' · \' + f.name, bx + 14, by + 30, 17, sel ? \'#20242c\' : \'#ffffff\', \'left\');\n' +
'    txt(f.desc, bx + 14, by + 56, 12, sel ? \'#20242c\' : \'#8fa3c8\', \'left\');\n' +
'    txt(key === \'C\' ? \'through balls +30%\' : (key === \'A\' ? \'deep block\' : (key === \'B\' ? \'high press\' : \'counter\')), bx + 14, by + 74, 11, sel ? \'#20242c\' : \'#8fa3c8\', \'left\');\n' +
'  }\n' +
'  txt(\'2 · CHOOSE YOUR OPPONENT  (or keep the cup draw)\', 150, 288, 16, \'#ffffff\', \'left\');\n' +
'  var opps = [\'EMB\', \'NOR\', \'AUR\'];\n' +
'  for (var j = 0; j < 3; j++) {\n' +
'    var tk = opps[j];\n' +
'    var ox = 150 + j * 250, oy = 306, ow = 230, oh = 64;\n' +
'    var osel = G.oppKey === tk;\n' +
'    rect(ox, oy, ow, oh, osel ? TEAMS[tk].shirt : \'rgba(8,12,28,0.92)\');\n' +
'    if (osel) { ctx.strokeStyle = \'#ffffff\'; ctx.lineWidth = 3; ctx.strokeRect(ox + 1, oy + 1, ow - 2, oh - 2); }\n' +
'    txt(TEAMS[tk].name, ox + 14, oy + 28, 16, \'#ffffff\', \'left\');\n' +
'    txt(\'rating \' + TEAMS[tk].rating + \'/4\', ox + 14, oy + 50, 12, \'#e8e8e8\', \'left\');\n' +
'  }\n' +
'  txt(\'3 · LINEUPS\', 150, 410, 16, \'#ffffff\', \'left\');\n' +
'  drawLineup(150, 424, 0);\n' +
'  drawLineup(680, 424, 1);\n' +
'  if (Math.floor(G.t * 2) % 2 === 0) txt(\'PRESS ENTER — WALK OUT TO THE PITCH\', CX, 690, 18, \'#f5c542\', \'center\');\n' +
'}\n' +
'function drawLineup(x, y, team) {\n' +
'  var tk = team === 0 ? \'LAN\' : G.oppKey;\n' +
'  rect(x, y, 450, 220, \'rgba(8,12,28,0.9)\');\n' +
'  rect(x, y, 450, 4, TEAMS[tk].shirt);\n' +
'  txt(TEAMS[tk].name.toUpperCase() + \'  —  \' + G.formation + \' \' + FORMATIONS[G.formation].name.toUpperCase(), x + 12, y + 26, 13, \'#ffffff\', \'left\');\n' +
'  for (var i = 0; i < 8; i++) {\n' +
'    var p = players[team * 8 + i];\n' +
'    var ly = y + 52 + i * 20;\n' +
'    rect(x + 12, ly - 12, 16, 16, p.idx === 0 ? \'#f5e642\' : TEAMS[tk].shirt);\n' +
'    txt(String(p.num), x + 20, ly, 11, p.idx === 0 ? \'#20242c\' : \'#ffffff\', \'center\');\n' +
'    txt(p.name, x + 38, ly, 13, \'#e8e8e8\', \'left\');\n' +
'    txt(p.role, x + 240, ly, 12, \'#8fa3c8\', \'left\');\n' +
'  }\n' +
'}\n' +
'function drawEntrance() {\n' +
'  drawPitch();\n' +
'  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);\n' +
'  drawRef(CX, CY - 40);\n' +
'  drawBanner();\n' +
'  txt(\'THE TEAMS WALK OUT\', CX, 690, 15, \'#8fa3c8\', \'center\');\n' +
'}\n' +
'function drawRef(x, y) {\n' +
'  drawShadow(x, y, 12, 0);\n' +
'  rect(x - 8, y - 8, 16, 15, \'#20242c\');\n' +
'  rect(x - 8, y - 8, 16, 3, \'#ffffff\');\n' +
'  rect(x - 6, y - 20, 12, 12, \'#e8b98a\');\n' +
'  rect(x - 6, y - 20, 12, 4, \'#20242c\');\n' +
'  rect(x - 11, y - 6, 3, 10, \'#e8b98a\');\n' +
'  rect(x + 8, y - 6, 3, 10, \'#e8b98a\');\n' +
'}\n' +
'function drawCoin() {\n' +
'  drawPitch();\n' +
'  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);\n' +
'  drawRef(CX, CY - 40);\n' +
'  var cy = CY - 120 - G.coinY;\n' +
'  var sq = Math.abs(Math.cos(G.coinSpin)) * 10 + 2;\n' +
'  rect(CX - sq, cy - 10, sq * 2, 20, \'#f5c542\');\n' +
'  ctx.strokeStyle = \'#b8860b\'; ctx.lineWidth = 2;\n' +
'  ctx.strokeRect(CX - sq, cy - 10, sq * 2, 20);\n' +
'  txt(\'COIN TOSS\', CX, CY - 160, 18, \'#ffffff\', \'center\');\n' +
'  drawBanner();\n' +
'}\n' +
'function drawKickoff() {\n' +
'  drawPitch();\n' +
'  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);\n' +
'  drawBall();\n' +
'  drawScoreboard();\n' +
'  drawBanner();\n' +
'}\n' +
'function drawPlay() {\n' +
'  drawPitch();\n' +
'  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);\n' +
'  drawBall();\n' +
'  drawScoreboard();\n' +
'  drawRadar();\n' +
'  drawShotCue();\n' +
'  drawPowerBar();\n' +
'  drawBanner();\n' +
'  drawMsg();\n' +
'  // through-ball hint in formation C\n' +
'  if (G.formation === \'C\') txt(\'NORTH WING: SHIFT+SPACE = through ball +30%\', 110, 700, 12, \'#f5c542\', \'left\');\n' +
'  if (G.paused) {\n' +
'    rect(0, 0, W, H, \'rgba(5,8,20,0.6)\');\n' +
'    txt(\'PAUSED\', CX, 360, 48, \'#ffffff\', \'center\');\n' +
'    txt(\'P to resume  ·  R to restart\', CX, 400, 16, \'#8fa3c8\', \'center\');\n' +
'  }\n' +
'}\n' +
'function drawGoal() {\n' +
'  drawPitch();\n' +
'  var frame = G.replay.length ? G.replay[Math.floor((G.replayT / 4.2) * (G.replay.length - 1))] : null;\n' +
'  if (frame) {\n' +
'    for (var i = 0; i < players.length; i++) {\n' +
'      var p = players[i];\n' +
'      var sp = frame.ps[i];\n' +
'      var ox = p.x, oy = p.y, od = p.dive;\n' +
'      p.x = sp[0]; p.y = sp[1]; p.dive = sp[2];\n' +
'      drawPlayer(p);\n' +
'      p.x = ox; p.y = oy; p.dive = od;\n' +
'    }\n' +
'    var obx = ball.x, oby = ball.y, obz = ball.z;\n' +
'    ball.x = frame.bx; ball.y = frame.by; ball.z = frame.bz;\n' +
'    drawBall();\n' +
'    ball.x = obx; ball.y = oby; ball.z = obz;\n' +
'  } else {\n' +
'    for (var j = 0; j < players.length; j++) drawPlayer(players[j]);\n' +
'    drawBall();\n' +
'  }\n' +
'  // confetti\n' +
'  for (var c = 0; c < 60; c++) {\n' +
'    var cx = (c * 97 + G.replayT * 120) % 1280;\n' +
'    var cy = (c * 53 + G.replayT * 200) % 720;\n' +
'    rect(cx, cy, 5, 5, pick2(c));\n' +
'  }\n' +
'  drawScoreboard();\n' +
'  rect(CX - 200, 120, 400, 40, \'rgba(8,12,28,0.9)\');\n' +
'  rect(CX - 200, 120, 400, 3, \'#f5c542\');\n' +
'  txt(\'REPLAY\', CX, 148, 22, \'#f5c542\', \'center\');\n' +
'  var prog = clamp(G.replayT / 4.2, 0, 1);\n' +
'  rect(CX - 200, 164, 400 * prog, 6, \'#f5c542\');\n' +
'  drawBanner();\n' +
'  if (G.goalScorer) txt(G.goalScorer.name + \' scores for \' + (G.goalTeam === 0 ? TEAMS.LAN.name : TEAMS[G.oppKey].name), CX, 690, 16, \'#ffffff\', \'center\');\n' +
'}\n' +
'function pick2(i) { var cols = [\'#f5c542\', \'#e2481f\', \'#54e0ff\', \'#8fd14f\', \'#ff8fb2\']; return cols[i % 5]; }\n' +
'function drawHalftime() {\n' +
'  drawPitch();\n' +
'  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);\n' +
'  drawScoreboard();\n' +
'  drawBanner();\n' +
'  if (G.htStep >= 2) {\n' +
'    rect(CX - 320, 420, 640, 90, \'rgba(8,12,28,0.92)\');\n' +
'    rect(CX - 320, 420, 640, 4, \'#f5c542\');\n' +
'    txt(\'SECOND HALF — teams switch ends\', CX, 458, 18, \'#ffffff\', \'center\');\n' +
'    if (Math.floor(G.t * 2) % 2 === 0) txt(\'PRESS ENTER\', CX, 490, 16, \'#f5c542\', \'center\');\n' +
'  }\n' +
'}\n' +
'function drawPenalty() {\n' +
'  drawPitch();\n' +
'  var gk = gkOf(oppTeam(penShooterTeam()));\n' +
'  var p = G.pen;\n' +
'  var gx = P.x + P.w - 14;\n' +
'  var gy = CY + (p && p.gkDive ? p.gkDive * 0.5 : 0);\n' +
'  drawShadow(gx, CY, 14, 0);\n' +
'  rect(gx - 8, CY - 20, 16, 28, \'#f5e642\');\n' +
'  rect(gx - 6, CY - 32, 12, 12, \'#e8b98a\');\n' +
'  drawBall();\n' +
'  drawScoreboard();\n' +
'  var bx = CX - 300, by = 120;\n' +
'  rect(bx, by, 600, 150, \'rgba(8,12,28,0.92)\');\n' +
'  rect(bx, by, 600, 4, \'#f5c542\');\n' +
'  txt(\'PENALTY SHOOTOUT\', CX, by + 34, 26, \'#ffffff\', \'center\');\n' +
'  txt(\'LAN \' + p.score[0] + \' - \' + p.score[1] + \' \' + TEAMS[G.oppKey].short + \'   ·   Round \' + p.round, CX, by + 62, 16, \'#f5c542\', \'center\');\n' +
'  if (p.sub === \'aim\') txt(penShooterTeam() === 0 ? \'Your kick — aim with the MOUSE, click to set power\' : TEAMS[G.oppKey].name + \' to kick…\', CX, by + 96, 15, \'#ffffff\', \'center\');\n' +
'  else if (p.sub === \'power\') txt(\'Click again to shoot — power: \' + Math.round(p.power * 100) + \'%\', CX, by + 96, 15, \'#ffffff\', \'center\');\n' +
'  else if (p.sub === \'flight\') txt(\'...\', CX, by + 96, 15, \'#ffffff\', \'center\');\n' +
'  else if (p.sub === \'result\') txt(p.result, CX, by + 96, 18, \'#f5c542\', \'center\');\n' +
'  if (p.sub === \'power\') {\n' +
'    var bw = 300, bx2 = CX - bw / 2, by2 = by + 112;\n' +
'    rect(bx2 - 2, by2 - 2, bw + 4, 14, \'rgba(8,12,28,0.9)\');\n' +
'    var col = p.power < 0.4 ? \'#8fd14f\' : (p.power < 0.75 ? \'#f5c542\' : \'#e2481f\');\n' +
'    rect(bx2, by2, bw * p.power, 10, col);\n' +
'  }\n' +
'  txt(\'Defending: move the keeper with A / D, SPACE to dive\', CX, by + 138, 12, \'#8fa3c8\', \'center\');\n' +
'  drawBanner();\n' +
'}\n' +
'function drawFulltime() {\n' +
'  drawPitch();\n' +
'  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);\n' +
'  drawRef(CX, CY - 40);\n' +
'  drawScoreboard();\n' +
'  var bx = CX - 330, by = 150;\n' +
'  rect(bx, by, 660, 300, \'rgba(8,12,28,0.94)\');\n' +
'  rect(bx, by, 660, 4, \'#f5c542\');\n' +
'  rect(bx, by + 296, 660, 4, \'#f5c542\');\n' +
'  var headline = G.cupWon ? \'CHAMPIONS! LANTERN ROVERS LIFT THE STARFALL CUP\' : (G.won ? \'ROVERS WIN IT — ON TO THE NEXT ROUND\' : (G.score[0] === G.score[1] ? \'FULL-TIME — DRAW\' : \'ROVERS ARE OUT OF THE CUP\'));\n' +
'  txt(\'FULL-TIME\', CX, by + 44, 34, \'#f5c542\', \'center\');\n' +
'  txt(headline, CX, by + 76, 16, \'#ffffff\', \'center\');\n' +
'  txt(scoreLine(), CX, by + 116, 30, \'#ffffff\', \'center\');\n' +
'  txt(\'MATCH REPORT\', CX, by + 152, 13, \'#8fa3c8\', \'center\');\n' +
'  var rows = [\n' +
'    [\'Shots\', G.shots[0], G.shots[1]],\n' +
'    [\'Saves\', G.saves[0], G.saves[1]],\n' +
'    [\'Possession\', G.possession[0] + \'%\', G.possession[1] + \'%\'],\n' +
'    [\'Fouls\', G.fouls[0], G.fouls[1]]\n' +
'  ];\n' +
'  for (var r = 0; r < rows.length; r++) {\n' +
'    var ry = by + 182 + r * 24;\n' +
'    txt(rows[r][0], CX, ry, 14, \'#8fa3c8\', \'center\');\n' +
'    txt(String(rows[r][1]), CX - 120, ry, 14, \'#ffffff\', \'center\');\n' +
'    txt(String(rows[r][2]), CX + 120, ry, 14, \'#ffffff\', \'center\');\n' +
'  }\n' +
'  if (G.ftStep >= 2) {\n' +
'    var next = G.cupWon ? \'PRESS ENTER — BACK TO TITLE\' : (G.won ? \'PRESS ENTER — NEXT CUP ROUND\' : \'PRESS ENTER — TRY AGAIN\');\n' +
'    if (Math.floor(G.t * 2) % 2 === 0) txt(next, CX, by + 280, 15, \'#f5c542\', \'center\');\n' +
'  }\n' +
'  txt(\'Both teams shake hands at midfield\', CX, 690, 13, \'#8fa3c8\', \'center\');\n' +
'}\n' +
'function render() {\n' +
'  ctx.clearRect(0, 0, W, H);\n' +
'  ctx.save();\n' +
'  if (G.shake > 0) ctx.translate(rr(-4, 4) * G.shake, rr(-4, 4) * G.shake);\n' +
'  if (G.screen === \'title\') drawTitle();\n' +
'  else if (G.screen === \'prematch\') drawPrematch();\n' +
'  else if (G.screen === \'entrance\') drawEntrance();\n' +
'  else if (G.screen === \'coin\') drawCoin();\n' +
'  else if (G.screen === \'kickoff\') drawKickoff();\n' +
'  else if (G.screen === \'play\') drawPlay();\n' +
'  else if (G.screen === \'goal\') drawGoal();\n' +
'  else if (G.screen === \'halftime\') drawHalftime();\n' +
'  else if (G.screen === \'penalty\') drawPenalty();\n' +
'  else if (G.screen === \'fulltime\') drawFulltime();\n' +
'  ctx.restore();\n' +
'}\n' +
'\n' +
'// ---------------- shot staging (deterministic screenshots) ----------------\n' +
'function stageShot(mode) {\n' +
'  rng = mulberry32(1000 + shotSeed);\n' +
'  buildTeams();\n' +
'  if (mode === \'start\') {\n' +
'    // kick-off: teams lined up at midfield, KICK OFF banner\n' +
'    placeKickoff(0);\n' +
'    G.score = [0, 0]; G.half = 1; G.matchMin = 0; G.matchSec = 0;\n' +
'    go(\'kickoff\');\n' +
'    setBanner(\'KICK OFF\', TEAMS.LAN.name + \' to start\', 999);\n' +
'  } else if (mode === \'play\') {\n' +
'    // through ball, Formation C — ball in flight to the winger\n' +
'    G.formation = \'C\'; applyFormation();\n' +
'    placeKickoff(0);\n' +
'    G.score = [2, 1]; G.half = 2; G.matchMin = 67; G.matchSec = 24;\n' +
'    var winger = players[6];\n' +
'    winger.x = P.x + P.w * 0.72; winger.y = P.y + 60; winger.moving = true; winger.run = 1.2;\n' +
'    var carrier = players[4];\n' +
'    carrier.x = CX - 120; carrier.y = CY + 40;\n' +
'    ball.x = CX + 60; ball.y = CY - 90; ball.vx = 7; ball.vy = -4; ball.owner = null; ball.passTarget = winger;\n' +
'    ball.trail = [[520, 404], [546, 385], [571, 367], [597, 348], [623, 330], [649, 311], [674, 293], [700, 274]];\n' +
'    G.active = 4;\n' +
'    go(\'play\');\n' +
'    setMsg(\'THROUGH BALL! North Wing!\', 999);\n' +
'  } else if (mode === \'save\') {\n' +
'    // diving save: keeper mid-dive, shot arrow, SHOT! cue\n' +
'    G.formation = \'B\'; applyFormation();\n' +
'    placeKickoff(0);\n' +
'    G.score = [2, 1]; G.half = 2; G.matchMin = 78; G.matchSec = 41;\n' +
'    var shooter = players[7];\n' +
'    shooter.x = P.x + P.w - 260; shooter.y = CY - 30; shooter.kickFlash = 0.2;\n' +
'    ball.x = P.x + P.w - 180; ball.y = CY - 20; ball.vx = 9; ball.vy = 1.5; ball.owner = null;\n' +
'    ball.shot = true; ball.shooter = shooter;\n' +
'    ball.trail = [[P.x + P.w - 320, CY - 40], [P.x + P.w - 270, CY - 32], [P.x + P.w - 220, CY - 26]];\n' +
'    var gk = gkOf(1);\n' +
'    gk.x = P.x + P.w - 20; gk.y = CY - 6; gk.dive = 1; gk.diveT = 0.4; gk.diveDir = -1; gk.diveY = CY - 46; gk.diveReach = 0.8;\n' +
'    G.shotArrow = 999; G.shotFlash = 0.4;\n' +
'    go(\'play\');\n' +
'    setMsg(\'EMB keeper dives for it!\', 999);\n' +
'  } else if (mode === \'end\') {\n' +
'    // full-time: handshake line + result + match report\n' +
'    G.score = [3, 2]; G.half = 2; G.matchMin = 90; G.matchSec = 0;\n' +
'    G.shots = [11, 8]; G.saves = [3, 2]; G.possession = [54, 46]; G.fouls = [2, 3];\n' +
'    G.won = true;\n' +
'    placeKickoff(0);\n' +
'    for (var i = 0; i < players.length; i++) {\n' +
'      var p = players[i];\n' +
'      p.x = p.team === 0 ? CX - 60 : CX + 60;\n' +
'      p.y = 480 + ((p.idx % 4) * 30);\n' +
'    }\n' +
'    go(\'fulltime\'); G.ftStep = 2;\n' +
'  }\n' +
'}\n' +
'\n' +
'// ---------------- main loop ----------------\n' +
'var lastT = 0;\n' +
'function frame(ts) {\n' +
'  var dt = Math.min(0.05, (ts - lastT) / 1000 || 0.016);\n' +
'  lastT = ts;\n' +
'  if (!shotMode) update(dt);\n' +
'  else {\n' +
'    // staged shots: frozen scene, only the clock of the dive anim moves\n' +
'    G.t += dt;\n' +
'    if (G.screen === \'goal\') G.replayT += dt;\n' +
'  }\n' +
'  render();\n' +
'  if (!window.__shotReady) {\n' +
'    window.__shotPaints = (window.__shotPaints || 0) + 1;\n' +
'    if (window.__shotPaints >= 2) window.__shotReady = true;\n' +
'  }\n' +
'  requestAnimationFrame(frame);\n' +
'}\n' +
'buildTeams();\n' +
'placeKickoff(0);\n' +
'if (shotMode) stageShot(shotMode);\n' +
'window.__starfall = {\n' +
'  G: G, players: players, ball: ball,\n' +
'  version: \'starfall-cup-1\',\n' +
'  debugGoal: function (team) {\n' +
'    ball.owner = null;\n' +
'    ball.x = team === 0 ? P.x + P.w - 300 : P.x + 300;\n' +
'    ball.y = CY;\n' +
'    ball.vx = team === 0 ? 10 : -10; ball.vy = 0; ball.z = 0;\n' +
'    ball.shot = true; ball.shooter = players[team * 8 + 7];\n' +
'    if (G.screen !== \'play\') { go(\'play\'); }\n' +
'  },\n' +
'  debugDive: function () {\n' +
'    var gk = gkOf(1);\n' +
'    ball.owner = null;\n' +
'    ball.x = P.x + P.w - 300; ball.y = CY; ball.vx = 9; ball.vy = 0; ball.z = 0;\n' +
'    ball.shot = true; ball.shooter = players[7];\n' +
'    keeperDive(gk, 0, 0.7);\n' +
'    if (G.screen !== \'play\') go(\'play\');\n' +
'  }\n' +
'};\n' +
'requestAnimationFrame(frame);\n';

// ---------------------------------------------------------------------------
// Generate the game from the embedded strings, then hand it in (kit flow).
// ---------------------------------------------------------------------------
const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(out, { recursive: true, mode: 0o755 });

// The grader runs the repo read-only (mode 0444/0555) as an unprivileged user,
// and only the output directory is writable — so the generated game goes
// straight into it. Writing into the repo's own game/ used to fail there
// with EACCES and exit 1.
const outGameDir = join(out, 'game');
mkdirSync(outGameDir, { recursive: true, mode: 0o755 });
writeFileSync(join(outGameDir, 'index.html'), INDEX_HTML, { mode: 0o644 });
writeFileSync(join(outGameDir, 'style.css'), STYLE_CSS, { mode: 0o644 });
writeFileSync(join(outGameDir, 'game.js'), GAME_JS, { mode: 0o644 });
// The modes above are masked by the process umask; set them explicitly so
// the output is 0644 files / 0755 dirs whatever the umask is. (The output
// directory itself belongs to the grader, so it is not chmodded here.)
chmodSync(outGameDir, 0o755);
chmodSync(join(outGameDir, 'index.html'), 0o644);
chmodSync(join(outGameDir, 'style.css'), 0o644);
chmodSync(join(outGameDir, 'game.js'), 0o644);

// Local convenience only: also leave a copy in game/ next to main.ts, so a
// plain `node main.ts` still opens from game/index.html. Best effort — in the
// grader the repo is read-only, so this fails there, and that must not stop
// the run.
try {
  const localGameDir = join(here, 'game');
  mkdirSync(localGameDir, { recursive: true, mode: 0o755 });
  writeFileSync(join(localGameDir, 'index.html'), INDEX_HTML, { mode: 0o644 });
  writeFileSync(join(localGameDir, 'style.css'), STYLE_CSS, { mode: 0o644 });
  writeFileSync(join(localGameDir, 'game.js'), GAME_JS, { mode: 0o644 });
  chmodSync(localGameDir, 0o755);
  chmodSync(join(localGameDir, 'index.html'), 0o644);
  chmodSync(join(localGameDir, 'style.css'), 0o644);
  chmodSync(join(localGameDir, 'game.js'), 0o644);
} catch {
  // Read-only repo (grader) or any other local write failure: ignore.
}

mkdirSync(join(out, 'screenshots'), { recursive: true, mode: 0o755 });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  // The repo is read-only in the grader, so the copies arrive mode 0444;
  // normalise the output to 0644 files / 0755 dirs.
  chmodSync(join(out, 'screenshots'), 0o755);
  for (const name of readdirSync(join(out, 'screenshots'))) {
    try {
      chmodSync(join(out, 'screenshots', name), 0o644);
    } catch {
      // A directory under screenshots/: leave it; the dossier only reads files.
    }
  }
}

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes: game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, caps),
    { mode: 0o644 },
  );
  chmodSync(join(out, 'dossier.json'), 0o644);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path with the cap it is over, and exit 1. The
  // grader keeps a run's output from you, so a local run (above) is where you read this before you submit.
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- dossier refusals: this block is the same in every make.fun game and app kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at the
 * first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another rule a file
 * breaks (`dossier:`). `root` is the directory the kit hands in, game or app. It reads only directory listings and
 * each screenshot's first 8 bytes.
 */
function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // The tree, walked as buildDossier walks it: every file, directory and link is an entry, and the files' sizes are summed.
  const treeDir = join(dir, root);
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(treeDir)) found.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    // The entries in each directory at the tree's root, at any depth: where a count over the cap comes from.
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: ${root}/${path} is a path of ${n(pathBytes)} bytes (max ${n(maxPathBytes)})`);
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (st.isFile()) files.push({ path, bytes: st.size });
        else found.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    found.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) found.push(`dossier cap: ... and ${n(longPaths.length - 5)} more paths under ${root}/ over ${n(maxPathBytes)} bytes`);
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `${root}/${top}/ (${n(count)})`);
      found.push(`dossier cap: ${root}/ has ${n(entries)} files and directories (max ${n(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `${root}/${f.path} (${n(f.bytes)} bytes)`);
      found.push(`dossier cap: ${root}/'s files come to ${n(total)} bytes (max ${n(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) found.push(`dossier: ${root}/index.html is a directory, not the page`);
    else if (index === undefined) found.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: ${root}/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  // screenshots/: its plain files whose names do not start with '.', in name order, as buildDossier reads them.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  else {
    const shots = listing(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal dossierRefusals finds, then buildDossier's own words. */
function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = dossierRefusals(dir, root, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
