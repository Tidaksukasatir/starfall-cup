'use strict';
// Starfall Cup - Lantern Rovers' Road to the Final. 8v8 pixel-art cup soccer.
// All code written originally for this entry. Canvas-drawn pixel sprites only.
var cv = document.getElementById('game');
var ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;
var W = 1280, H = 720;
var P = { x: 100, y: 116, w: 1080, h: 496 };
var CX = P.x + P.w / 2, CY = P.y + P.h / 2;
var GOAL = { top: 304, bot: 424, depth: 26 };
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
function mulberry32(seed) { var a = seed >>> 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
var rng = mulberry32(20261208);
function rr(a, b) { return a + rng() * (b - a); }
function ri(a, b) { return Math.floor(rr(a, b + 1)); }
function pick(arr) { return arr[Math.floor(rng() * arr.length)]; }

// ---------------- audio (WebAudio synth, no files) ----------------
var AC = null, muted = false;
function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
function beep(f0, f1, dur, type, vol) {
  if (muted) return; var c = ac(); if (!c) return;
  var o = c.createOscillator(), g = c.createGain();
  o.type = type || 'square'; o.frequency.setValueAtTime(f0, c.currentTime);
  o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), c.currentTime + dur);
  g.gain.setValueAtTime(vol || 0.12, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + dur);
}
function noiseBurst(dur, vol, freq) {
  if (muted) return; var c = ac(); if (!c) return;
  var len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  var src = c.createBufferSource(); src.buffer = buf;
  var f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq || 1200;
  var g = c.createGain(); g.gain.value = vol || 0.2;
  src.connect(f); f.connect(g); g.connect(c.destination); src.start();
}
function sfx(name) {
  if (name === 'kick') { beep(160, 60, 0.09, 'triangle', 0.22); noiseBurst(0.05, 0.1, 900); }
  else if (name === 'pass') { beep(220, 140, 0.06, 'triangle', 0.1); }
  else if (name === 'whistle') { beep(2350, 2350, 0.16, 'square', 0.08); setTimeout(function () { beep(2350, 2350, 0.3, 'square', 0.08); }, 180); }
  else if (name === 'whistle3') { beep(2350, 2350, 0.14, 'square', 0.08); setTimeout(function () { beep(2350, 2350, 0.14, 'square', 0.08); }, 170); setTimeout(function () { beep(2350, 2350, 0.4, 'square', 0.09); }, 340); }
  else if (name === 'goal') { noiseBurst(0.9, 0.3, 1600); beep(392, 392, 0.18, 'square', 0.1); setTimeout(function () { beep(523, 523, 0.18, 'square', 0.1); }, 180); setTimeout(function () { beep(659, 659, 0.4, 'square', 0.12); }, 360); }
  else if (name === 'save') { noiseBurst(0.35, 0.25, 1000); beep(300, 90, 0.2, 'triangle', 0.18); }
  else if (name === 'click') { beep(700, 700, 0.05, 'square', 0.07); }
  else if (name === 'coin') { beep(900, 1500, 0.12, 'sine', 0.1); }
}

// ---------------- data: teams, formations, names ----------------
var TEAMS = {
  LAN: { name: 'Lantern Rovers', short: 'LAN', shirt: '#2456d8', trim: '#f5c542', shorts: '#f2f2f2', socks: '#2456d8', skin: '#e8b98a', rating: 3 },
  EMB: { name: 'Ember Boots', short: 'EMB', shirt: '#e2481f', trim: '#ffd23e', shorts: '#20242c', socks: '#e2481f', skin: '#c98d5f', rating: 2 },
  NOR: { name: 'North Pier', short: 'NOR', shirt: '#0e9a8a', trim: '#ffffff', shorts: '#12303a', socks: '#0e9a8a', skin: '#d9a06b', rating: 3 },
  AUR: { name: 'Aurora Air', short: 'AUR', shirt: '#7a3fd1', trim: '#54e0ff', shorts: '#241433', socks: '#7a3fd1', skin: '#e8b98a', rating: 4 }
};
var CUP = [
  { stage: 'QUARTER-FINAL', opp: 'EMB', label: 'Quarter-final' },
  { stage: 'SEMI-FINAL', opp: 'NOR', label: 'Semi-final' },
  { stage: 'THE FINAL', opp: 'AUR', label: 'The Final' }
];
// 8v8 shapes: GK + 7 outfield, [x (0 own goal .. 1 opp goal), y (0 top .. 1 bottom)]
// A Lantern Wall: deep block. B Ember Press: high press. C North Wing: wide,
// through balls fly furthest here. D Aurora Box: compact counter-attack.
var FORMATIONS = {
  'A': { name: 'Lantern Wall', desc: 'Defensive deep block', spots: [[0.16, 0.22], [0.16, 0.50], [0.16, 0.78], [0.34, 0.22], [0.34, 0.50], [0.34, 0.78], [0.52, 0.50]], through: 1.0 },
  'B': { name: 'Ember Press', desc: 'High press, aggressive', spots: [[0.30, 0.26], [0.30, 0.74], [0.52, 0.22], [0.52, 0.50], [0.52, 0.78], [0.72, 0.30], [0.72, 0.70]], through: 1.0 },
  'C': { name: 'North Wing', desc: 'Wide - through balls fly', spots: [[0.22, 0.18], [0.22, 0.82], [0.46, 0.14], [0.46, 0.50], [0.46, 0.86], [0.70, 0.16], [0.70, 0.84]], through: 1.3 },
  'D': { name: 'Aurora Box', desc: 'Compact counter-attack', spots: [[0.24, 0.32], [0.24, 0.50], [0.24, 0.68], [0.44, 0.32], [0.44, 0.50], [0.44, 0.68], [0.64, 0.50]], through: 1.0 }
};
var FORM_KEYS = ['A', 'B', 'C', 'D'];
var FIRST = ['Arlo', 'Bram', 'Cato', 'Dario', 'Ezra', 'Finn', 'Gus', 'Hugo', 'Ivo', 'Jasper', 'Kai', 'Luka', 'Milo', 'Nico', 'Owen', 'Pip', 'Quinn', 'Rory', 'Silas', 'Theo', 'Umar', 'Vince'];
var LAST = ['Lantern', 'Ashford', 'Briar', 'Cobble', 'Drift', 'Ember', 'Flint', 'Gale', 'Harbor', 'Irons', 'Juniper', 'Kestrel', 'Locke', 'Marsh', 'North', 'Oakes', 'Pike', 'Quill', 'Rowan', 'Stone', 'Tide', 'Vale'];
function makeName(seed) { var r = mulberry32(seed); return FIRST[Math.floor(r() * FIRST.length)] + ' ' + LAST[Math.floor(r() * LAST.length)]; }

// ---------------- state ----------------
var G = {
  screen: 'title', phase: 'title', t: 0, screenT: 0,
  cupRound: 0, formation: 'A', oppKey: 'EMB',
  score: [0, 0], half: 1, playT: 0, halfLen: 60,
  kickoffTeam: 0, coinWinner: 0, possession: [50, 50], possT: [0, 0],
  shots: [0, 0], saves: [0, 0], fouls: [0, 0],
  banner: '', bannerT: 0, sub: '', subT: 0,
  goalScorer: null, goalTeam: 0, replay: [], replayT: 0,
  pen: null, penLog: [],
  shake: 0, slowmo: 0, crowdWave: 0, shotFlash: 0, shotArrow: 0,
  active: 0, charge: 0, charging: false, aimX: 0, aimY: 0,
  paused: false, muted: false, won: false, cupWon: false,
  entStep: 0, htStep: 0, ftStep: 0, coinY: 0, coinSpin: 0,
  msg: '', msgT: 0
};
var players = [];
var ball = { x: CX, y: CY, vx: 0, vy: 0, z: 0, vz: 0, owner: null, spin: 0, trail: [] };
var keys = {};
var mouse = { x: CX, y: CY, down: false };
var crowd = [];
for (var ci = 0; ci < 900; ci++) {
  var side = ci % 4;
  var cxp = 0, cyp = 0;
  if (side === 0) { cxp = rr(20, 1260); cyp = rr(8, 92); }
  else if (side === 1) { cxp = rr(20, 1260); cyp = rr(628, 712); }
  else if (side === 2) { cxp = rr(12, 84); cyp = rr(100, 620); }
  else { cxp = rr(1196, 1268); cyp = rr(100, 620); }
  crowd.push({ x: cxp, y: cyp, c: pick(['#e8e8e8', '#f5c542', '#e2481f', '#54e0ff', '#7a3fd1', '#8fd14f', '#ff8fb2']), ph: rr(0, 6.28) });
}
var shotMode = null, shotSeed = 1;
try {
  var qp = new URLSearchParams(location.search);
  if (qp.get('shot')) shotMode = qp.get('shot');
  if (qp.get('seed')) shotSeed = parseInt(qp.get('seed'), 10) || 1;
  if (qp.get('half')) G.halfLen = Math.max(6, parseInt(qp.get('half'), 10) || 60);
} catch (e) {}

// ---------------- teams & setup ----------------
function buildTeams() {
  players = [];
  var defs = [[0, 'LAN'], [1, G.oppKey]];
  for (var d = 0; d < 2; d++) {
    var team = defs[d][0], tk = defs[d][1];
    var dir = team === 0 ? 1 : -1;
    for (var i = 0; i < 8; i++) {
      var role = i === 0 ? 'GK' : (i <= 3 ? 'DF' : (i <= 5 ? 'MF' : 'FW'));
      players.push({
        team: team, key: tk, idx: i, role: role, num: i === 0 ? 1 : i + 1,
        name: makeName(1000 + team * 100 + i * 7 + G.cupRound * 13),
        x: CX, y: CY, vx: 0, vy: 0, dir: dir, home: [0.1, 0.5],
        run: 0, moving: false, stamina: 100, speed: team === 0 ? 2.7 : 2.5 + TEAMS[tk].rating * 0.06,
        dive: 0, diveT: 0, diveDir: 0, diveY: 0, slide: 0, slideT: 0, cool: 0, hasBall: false,
        face: dir, kickFlash: 0
      });
    }
  }
  applyFormation();
}
function applyFormation() {
  var f = FORMATIONS[G.formation];
  for (var t = 0; t < 2; t++) {
    var dir = t === 0 ? 1 : -1;
    var base = t === 0 ? P.x : P.x + P.w;
    for (var i = 0; i < 8; i++) {
      var p = players[t * 8 + i];
      if (i === 0) { p.home = [0.045, 0.5]; continue; }
      var s = f.spots[i - 1];
      p.home = [s[0], s[1]];
    }
  }
}
function homeXY(p) {
  var dir = p.team === 0 ? 1 : -1;
  var fx = p.home[0], fy = p.home[1];
  var hx = dir === 1 ? P.x + fx * P.w : P.x + P.w - fx * P.w;
  var hy = P.y + fy * P.h;
  return [hx, hy];
}
function placeKickoff(team) {
  for (var i = 0; i < players.length; i++) {
    var p = players[i];
    var h = homeXY(p);
    if (p.idx === 0) { p.x = h[0]; p.y = h[1]; continue; }
    var dir = p.team === 0 ? 1 : -1;
    var fx = p.home[0];
    var kx = fx < 0.5 ? (dir === 1 ? P.x + fx * P.w : P.x + P.w - fx * P.w) : CX + (dir === 1 ? -46 : 46) + (p.idx % 3 - 1) * 26;
    var ky = CY + (p.home[1] - 0.5) * 260;
    p.x = clamp(kx, P.x + 20, P.x + P.w - 20);
    p.y = clamp(ky, P.y + 24, P.y + P.h - 24);
    p.vx = 0; p.vy = 0; p.dive = 0; p.slide = 0;
  }
  ball.x = CX; ball.y = CY; ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0; ball.owner = null; ball.trail = [];
  var kicker = players[team * 8 + 6];
  kicker.x = CX - 14; kicker.y = CY + 8;
  var mate = players[team * 8 + 7];
  mate.x = CX + 14; mate.y = CY - 8;
  ball.owner = kicker; kicker.hasBall = true;
  if (team === 0) G.active = 6; else G.active = 14;
}
function teamOf(p) { return p.team; }
function oppTeam(t) { return 1 - t; }
function gkOf(team) { return players[team * 8]; }
function ballOwner() { return ball.owner; }
function nearestToBall(team) {
  var best = null, bd = 1e9;
  for (var i = 0; i < players.length; i++) {
    var p = players[i];
    if (p.team !== team || p.idx === 0) continue;
    var d = dist(p.x, p.y, ball.x, ball.y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function switchActive() {
  var n = nearestToBall(0);
  if (n) G.active = n.idx;
}
function setBanner(txt, sub, dur) { G.banner = txt; G.sub = sub || ''; G.bannerT = dur || 2.2; G.subT = dur || 2.2; }
function setMsg(txt, dur) { G.msg = txt; G.msgT = dur || 2.5; }

// ---------------- input ----------------
var keyMap = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
window.addEventListener('keydown', function (e) {
  if (e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  ac();
  if (e.code === 'KeyM') { muted = !muted; G.muted = muted; }
  if (e.code === 'KeyP' || e.code === 'Escape') { if (G.screen === 'play') G.paused = !G.paused; }
  if (e.code === 'Enter') onEnter();
  if (e.code === 'Tab') { e.preventDefault(); if (G.screen === 'play') switchActive(); }
  if (e.code === 'Digit1') setFormation('A');
  if (e.code === 'Digit2') setFormation('B');
  if (e.code === 'Digit3') setFormation('C');
  if (e.code === 'Digit4') setFormation('D');
  // A/B/C/D pick a formation on the pre-match screen (during play A/D are movement keys).
  if (G.screen === 'prematch') {
    if (e.code === 'KeyA') setFormation('A');
    if (e.code === 'KeyB') setFormation('B');
    if (e.code === 'KeyC') setFormation('C');
    if (e.code === 'KeyD') setFormation('D');
  }
  if (e.code === 'Space') onPassKey();
  if (e.code === 'KeyK') { G.charging = true; }
  if (e.code === 'KeyE' || e.code === 'KeyL') onTackle();
  if (e.code === 'KeyR') { if (G.screen === 'play' || G.screen === 'fulltime') startMatch(); }
});
window.addEventListener('keyup', function (e) {
  keys[e.code] = false;
  if (e.code === 'KeyK' && G.charging) { G.charging = false; onShoot(G.charge); G.charge = 0; }
});
cv.addEventListener('mousemove', function (e) {
  var r = cv.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (W / r.width);
  mouse.y = (e.clientY - r.top) * (H / r.height);
});
cv.addEventListener('mousedown', function (e) {
  ac();
  mouse.down = true;
  var r = cv.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (W / r.width);
  mouse.y = (e.clientY - r.top) * (H / r.height);
  if (G.screen === 'prematch') onPrematchClick(mouse.x, mouse.y);
  else if (G.screen === 'play') { G.charging = true; }
  else if (G.screen === 'penalty') onPenClick();
  else onEnter();
});
window.addEventListener('mouseup', function () {
  if (mouse.down && G.charging && G.screen === 'play') { onShoot(G.charge); G.charge = 0; }
  mouse.down = false; G.charging = false;
});
function moveInput() {
  var x = 0, y = 0;
  if (keys.KeyW || keys.ArrowUp) y -= 1;
  if (keys.KeyS || keys.ArrowDown) y += 1;
  if (keys.KeyA || keys.ArrowLeft) x -= 1;
  if (keys.KeyD || keys.ArrowRight) x += 1;
  if (x !== 0 && y !== 0) { x *= 0.7071; y *= 0.7071; }
  return [x, y];
}
function setFormation(key) {
  if (FORMATIONS[key] && G.formation !== key) {
    G.formation = key; applyFormation(); sfx('click');
    if (G.screen === 'play') setMsg('Formation: ' + FORMATIONS[key].name, 2);
  }
}

// ---------------- screen flow ----------------
function go(screen) { G.screen = screen; G.phase = screen; G.screenT = 0; }
function startMatch() {
  G.score = [0, 0]; G.half = 1; G.playT = 0; G.shots = [0, 0]; G.saves = [0, 0]; G.possT = [0, 0];
  G.pen = null; G.penLog = []; G.won = false; G.cupWon = false;
  buildTeams();
  go('entrance'); G.entStep = 0;
  setBanner(CUP[G.cupRound].stage, TEAMS.LAN.name + ' vs ' + TEAMS[G.oppKey].name, 2.4);
}
function startCoinToss() {
  G.coinWinner = rng() < 0.5 ? 0 : 1;
  G.kickoffTeam = G.coinWinner;
  go('coin'); G.coinY = 0; G.coinSpin = 0;
  sfx('coin');
}
function startKickoff() {
  placeKickoff(G.kickoffTeam);
  go('kickoff');
  setBanner('KICK OFF', (G.kickoffTeam === 0 ? TEAMS.LAN.name : TEAMS[G.oppKey].name) + ' to start', 1.8);
  sfx('whistle');
}
function startPlay() { go('play'); }
function startHalftime() {
  go('halftime'); G.htStep = 0;
  setBanner('HALF-TIME', scoreLine() + ' — teams head to the tunnel', 3);
  sfx('whistle');
}
function startSecondHalf() {
  G.half = 2; G.playT = 0;
  G.kickoffTeam = oppTeam(G.coinWinner);
  applyFormation();
  startKickoff();
}
function startFulltime() {
  go('fulltime'); G.ftStep = 0;
  sfx('whistle3');
  if (G.score[0] > G.score[1]) { G.won = true; if (G.cupRound === 2) G.cupWon = true; }
  else if (G.score[0] < G.score[1]) { G.won = false; }
  else { startPenalties(); return; }
  setBanner('FULL-TIME', scoreLine(), 3);
}
function scoreLine() { return TEAMS.LAN.short + ' ' + G.score[0] + ' - ' + G.score[1] + ' ' + TEAMS[G.oppKey].short; }
function onEnter() {
  if (G.screen === 'title') { go('prematch'); sfx('click'); }
  else if (G.screen === 'prematch') { startMatch(); }
  else if (G.screen === 'halftime' && G.htStep >= 2) { startSecondHalf(); }
  else if (G.screen === 'fulltime' && G.ftStep >= 2) {
    if (G.won && G.cupRound < 2) { G.cupRound++; go('prematch'); }
    else if (G.cupWon) { go('title'); G.cupRound = 0; }
    else { go('prematch'); }
  }
}
function onPrematchClick(x, y) {
  for (var i = 0; i < 4; i++) {
    var bx = 150 + i * 250, by = 168, bw = 230, bh = 82;
    if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) { setFormation(FORM_KEYS[i]); return; }
  }
  var opps = ['EMB', 'NOR', 'AUR'];
  for (var j = 0; j < 3; j++) {
    var ox = 150 + j * 250, oy = 306, ow = 230, oh = 64;
    if (x >= ox && x <= ox + ow && y >= oy && y <= oy + oh) {
      G.oppKey = opps[j];
      for (var c = 0; c < 3; c++) if (CUP[c].opp === opps[j]) G.cupRound = c;
      buildTeams(); sfx('click'); return;
    }
  }
}

// ---------------- play logic ----------------
function aimDir() {
  var p = players[G.active];
  var dx = mouse.x - p.x, dy = mouse.y - p.y;
  var d = Math.sqrt(dx * dx + dy * dy);
  if (d < 12) { dx = p.face; dy = 0; d = 1; }
  return [dx / d, dy / d];
}
function onPassKey() {
  if (G.screen !== 'play' || G.paused) return;
  var carrier = ball.owner;
  if (!carrier || carrier.team !== 0) return;
  var through = !!(keys.ShiftLeft || keys.ShiftRight);
  doPass(carrier, through);
}
function doPass(carrier, through) {
  var a = aimDir();
  var best = null, bestScore = -1e9;
  for (var i = 0; i < players.length; i++) {
    var p = players[i];
    if (p.team !== carrier.team || p === carrier || p.idx === 0) continue;
    var dx = p.x - carrier.x, dy = p.y - carrier.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 20 || d > 520) continue;
    var dot = (dx * a[0] + dy * a[1]) / d;
    var fwd = p.team === 0 ? 1 : -1;
    var prog = (dx * fwd) / 520;
    var s = dot * 2 + prog * 0.8 - d / 520;
    if (through) { var lead = (p.vx * fwd > 0 ? 1 : 0.4); s += lead * 0.5; }
    if (s > bestScore) { bestScore = s; best = p; }
  }
  if (!best) return;
  var mult = through ? 1.25 * FORMATIONS[G.formation].through : 1.0;
  var tx = best.x, ty = best.y;
  if (through) {
    var fwd2 = best.team === 0 ? 1 : -1;
    tx = best.x + fwd2 * 70 * mult + best.vx * 6;
    ty = best.y + best.vy * 6;
    tx = clamp(tx, P.x + 30, P.x + P.w - 30);
    ty = clamp(ty, P.y + 30, P.y + P.h - 30);
    setMsg(through && G.formation === 'C' ? 'THROUGH BALL! North Wing!' : 'THROUGH BALL!', 1.6);
  }
  var dx2 = tx - ball.x, dy2 = ty - ball.y;
  var d2 = Math.sqrt(dx2 * dx2 + dy2 * dy2) || 1;
  var spd = clamp(d2 / 14, 4.5, 8.5) * (through ? 1.12 : 1);
  ball.vx = dx2 / d2 * spd; ball.vy = dy2 / d2 * spd;
  ball.z = 0; ball.vz = 0;
  carrier.hasBall = false; ball.owner = null;
  ball.passTarget = best; ball.passThrough = through;
  sfx('pass');
  if (carrier.team === 0) { G.active = best.idx; }
}
function onShoot(power) {
  if (G.screen !== 'play' || G.paused) return;
  var carrier = ball.owner;
  if (!carrier || carrier.team !== 0) return;
  shootBall(carrier, power);
}
function shootBall(shooter, power) {
  var a = aimDir();
  var p = clamp(power == null ? 0.6 : power, 0.25, 1);
  var spd = 5.5 + p * 6.5;
  ball.vx = a[0] * spd; ball.vy = a[1] * spd;
  ball.vz = p * 2.2; ball.z = 0;
  ball.shot = true; ball.shooter = shooter;
  shooter.hasBall = false; ball.owner = null; ball.passTarget = null;
  G.shots[shooter.team]++;
  G.shotFlash = 0.5; G.shotArrow = 0.8;
  var gk = gkOf(oppTeam(shooter.team));
  var goalX = shooter.team === 0 ? P.x + P.w : P.x;
  var distGoal = Math.abs(goalX - ball.x);
  if (distGoal < 420) keeperDive(gk, shooter.team, p);
  sfx('kick');
  shooter.kickFlash = 0.25;
}
function keeperDive(gk, atkTeam, power) {
  if (gk.dive > 0) return;
  var goalX = atkTeam === 0 ? P.x + P.w : P.x;
  var t = Math.abs(goalX - ball.x) / Math.max(1, Math.abs(ball.vx));
  var predY = ball.y + ball.vy * t;
  predY = clamp(predY, GOAL.top + 8, GOAL.bot - 8);
  var err = (power > 0.75 ? rr(-34, 34) : rr(-20, 20)) + (TEAMS[gk.key].rating - 2) * -6;
  var targetY = clamp(predY + err, GOAL.top + 6, GOAL.bot - 6);
  gk.dive = 1; gk.diveT = 0; gk.diveDir = targetY >= gk.y ? 1 : -1; gk.diveY = targetY;
  var tSec = Math.abs(goalX - ball.x) / (Math.abs(ball.vx) * 60 + 1);
  gk.diveRate = 1 / Math.max(0.3, tSec * 0.9);
  gk.diveReach = clamp(0.55 + (1 - power) * 0.35 + (TEAMS[gk.key].rating - 2) * 0.05, 0.4, 0.95);
}
function onTackle() {
  if (G.screen !== 'play' || G.paused) return;
  var p = players[G.active];
  if (p.slide > 0 || p.cool > 0) return;
  p.slide = 1; p.slideT = 0; p.cool = 0.9;
  var carrier = ball.owner;
  if (carrier && carrier.team !== 0 && dist(p.x, p.y, carrier.x, carrier.y) < 46) {
    if (rng() < 0.62) {
      ball.owner = p; p.hasBall = true; carrier.hasBall = false;
      ball.vx = 0; ball.vy = 0;
      setMsg('Tackle won!', 1.2);
    } else { G.fouls[0]++; setMsg('Foul! Free ball', 1.2); ball.owner = null; carrier.hasBall = false; ball.vx = p.face * 3; ball.vy = rr(-2, 2); }
  }
}
function movePlayer(p, tx, ty, spd, dt) {
  var dx = tx - p.x, dy = ty - p.y;
  var d = Math.sqrt(dx * dx + dy * dy);
  if (d < 4) { p.vx *= 0.7; p.vy *= 0.7; p.moving = false; return; }
  var s = Math.min(spd, d * 0.12);
  p.vx = dx / d * s; p.vy = dy / d * s;
  p.x += p.vx * dt * 60; p.y += p.vy * dt * 60;
  p.face = dx >= 0 ? 1 : -1;
  p.moving = true;
  p.run += d > 2 ? 0.35 : 0.12;
}
function clampToPitch(p, m) {
  p.x = clamp(p.x, P.x + (m || 14), P.x + P.w - (m || 14));
  p.y = clamp(p.y, P.y + (m || 14), P.y + P.h - (m || 14));
}
function updatePlay(dt) {
  if (G.paused) return;
  G.playT += dt;
  var halfSecs = G.playT;
  var matchMin = Math.floor(halfSecs / G.halfLen * 45) + (G.half === 2 ? 45 : 0);
  G.matchMin = Math.min(90, matchMin);
  G.matchSec = Math.floor((halfSecs / G.halfLen * 45 % 1) * 60);
  if (halfSecs >= G.halfLen) {
    if (G.half === 1) { startHalftime(); return; }
    startFulltime(); return;
  }
  if (Math.abs(G.score[0] - G.score[1]) >= 5 && halfSecs > G.halfLen * 0.5) { startFulltime(); return; }
  // possession clock
  var o = ball.owner;
  if (o) G.possT[o.team] += dt;
  var tot = G.possT[0] + G.possT[1];
  if (tot > 0) { G.possession = [Math.round(G.possT[0] / tot * 100), Math.round(G.possT[1] / tot * 100)]; }
  // charge shot power
  if (G.charging) G.charge = Math.min(1, G.charge + dt * 1.4);
  // --- human controlled player ---
  var me = players[G.active];
  if (me) {
    var mv = moveInput();
    var sprint = keys.ShiftLeft || keys.ShiftRight;
    var spd = me.speed * (sprint && me.stamina > 5 ? 1.35 : 1);
    if (sprint && (mv[0] !== 0 || mv[1] !== 0)) me.stamina = Math.max(0, me.stamina - dt * 22);
    else me.stamina = Math.min(100, me.stamina + dt * 9);
    if (me.slide > 0) { me.slideT += dt; me.x += me.face * 3.4; me.y += 0; if (me.slideT > 0.32) me.slide = 0; }
    else if (mv[0] !== 0 || mv[1] !== 0) {
      me.x += mv[0] * spd * dt * 60;
      me.y += mv[1] * spd * dt * 60;
      me.face = mv[0] !== 0 ? (mv[0] > 0 ? 1 : -1) : me.face;
      me.moving = true; me.run += 0.35;
    } else { me.moving = false; me.vx *= 0.7; me.vy *= 0.7; }
    if (me.cool > 0) me.cool -= dt;
    clampToPitch(me, 14);
  }
  // --- AI: teammates + opponents ---
  for (var i = 0; i < players.length; i++) {
    var p = players[i];
    if (p.team === 0 && p.idx === G.active) continue;
    if (p.idx === 0) { updateGK(p, dt); continue; }
    updateOutfieldAI(p, dt);
  }
  // --- ball ---
  updateBall(dt);
  // --- replay ring buffer ---
  G.replay.push(snapshot());
  if (G.replay.length > 240) G.replay.shift();
  // --- timers ---
  if (G.shotFlash > 0) G.shotFlash -= dt;
  if (G.shotArrow > 0) G.shotArrow -= dt;
  if (G.shake > 0) G.shake -= dt;
  if (G.crowdWave > 0) G.crowdWave -= dt;
  for (var j = 0; j < players.length; j++) if (players[j].kickFlash > 0) players[j].kickFlash -= dt;
}
function snapshot() {
  var s = { bx: ball.x, by: ball.y, bz: ball.z, ps: [] };
  for (var i = 0; i < players.length; i++) s.ps.push([players[i].x, players[i].y, players[i].dive]);
  return s;
}
function updateGK(p, dt) {
  if (p.dive > 0) {
    p.diveT += dt * (p.diveRate || 1.8);
    var k = Math.min(1, p.diveT);
    var gy = p.y + (p.diveY - p.y) * Math.min(1, k * 1.6);
    p.y = gy;
    if (p.diveT > 1.4) { p.dive = 0; p.diveT = 0; }
    return;
  }
  var goalX = p.team === 0 ? P.x + 14 : P.x + P.w - 14;
  var tx = goalX;
  var ty = clamp(ball.y, GOAL.top + 14, GOAL.bot - 14);
  var ballClose = Math.abs(ball.x - goalX) < 300;
  var sp = ballClose ? p.speed * 1.15 : p.speed * 0.5;
  movePlayer(p, tx, ty, sp, dt);
  clampToPitch(p, 14);
  // pick up loose balls near the goal
  if (!ball.owner && dist(p.x, p.y, ball.x, ball.y) < 20 && Math.abs(ball.vx) < 4 && Math.abs(ball.vy) < 4) {
    ball.owner = p; p.hasBall = true; ball.vx = 0; ball.vy = 0;
    setTimeout(function () { if (ball.owner === p) gkDistribute(p); }, 700);
  }
}
function gkDistribute(p) {
  if (ball.owner !== p) return;
  var mates = [];
  for (var i = 0; i < players.length; i++) if (players[i].team === p.team && players[i].idx !== 0) mates.push(players[i]);
  var m = mates[Math.floor(rng() * mates.length)];
  var dx = m.x - ball.x, dy = m.y - ball.y;
  var d = Math.sqrt(dx * dx + dy * dy) || 1;
  ball.vx = dx / d * 6; ball.vy = dy / d * 6;
  p.hasBall = false; ball.owner = null; ball.passTarget = m;
  sfx('pass');
}
function updateOutfieldAI(p, dt) {
  var h = homeXY(p);
  var owner = ball.owner;
  var ballLoose = !owner;
  var myBall = owner === p;
  var atkDir = p.team === 0 ? 1 : -1;
  var goalX = p.team === 0 ? P.x + P.w : P.x;
  var goalY = CY;
  if (myBall) {
    // dribble toward goal, pass if pressed, shoot if close
    var dGoal = dist(p.x, p.y, goalX, goalY);
    var press = 0;
    for (var i = 0; i < players.length; i++) {
      var q = players[i];
      if (q.team !== p.team && dist(q.x, q.y, p.x, p.y) < 60) press++;
    }
    if (dGoal < 240 && rng() < 0.05) { shootBall(p, rr(0.5, 0.95)); return; }
    if (press >= 2 && rng() < 0.06) { doPassAI(p); return; }
    var tx = goalX - atkDir * 40, ty = goalY + (p.y - goalY) * 0.4;
    movePlayer(p, tx, ty, p.speed * 0.92, dt);
    clampToPitch(p, 14);
    return;
  }
  if (owner && owner.team === p.team) {
    // support run: push up, stay in a lane
    var hx = h[0] + atkDir * 60, hy = h[1];
    movePlayer(p, hx, hy, p.speed * 0.8, dt);
    clampToPitch(p, 14);
    return;
  }
  // defending / loose ball: nearest 2 press, rest hold shape
  var isChaser = false;
  var dBall = dist(p.x, p.y, ball.x, ball.y);
  var nearer = 0;
  for (var j = 0; j < players.length; j++) {
    var r = players[j];
    if (r.team === p.team && r.idx !== 0 && dist(r.x, r.y, ball.x, ball.y) < dBall) nearer++;
  }
  if (nearer < 2) isChaser = true;
  if (isChaser) {
    var px = ball.x + (ball.vx || 0) * 4, py = ball.y + (ball.vy || 0) * 4;
    movePlayer(p, px, py, p.speed, dt);
  } else {
    var bx = ball.x, by = ball.y;
    var pull = 0.35;
    var mx = h[0] + (bx - h[0]) * pull, my = h[1] + (by - h[1]) * pull;
    movePlayer(p, mx, my, p.speed * 0.85, dt);
  }
  clampToPitch(p, 14);
  // steal a loose ball
  if (ballLoose && dist(p.x, p.y, ball.x, ball.y) < 16 && Math.abs(ball.vx) < 5 && Math.abs(ball.vy) < 5) {
    ball.owner = p; p.hasBall = true; ball.vx = 0; ball.vy = 0; ball.passTarget = null;
    if (p.team === 0) { G.active = p.idx; }
  }
}
function doPassAI(p) {
  var atkDir = p.team === 0 ? 1 : -1;
  var best = null, bd = 1e9;
  for (var i = 0; i < players.length; i++) {
    var q = players[i];
    if (q.team !== p.team || q === p || q.idx === 0) continue;
    var fwd = (q.x - p.x) * atkDir;
    if (fwd < 10) continue;
    var d = dist(p.x, p.y, q.x, q.y);
    if (d < bd) { bd = d; best = q; }
  }
  if (!best) return;
  var dx = best.x - ball.x, dy = best.y - ball.y;
  var d2 = Math.sqrt(dx * dx + dy * dy) || 1;
  var spd = clamp(d2 / 14, 4.5, 8);
  ball.vx = dx / d2 * spd; ball.vy = dy / d2 * spd;
  p.hasBall = false; ball.owner = null; ball.passTarget = best;
  sfx('pass');
}
function updateBall(dt) {
  var o = ball.owner;
  if (o) {
    ball.x = o.x + o.face * 14;
    ball.y = o.y + 10;
    ball.vx = 0; ball.vy = 0;
    ball.z = 0;
    return;
  }
  ball.x += ball.vx * dt * 60;
  ball.y += ball.vy * dt * 60;
  ball.spin += Math.abs(ball.vx) * 0.1;
  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= 0.12;
    ball.z += ball.vz;
    if (ball.z <= 0) { ball.z = 0; ball.vz = 0; }
  }
  ball.vx *= 0.992; ball.vy *= 0.992;
  if (Math.abs(ball.vx) < 0.05) ball.vx = 0;
  if (Math.abs(ball.vy) < 0.05) ball.vy = 0;
  ball.trail.push([ball.x, ball.y]);
  if (ball.trail.length > 14) ball.trail.shift();
  // walls: top/bottom always bounce; left/right bounce except goal mouths
  if (ball.y < P.y + 7) { ball.y = P.y + 7; ball.vy = Math.abs(ball.vy) * 0.7; }
  if (ball.y > P.y + P.h - 7) { ball.y = P.y + P.h - 7; ball.vy = -Math.abs(ball.vy) * 0.7; }
  var inMouth = ball.y > GOAL.top && ball.y < GOAL.bot;
  if (ball.x < P.x + 7) {
    if (inMouth && ball.z < 26) { goalScored(1); return; }
    ball.x = P.x + 7; ball.vx = Math.abs(ball.vx) * 0.7;
  }
  if (ball.x > P.x + P.w - 7) {
    if (inMouth && ball.z < 26) { goalScored(0); return; }
    ball.x = P.x + P.w - 7; ball.vx = -Math.abs(ball.vx) * 0.7;
  }
  // keeper save check: diving GK body blocks the ball
  for (var t = 0; t < 2; t++) {
    var gk = gkOf(t);
    if (gk.dive > 0 && !ball.owner) {
      var gd = dist(gk.x, gk.y, ball.x, ball.y);
      var reach = 40;
      if (gd < reach && ball.z < 30) {
        if (gk.diveT > 0.1 && gk.diveT < 1.35) {
          // save! catch or punch
          G.saves[t]++;
          ball.shot = false;
          var fast = Math.abs(ball.vx) + Math.abs(ball.vy) > 9;
          if (fast || rng() < 0.4) {
            ball.vx = (t === 0 ? 1 : -1) * rr(4, 7); ball.vy = rr(-4, 4);
            setMsg((t === 0 ? TEAMS.LAN.short : TEAMS[G.oppKey].short) + ' keeper PUNCHES it clear!', 1.8);
          } else {
            ball.owner = gk; gk.hasBall = true; ball.vx = 0; ball.vy = 0;
            setMsg((t === 0 ? TEAMS.LAN.short : TEAMS[G.oppKey].short) + ' keeper CATCHES it!', 1.8);
            setTimeout(function () { if (ball.owner === gk) gkDistribute(gk); }, 700);
          }
          sfx('save');
          G.crowdWave = 1.2;
          return;
        }
      }
    }
  }
  // pass reception: target collects the ball when it arrives
  var pt = ball.passTarget;
  if (pt && !ball.owner) {
    if (dist(pt.x, pt.y, ball.x, ball.y) < 18) {
      ball.owner = pt; pt.hasBall = true; ball.vx = 0; ball.vy = 0; ball.passTarget = null;
      if (pt.team === 0) G.active = pt.idx;
    }
  }
  // loose-ball interception by a nearby player
  if (!ball.owner && Math.abs(ball.vx) + Math.abs(ball.vy) < 7) {
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      if (p.idx === 0) continue;
      if (dist(p.x, p.y, ball.x, ball.y) < 15) {
        ball.owner = p; p.hasBall = true; ball.vx = 0; ball.vy = 0; ball.passTarget = null;
        if (p.team === 0) G.active = p.idx;
        break;
      }
    }
  }
}
function goalScored(team) {
  G.score[team]++;
  G.goalTeam = team;
  var scorer = ball.shooter && ball.shooter.team === team ? ball.shooter : nearestToBall(team);
  G.goalScorer = scorer;
  ball.shot = false;
  ball.owner = null;
  G.shake = 0.6; G.crowdWave = 2.5; G.slowmo = 0.9;
  sfx('goal');
  go('goal');
  G.replayT = 0;
  setBanner('GOAL!', (team === 0 ? TEAMS.LAN.name : TEAMS[G.oppKey].name) + ' score — ' + scoreLine(), 3.2);
}

// ---------------- penalties ----------------
function startPenalties() {
  G.pen = { round: 1, turn: 0, score: [0, 0], kicks: [0, 0], sub: 'aim', t: 0, aimX: 0, aimY: 0, power: 0, powerDir: 1, gkX: 0, gkDive: 0, gkDiveT: 0, ballT: 0, result: '', done: false };
  G.penLog = [];
  go('penalty');
  setBanner('PENALTY SHOOTOUT', 'Draw at full-time — spot kicks decide the cup', 3);
  sfx('whistle');
}
function penShooterTeam() { return G.pen.turn === 0 ? 0 : 1; }
function penKickoff() {
  var p = G.pen;
  p.sub = 'aim'; p.t = 0; p.power = 0; p.powerDir = 1;
  p.aimX = 0; p.aimY = 0; p.gkX = 0; p.gkDive = 0; p.gkDiveT = 0; p.ballT = 0; p.result = '';
  ball.x = CX; ball.y = P.y + P.h - 130; ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0; ball.owner = null;
}
function onPenClick() {
  var p = G.pen;
  if (!p || p.done) return;
  if (p.sub === 'aim') {
    if (penShooterTeam() === 0) {
      p.sub = 'power';
    }
  } else if (p.sub === 'power') {
    penTakeKick(p.power);
  }
}
function penTakeKick(power) {
  var p = G.pen;
  var team = penShooterTeam();
  var goalX = P.x + P.w / 2;
  var tx, ty;
  if (team === 0) {
    tx = clamp(mouse.x, P.x + 40, P.x + P.w - 40);
    ty = clamp(mouse.y, GOAL.top + 10, GOAL.bot - 10);
    tx = CX + (tx - CX) * 0.5;
  } else {
    tx = CX + rr(-220, 220);
    ty = rr(GOAL.top + 12, GOAL.bot - 12);
  }
  var gk = gkOf(oppTeam(team));
  // keeper dives: AI reads the shot with error; player GK dives with A/D + Space
  var gkDiveTo = 0;
  if (team === 0) {
    gkDiveTo = (tx - CX) + rr(-90, 90);
  } else {
    var mv = moveInput();
    gkDiveTo = mv[0] * 220;
  }
  p.gkDive = gkDiveTo;
  p.gkDiveT = 0;
  var err = Math.abs(gkDiveTo - (tx - CX));
  var scored = err > 70 || power < 0.25;
  if (power < 0.25) scored = false;
  p.sub = 'flight'; p.ballT = 0;
  p.targetX = tx; p.targetY = ty; p.scored = scored;
  p.kickTeam = team;
  ball.vx = 0; ball.vy = 0;
  sfx('kick');
}
function penResolve() {
  var p = G.pen;
  var team = p.kickTeam;
  p.kicks[team]++;
  if (p.scored) {
    p.score[team]++;
    p.result = (team === 0 ? TEAMS.LAN.short : TEAMS[G.oppKey].short) + ' SCORES!';
    sfx('goal');
  } else {
    p.result = (team === 0 ? TEAMS.LAN.short : TEAMS[G.oppKey].short) + ' keeper SAVES it!';
    G.saves[oppTeam(team)]++;
    sfx('save');
  }
  G.penLog.push(p.result);
  p.sub = 'result'; p.t = 0;
}
function penNext() {
  var p = G.pen;
  var a = p.score[0], b = p.score[1], ka = p.kicks[0], kb = p.kicks[1];
  if (ka >= 5 && kb >= 5) {
    if (a !== b) { penFinish(a > b ? 0 : 1); return; }
    p.round++;
  } else if (ka >= 5 && kb >= 5) { penFinish(a > b ? 0 : 1); return; }
  else if (ka === 5 && a > b + (5 - kb)) { penFinish(0); return; }
  else if (kb === 5 && b > a + (5 - ka)) { penFinish(1); return; }
  else if (ka > 5 || kb > 5) {
    if (a !== b) { penFinish(a > b ? 0 : 1); return; }
  }
  p.turn = 1 - p.turn;
  penKickoff();
}
function penFinish(winner) {
  var p = G.pen;
  p.done = true;
  G.won = winner === 0;
  if (G.won && G.cupRound === 2) G.cupWon = true;
  G.score = [G.score[0], G.score[1]];
  go('fulltime'); G.ftStep = 0;
  sfx('whistle3');
  setBanner('FULL-TIME', scoreLine() + ' (pens ' + p.score[0] + '-' + p.score[1] + ')', 3);
}

// ---------------- screen updates ----------------
function update(dt) {
  G.t += dt;
  G.screenT += dt;
  if (G.bannerT > 0) G.bannerT -= dt;
  if (G.subT > 0) G.subT -= dt;
  if (G.msgT > 0) G.msgT -= dt;
  if (G.slowmo > 0) G.slowmo -= dt;
  if (G.screen === 'title') { updateTitle(dt); return; }
  if (G.screen === 'prematch') { updatePrematch(dt); return; }
  if (G.screen === 'entrance') { updateEntrance(dt); return; }
  if (G.screen === 'coin') { updateCoin(dt); return; }
  if (G.screen === 'kickoff') { if (G.screenT > 1.6) startPlay(); return; }
  if (G.screen === 'play') { updatePlay(dt); return; }
  if (G.screen === 'goal') { updateGoal(dt); return; }
  if (G.screen === 'halftime') { updateHalftime(dt); return; }
  if (G.screen === 'penalty') { updatePenalty(dt); return; }
  if (G.screen === 'fulltime') { updateFulltime(dt); return; }
}
function updateTitle(dt) {
  if (G.screenT > 0.2 && !G._titleBuilt) { G._titleBuilt = true; buildTeams(); placeKickoff(0); }
}
function updatePrematch(dt) {
  if (!players.length) { buildTeams(); placeKickoff(0); }
}
function updateEntrance(dt) {
  var step = G.entStep;
  var t = G.screenT;
  if (step === 0) {
    // teams walk in from the tunnels
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      var target = p.team === 0 ? (P.x - 30 + (i % 8) * 10) : (P.x + P.w + 30 - (i % 8) * 10);
      var ty = CY - 90 + (i % 8) * 26;
      if (p.team === 0) { p.x = lerp(p.x, CX - 120, 0.02); }
      else { p.x = lerp(p.x, CX + 120, 0.02); }
      p.y = lerp(p.y, ty, 0.05);
      p.run += 0.25; p.moving = true;
    }
    if (t > 2.6) { G.entStep = 1; sfx('whistle'); setBanner('BOTH TEAMS ARE OUT', 'Line up at midfield — referee blows the whistle', 2); }
  } else if (step === 1) {
    for (var j = 0; j < players.length; j++) {
      var q = players[j];
      var lx = q.team === 0 ? CX - 90 : CX + 90;
      var ly = CY - 105 + (q.idx * 30);
      q.x = lerp(q.x, lx, 0.08); q.y = lerp(q.y, ly, 0.08);
      q.run += 0.1; q.moving = true;
    }
    if (t > 4.6) { G.entStep = 2; startCoinToss(); }
  }
}
function updateCoin(dt) {
  G.coinSpin += dt * 9;
  G.coinY = Math.abs(Math.sin(G.coinSpin)) * 60;
  if (G.screenT > 1.8) {
    setBanner((G.coinWinner === 0 ? TEAMS.LAN.name : TEAMS[G.oppKey].name) + ' WIN THE TOSS', 'They will kick off', 1.4);
  }
  if (G.screenT > 3.2) startKickoff();
}
function updateGoal(dt) {
  G.replayT += dt;
  var total = 4.2;
  if (G.replayT > total) {
    var conceding = oppTeam(G.goalTeam);
    G.kickoffTeam = conceding;
    placeKickoff(conceding);
    startKickoff();
  }
}
function updateHalftime(dt) {
  var t = G.screenT;
  if (G.htStep === 0) {
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      var tx = p.team === 0 ? P.x - 60 : P.x + P.w + 60;
      p.x = lerp(p.x, tx, 0.03);
      p.run += 0.2; p.moving = true;
    }
    if (t > 2.2) G.htStep = 1;
  } else if (G.htStep === 1) {
    for (var j = 0; j < players.length; j++) players[j].moving = false;
    if (t > 3.2) G.htStep = 2;
  }
}
function updatePenalty(dt) {
  var p = G.pen;
  if (!p) return;
  p.t += dt;
  if (p.sub === 'power') {
    p.power += p.powerDir * dt * 1.8;
    if (p.power >= 1) { p.power = 1; p.powerDir = -1; }
    if (p.power <= 0) { p.power = 0; p.powerDir = 1; }
  } else if (p.sub === 'flight') {
    p.ballT += dt;
    var k = Math.min(1, p.ballT / 0.45);
    ball.x = lerp(CX, p.targetX, k);
    ball.y = lerp(P.y + P.h - 130, p.targetY, k);
    ball.z = Math.sin(k * Math.PI) * 18;
    if (p.ballT >= 0.45) { ball.z = 0; penResolve(); }
  } else if (p.sub === 'result') {
    if (p.t > 1.6 && !p.done) penNext();
  } else if (p.sub === 'aim') {
    // AI shooter picks its spot; player aims with the mouse
    if (penShooterTeam() === 1 && p.t > 1.2) { penTakeKick(rr(0.5, 0.9)); }
  }
}
function updateFulltime(dt) {
  var t = G.screenT;
  if (G.ftStep === 0) {
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      var lx = p.team === 0 ? CX - 60 : CX + 60;
      var ly = 480 + ((p.idx % 4) * 30);
      p.x = lerp(p.x, lx, 0.05); p.y = lerp(p.y, ly, 0.05);
      p.run += 0.12; p.moving = true;
    }
    if (t > 2.4) G.ftStep = 1;
  } else if (G.ftStep === 1) {
    for (var j = 0; j < players.length; j++) {
      var q = players[j];
      q.moving = false;
      q.x += Math.sin(G.t * 3 + j) * 0.4;
    }
    if (t > 3.4) G.ftStep = 2;
  }
}

// ---------------- rendering ----------------
function rect(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function txt(s, x, y, size, color, align, bold) {
  ctx.font = (bold === false ? '' : 'bold ') + size + 'px monospace, monospace';
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, Math.round(x), Math.round(y));
}
function drawPitch() {
  // night sky + stands
  rect(0, 0, W, H, '#0a1030');
  rect(0, 0, W, 92, '#101a3e');
  rect(0, 628, W, 92, '#101a3e');
  rect(0, 92, 84, 536, '#101a3e');
  rect(1196, 92, 84, 536, '#101a3e');
  // floodlight glow
  var gl = ctx.createRadialGradient(90, 90, 10, 90, 90, 220);
  gl.addColorStop(0, 'rgba(255,244,180,0.28)'); gl.addColorStop(1, 'rgba(255,244,180,0)');
  ctx.fillStyle = gl; ctx.fillRect(0, 0, 320, 320);
  var gr = ctx.createRadialGradient(1190, 90, 10, 1190, 90, 220);
  gr.addColorStop(0, 'rgba(255,244,180,0.28)'); gr.addColorStop(1, 'rgba(255,244,180,0)');
  ctx.fillStyle = gr; ctx.fillRect(960, 0, 320, 320);
  // crowd: pixel people
  for (var i = 0; i < crowd.length; i++) {
    var c = crowd[i];
    var bob = G.crowdWave > 0 ? Math.abs(Math.sin(G.t * 6 + c.ph)) * 3 : 0;
    rect(c.x, c.y - 5 - bob, 4, 5, c.c);
    rect(c.x + 1, c.y - 8 - bob, 2, 3, '#e8b98a');
  }
  // ad boards
  var boards = [['STARFALL CUP', '#2456d8'], ['MAKE.FUN', '#f5c542'], ['LANTERN ROVERS', '#e2481f'], ['ZERO-G', '#0e9a8a']];
  for (var b = 0; b < 4; b++) {
    var bx = 150 + b * 260;
    rect(bx, 94, 240, 16, boards[b][1]);
    txt(boards[b][0], bx + 120, 106, 11, b === 1 ? '#20242c' : '#ffffff', 'center');
    rect(bx, 614, 240, 16, boards[b][1]);
    txt(boards[b][0], bx + 120, 626, 11, b === 1 ? '#20242c' : '#ffffff', 'center');
  }
  // pitch grass with mow stripes
  for (var s = 0; s < 10; s++) rect(P.x + s * (P.w / 10), P.y, P.w / 10, P.h, s % 2 ? '#2f9e44' : '#2a8f3c');
  // worn goalmouths
  rect(P.x, CY - 70, 60, 140, 'rgba(220,220,180,0.16)');
  rect(P.x + P.w - 60, CY - 70, 60, 140, 'rgba(220,220,180,0.16)');
  // lines
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
  ctx.strokeRect(P.x + 1.5, P.y + 1.5, P.w - 3, P.h - 3);
  ctx.beginPath(); ctx.moveTo(CX, P.y); ctx.lineTo(CX, P.y + P.h); ctx.stroke();
  ctx.beginPath(); ctx.arc(CX, CY, 62, 0, 6.2832); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.fillRect(CX - 3, CY - 3, 6, 6);
  // boxes
  ctx.strokeRect(P.x, CY - 110, 120, 220);
  ctx.strokeRect(P.x, CY - 60, 52, 120);
  ctx.strokeRect(P.x + P.w - 120, CY - 110, 120, 220);
  ctx.strokeRect(P.x + P.w - 52, CY - 60, 52, 120);
  ctx.fillRect(P.x + 82, CY - 3, 6, 6);
  ctx.fillRect(P.x + P.w - 88, CY - 3, 6, 6);
  // corner arcs
  ctx.beginPath(); ctx.arc(P.x, P.y, 16, 0, 1.5708); ctx.stroke();
  ctx.beginPath(); ctx.arc(P.x + P.w, P.y, 16, 1.5708, 3.1416); ctx.stroke();
  ctx.beginPath(); ctx.arc(P.x, P.y + P.h, 16, 4.7124, 6.2832); ctx.stroke();
  ctx.beginPath(); ctx.arc(P.x + P.w, P.y + P.h, 16, 3.1416, 4.7124); ctx.stroke();
  drawGoalPosts(P.x, 0);
  drawGoalPosts(P.x + P.w, 1);
}
function drawGoalPosts(gx, side) {
  var x0 = side === 0 ? gx - GOAL.depth : gx;
  rect(x0, GOAL.top - 6, GOAL.depth, GOAL.bot - GOAL.top + 12, 'rgba(255,255,255,0.10)');
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
  for (var i = 0; i <= 4; i++) {
    var gy = GOAL.top + (GOAL.bot - GOAL.top) * i / 4;
    ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x0 + GOAL.depth, gy); ctx.stroke();
  }
  for (var j = 0; j <= 3; j++) {
    var gx2 = x0 + GOAL.depth * j / 3;
    ctx.beginPath(); ctx.moveTo(gx2, GOAL.top); ctx.lineTo(gx2, GOAL.bot); ctx.stroke();
  }
  rect(gx - 3, GOAL.top - 4, 6, GOAL.bot - GOAL.top + 8, '#ffffff');
  rect(gx - 3, GOAL.top - 4, 6, 6, '#e2481f');
  rect(gx - 3, GOAL.bot - 2, 6, 6, '#e2481f');
}
function drawShadow(x, y, r, z) {
  var s = Math.max(0.3, 1 - (z || 0) / 90);
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(x, y + 16, r * s, (r * 0.42) * s, 0, 0, 6.2832); ctx.fill();
}
function drawPlayer(p) {
  var T = TEAMS[p.key];
  var x = p.x, y = p.y;
  var bob = p.moving ? Math.abs(Math.sin(p.run)) * 2 : 0;
  drawShadow(x, y, 13, 0);
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y - bob));
  if (p.dive > 0) {
    // dramatic dive: body stretched horizontal toward the ball
    var dir = p.diveDir;
    ctx.rotate(dir >= 0 ? 1.35 : -1.35);
    rect(-7, -26, 14, 26, p.idx === 0 ? '#f5e642' : T.shirt);
    rect(-7, -26, 14, 5, T.trim);
    rect(-9, 0, 6, 8, T.skin);
    rect(3, 0, 6, 8, T.skin);
    rect(-5, -34, 10, 10, T.skin);
    rect(-5, -38, 10, 4, '#20242c');
    ctx.restore();
    return;
  }
  if (p.slide > 0) { ctx.rotate(p.face >= 0 ? 1.1 : -1.1); }
  var legSwing = p.moving ? Math.sin(p.run) * 4 : 0;
  // legs
  rect(-7 + legSwing, 6, 5, 9, T.shorts === '#f2f2f2' ? '#d8d8d8' : T.shorts);
  rect(2 - legSwing, 6, 5, 9, T.shorts === '#f2f2f2' ? '#d8d8d8' : T.shorts);
  rect(-7 + legSwing, 14, 5, 4, '#20242c');
  rect(2 - legSwing, 14, 5, 4, '#20242c');
  // shirt
  var shirt = p.idx === 0 ? '#f5e642' : T.shirt;
  rect(-9, -8, 18, 15, shirt);
  rect(-9, -8, 18, 3, T.trim);
  rect(-9, 4, 18, 2, 'rgba(0,0,0,0.18)');
  // arms
  rect(-12, -6, 3, 10, T.skin);
  rect(9, -6, 3, 10, T.skin);
  // number
  txt(String(p.num), 0, 5, 11, '#ffffff', 'center');
  // head
  rect(-6, -20, 12, 12, T.skin);
  rect(-6, -20, 12, 4, p.team === 0 ? '#20242c' : '#3a2a1a');
  // headband for the controlled player
  if (p.team === 0 && p.idx === G.active && G.screen === 'play') {
    rect(-6, -17, 12, 3, '#f5c542');
  }
  // keeper gloves
  if (p.idx === 0) { rect(-13, -2, 4, 4, '#ffffff'); rect(9, -2, 4, 4, '#ffffff'); }
  ctx.restore();
  // control ring under the active player
  if (p.team === 0 && p.idx === G.active && G.screen === 'play') {
    ctx.strokeStyle = '#f5c542'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y + 17, 15, 6, 0, 0, 6.2832); ctx.stroke();
  }
  if (p.kickFlash > 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 22 + (0.25 - p.kickFlash) * 60, 0, 6.2832); ctx.stroke();
  }
}
function drawBall() {
  // trail
  var spd = Math.abs(ball.vx) + Math.abs(ball.vy);
  if (spd > 3) {
    for (var i = 0; i < ball.trail.length; i++) {
      var a = i / ball.trail.length * 0.55;
      ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')';
      ctx.fillRect(ball.trail[i][0] - 3, ball.trail[i][1] - 3, 6, 6);
    }
  }
  var bx = ball.x, by = ball.y - ball.z;
  drawShadow(ball.x, ball.y, 8, ball.z);
  ctx.save();
  ctx.translate(Math.round(bx), Math.round(by));
  ctx.rotate(ball.spin);
  rect(-5, -5, 10, 10, '#ffffff');
  rect(-2, -2, 4, 4, '#20242c');
  rect(-5, -5, 3, 3, '#20242c');
  rect(2, 2, 3, 3, '#20242c');
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1;
  ctx.strokeRect(bx - 5.5, by - 5.5, 11, 11);
}
function clockText() {
  var m = G.matchMin || 0, s = G.matchSec || 0;
  var mm = (m < 10 ? '0' : '') + m;
  var ss = (s < 10 ? '0' : '') + s;
  return mm + ':' + ss;
}
function drawScoreboard() {
  var bx = CX - 260, by = 8, bw = 520, bh = 54;
  rect(bx, by, bw, bh, 'rgba(8,12,28,0.88)');
  rect(bx, by, bw, 3, '#f5c542');
  rect(bx, by + bh - 3, bw, 3, '#f5c542');
  rect(bx + 8, by + 10, 92, 34, TEAMS.LAN.shirt);
  txt('LAN', bx + 54, by + 33, 20, '#ffffff', 'center');
  rect(bx + bw - 100, by + 10, 92, 34, TEAMS[G.oppKey].shirt);
  txt(TEAMS[G.oppKey].short, bx + bw - 54, by + 33, 20, '#ffffff', 'center');
  txt(G.score[0] + ' - ' + G.score[1], CX, by + 35, 26, '#ffffff', 'center');
  txt(clockText(), CX, by + 52, 13, '#f5c542', 'center');
  txt((G.half === 1 ? '1ST HALF' : '2ND HALF'), bx + 118, by + 24, 12, '#8fa3c8', 'left');
  txt(CUP[G.cupRound].stage, bx + bw - 118, by + 24, 12, '#8fa3c8', 'right');
  // formation pill — the active shape, always visible during play
  var f = FORMATIONS[G.formation];
  var pw = 250, px = CX - pw / 2, py = by + bh + 6;
  rect(px, py, pw, 26, 'rgba(8,12,28,0.88)');
  ctx.strokeStyle = '#f5c542'; ctx.lineWidth = 2;
  ctx.strokeRect(px + 1, py + 1, pw - 2, 24);
  txt(G.formation + ' · ' + f.name.toUpperCase(), CX, py + 18, 14, '#f5c542', 'center');
  txt('1-4 switch', px + pw + 10, py + 18, 11, '#8fa3c8', 'left');
}
function drawRadar() {
  var rx = W - 178, ry = H - 118, rw = 164, rh = 104;
  rect(rx, ry, rw, rh, 'rgba(8,12,28,0.82)');
  ctx.strokeStyle = '#8fa3c8'; ctx.lineWidth = 1;
  ctx.strokeRect(rx + 6, ry + 6, rw - 12, rh - 12);
  ctx.beginPath(); ctx.moveTo(rx + rw / 2, ry + 6); ctx.lineTo(rx + rw / 2, ry + rh - 6); ctx.stroke();
  txt('RADAR', rx + 8, ry + 16, 9, '#8fa3c8', 'left');
  var sx = (rw - 12) / P.w, sy = (rh - 12) / P.h;
  for (var i = 0; i < players.length; i++) {
    var p = players[i];
    var dx = rx + 6 + (p.x - P.x) * sx, dy = ry + 6 + (p.y - P.y) * sy;
    rect(dx - 2, dy - 2, 4, 4, p.team === 0 ? '#5b8cff' : TEAMS[p.key].shirt === '#e2481f' ? '#ff7a4d' : '#ff5ad0');
  }
  var bx2 = rx + 6 + (ball.x - P.x) * sx, by2 = ry + 6 + (ball.y - P.y) * sy;
  rect(bx2 - 3, by2 - 3, 6, 6, '#ffffff');
}
function drawBanner() {
  if (G.bannerT <= 0 || !G.banner) return;
  var a = clamp(G.bannerT, 0, 1);
  ctx.globalAlpha = a;
  var bw = 720, bx = CX - bw / 2, by = 250;
  rect(bx, by, bw, 84, 'rgba(8,12,28,0.92)');
  rect(bx, by, bw, 4, '#f5c542');
  rect(bx, by + 80, bw, 4, '#f5c542');
  txt(G.banner, CX, by + 48, 40, '#ffffff', 'center');
  if (G.sub) txt(G.sub, CX, by + 74, 15, '#f5c542', 'center');
  ctx.globalAlpha = 1;
}
function drawMsg() {
  if (G.msgT <= 0 || !G.msg) return;
  ctx.globalAlpha = clamp(G.msgT, 0, 1);
  txt(G.msg, CX, 130, 16, '#ffffff', 'center');
  ctx.globalAlpha = 1;
}
function drawPowerBar() {
  if (!G.charging || G.screen !== 'play') return;
  var p = players[G.active];
  var bw = 120, bx = p.x - bw / 2, by = p.y - 46;
  rect(bx - 2, by - 2, bw + 4, 12, 'rgba(8,12,28,0.9)');
  var col = G.charge < 0.4 ? '#8fd14f' : (G.charge < 0.75 ? '#f5c542' : '#e2481f');
  rect(bx, by, bw * G.charge, 8, col);
  txt('POWER', bx + bw / 2, by - 6, 10, '#ffffff', 'center');
  var bw2 = 260, bx2 = CX - bw2 / 2, by2 = H - 44;
  rect(bx2 - 2, by2 - 2, bw2 + 4, 14, 'rgba(8,12,28,0.9)');
  rect(bx2, by2, bw2 * G.charge, 10, col);
  txt('SHOT POWER — release to shoot', CX, by2 - 8, 11, '#ffffff', 'center');
}
function drawShotCue() {
  if (G.shotArrow <= 0 || !ball.shot) return;
  var a = clamp(G.shotArrow, 0, 1);
  var shooter = ball.shooter;
  if (!shooter) return;
  var goalX = shooter.team === 0 ? P.x + P.w : P.x;
  ctx.globalAlpha = a;
  ctx.strokeStyle = '#ff4d4d'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(ball.x, ball.y - 24); ctx.lineTo(goalX + (shooter.team === 0 ? -30 : 30), CY); ctx.stroke();
  var pulse = 1 + Math.sin(G.t * 12) * 0.15;
  txt('SHOT!', goalX + (shooter.team === 0 ? -70 : 70), CY - 90, Math.round(26 * pulse), '#ff4d4d', 'center');
  ctx.globalAlpha = 1;
  if (G.shotFlash > 0) {
    ctx.fillStyle = 'rgba(255,77,77,' + (G.shotFlash * 0.25).toFixed(2) + ')';
    ctx.fillRect(goalX - 30, GOAL.top - 20, 60, GOAL.bot - GOAL.top + 40);
  }
}

// ---------------- screen renderers ----------------
function drawTitle() {
  drawPitch();
  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);
  drawBall();
  rect(0, 150, W, 300, 'rgba(5,8,20,0.82)');
  rect(0, 150, W, 4, '#f5c542');
  rect(0, 446, W, 4, '#f5c542');
  txt('STARFALL CUP', CX, 250, 84, '#f5c542', 'center');
  txt('Lantern Rovers\u2019 Road to the Final', CX, 300, 26, '#ffffff', 'center');
  txt('8v8 PIXEL CUP SOCCER  ·  QUARTER-FINAL vs EMBER BOOTS', CX, 340, 16, '#8fa3c8', 'center');
  if (Math.floor(G.t * 2) % 2 === 0) txt('PRESS ENTER TO PLAY', CX, 410, 22, '#ffffff', 'center');
  txt('WASD move  ·  SPACE pass  ·  SHIFT+SPACE through ball  ·  K / CLICK shoot  ·  E tackle  ·  1-4 formation', CX, 660, 13, '#8fa3c8', 'center');
}
function drawPrematch() {
  drawPitch();
  rect(0, 0, W, H, 'rgba(5,8,20,0.55)');
  txt('PRE-MATCH — ' + CUP[G.cupRound].stage, CX, 60, 30, '#f5c542', 'center');
  txt(TEAMS.LAN.name + '  vs  ' + TEAMS[G.oppKey].name, CX, 96, 20, '#ffffff', 'center');
  txt('1 · CHOOSE YOUR FORMATION  (keys 1-4 or A/B/C/D)', 150, 150, 16, '#ffffff', 'left');
  for (var i = 0; i < 4; i++) {
    var key = FORM_KEYS[i];
    var f = FORMATIONS[key];
    var bx = 150 + i * 250, by = 168, bw = 230, bh = 82;
    var sel = G.formation === key;
    rect(bx, by, bw, bh, sel ? '#f5c542' : 'rgba(8,12,28,0.92)');
    if (sel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2); }
    txt(key + ' · ' + f.name, bx + 14, by + 30, 17, sel ? '#20242c' : '#ffffff', 'left');
    txt(f.desc, bx + 14, by + 56, 12, sel ? '#20242c' : '#8fa3c8', 'left');
    txt(key === 'C' ? 'through balls +30%' : (key === 'A' ? 'deep block' : (key === 'B' ? 'high press' : 'counter')), bx + 14, by + 74, 11, sel ? '#20242c' : '#8fa3c8', 'left');
  }
  txt('2 · CHOOSE YOUR OPPONENT  (or keep the cup draw)', 150, 288, 16, '#ffffff', 'left');
  var opps = ['EMB', 'NOR', 'AUR'];
  for (var j = 0; j < 3; j++) {
    var tk = opps[j];
    var ox = 150 + j * 250, oy = 306, ow = 230, oh = 64;
    var osel = G.oppKey === tk;
    rect(ox, oy, ow, oh, osel ? TEAMS[tk].shirt : 'rgba(8,12,28,0.92)');
    if (osel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.strokeRect(ox + 1, oy + 1, ow - 2, oh - 2); }
    txt(TEAMS[tk].name, ox + 14, oy + 28, 16, '#ffffff', 'left');
    txt('rating ' + TEAMS[tk].rating + '/4', ox + 14, oy + 50, 12, '#e8e8e8', 'left');
  }
  txt('3 · LINEUPS', 150, 410, 16, '#ffffff', 'left');
  drawLineup(150, 424, 0);
  drawLineup(680, 424, 1);
  if (Math.floor(G.t * 2) % 2 === 0) txt('PRESS ENTER — WALK OUT TO THE PITCH', CX, 690, 18, '#f5c542', 'center');
}
function drawLineup(x, y, team) {
  var tk = team === 0 ? 'LAN' : G.oppKey;
  rect(x, y, 450, 220, 'rgba(8,12,28,0.9)');
  rect(x, y, 450, 4, TEAMS[tk].shirt);
  txt(TEAMS[tk].name.toUpperCase() + '  —  ' + G.formation + ' ' + FORMATIONS[G.formation].name.toUpperCase(), x + 12, y + 26, 13, '#ffffff', 'left');
  for (var i = 0; i < 8; i++) {
    var p = players[team * 8 + i];
    var ly = y + 52 + i * 20;
    rect(x + 12, ly - 12, 16, 16, p.idx === 0 ? '#f5e642' : TEAMS[tk].shirt);
    txt(String(p.num), x + 20, ly, 11, p.idx === 0 ? '#20242c' : '#ffffff', 'center');
    txt(p.name, x + 38, ly, 13, '#e8e8e8', 'left');
    txt(p.role, x + 240, ly, 12, '#8fa3c8', 'left');
  }
}
function drawEntrance() {
  drawPitch();
  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);
  drawRef(CX, CY - 40);
  drawBanner();
  txt('THE TEAMS WALK OUT', CX, 690, 15, '#8fa3c8', 'center');
}
function drawRef(x, y) {
  drawShadow(x, y, 12, 0);
  rect(x - 8, y - 8, 16, 15, '#20242c');
  rect(x - 8, y - 8, 16, 3, '#ffffff');
  rect(x - 6, y - 20, 12, 12, '#e8b98a');
  rect(x - 6, y - 20, 12, 4, '#20242c');
  rect(x - 11, y - 6, 3, 10, '#e8b98a');
  rect(x + 8, y - 6, 3, 10, '#e8b98a');
}
function drawCoin() {
  drawPitch();
  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);
  drawRef(CX, CY - 40);
  var cy = CY - 120 - G.coinY;
  var sq = Math.abs(Math.cos(G.coinSpin)) * 10 + 2;
  rect(CX - sq, cy - 10, sq * 2, 20, '#f5c542');
  ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 2;
  ctx.strokeRect(CX - sq, cy - 10, sq * 2, 20);
  txt('COIN TOSS', CX, CY - 160, 18, '#ffffff', 'center');
  drawBanner();
}
function drawKickoff() {
  drawPitch();
  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);
  drawBall();
  drawScoreboard();
  drawBanner();
}
function drawPlay() {
  drawPitch();
  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);
  drawBall();
  drawScoreboard();
  drawRadar();
  drawShotCue();
  drawPowerBar();
  drawBanner();
  drawMsg();
  // through-ball hint in formation C
  if (G.formation === 'C') txt('NORTH WING: SHIFT+SPACE = through ball +30%', 110, 700, 12, '#f5c542', 'left');
  if (G.paused) {
    rect(0, 0, W, H, 'rgba(5,8,20,0.6)');
    txt('PAUSED', CX, 360, 48, '#ffffff', 'center');
    txt('P to resume  ·  R to restart', CX, 400, 16, '#8fa3c8', 'center');
  }
}
function drawGoal() {
  drawPitch();
  var frame = G.replay.length ? G.replay[Math.floor((G.replayT / 4.2) * (G.replay.length - 1))] : null;
  if (frame) {
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      var sp = frame.ps[i];
      var ox = p.x, oy = p.y, od = p.dive;
      p.x = sp[0]; p.y = sp[1]; p.dive = sp[2];
      drawPlayer(p);
      p.x = ox; p.y = oy; p.dive = od;
    }
    var obx = ball.x, oby = ball.y, obz = ball.z;
    ball.x = frame.bx; ball.y = frame.by; ball.z = frame.bz;
    drawBall();
    ball.x = obx; ball.y = oby; ball.z = obz;
  } else {
    for (var j = 0; j < players.length; j++) drawPlayer(players[j]);
    drawBall();
  }
  // confetti
  for (var c = 0; c < 60; c++) {
    var cx = (c * 97 + G.replayT * 120) % 1280;
    var cy = (c * 53 + G.replayT * 200) % 720;
    rect(cx, cy, 5, 5, pick2(c));
  }
  drawScoreboard();
  rect(CX - 200, 120, 400, 40, 'rgba(8,12,28,0.9)');
  rect(CX - 200, 120, 400, 3, '#f5c542');
  txt('REPLAY', CX, 148, 22, '#f5c542', 'center');
  var prog = clamp(G.replayT / 4.2, 0, 1);
  rect(CX - 200, 164, 400 * prog, 6, '#f5c542');
  drawBanner();
  if (G.goalScorer) txt(G.goalScorer.name + ' scores for ' + (G.goalTeam === 0 ? TEAMS.LAN.name : TEAMS[G.oppKey].name), CX, 690, 16, '#ffffff', 'center');
}
function pick2(i) { var cols = ['#f5c542', '#e2481f', '#54e0ff', '#8fd14f', '#ff8fb2']; return cols[i % 5]; }
function drawHalftime() {
  drawPitch();
  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);
  drawScoreboard();
  drawBanner();
  if (G.htStep >= 2) {
    rect(CX - 320, 420, 640, 90, 'rgba(8,12,28,0.92)');
    rect(CX - 320, 420, 640, 4, '#f5c542');
    txt('SECOND HALF — teams switch ends', CX, 458, 18, '#ffffff', 'center');
    if (Math.floor(G.t * 2) % 2 === 0) txt('PRESS ENTER', CX, 490, 16, '#f5c542', 'center');
  }
}
function drawPenalty() {
  drawPitch();
  var gk = gkOf(oppTeam(penShooterTeam()));
  var p = G.pen;
  var gx = P.x + P.w - 14;
  var gy = CY + (p && p.gkDive ? p.gkDive * 0.5 : 0);
  drawShadow(gx, CY, 14, 0);
  rect(gx - 8, CY - 20, 16, 28, '#f5e642');
  rect(gx - 6, CY - 32, 12, 12, '#e8b98a');
  drawBall();
  drawScoreboard();
  var bx = CX - 300, by = 120;
  rect(bx, by, 600, 150, 'rgba(8,12,28,0.92)');
  rect(bx, by, 600, 4, '#f5c542');
  txt('PENALTY SHOOTOUT', CX, by + 34, 26, '#ffffff', 'center');
  txt('LAN ' + p.score[0] + ' - ' + p.score[1] + ' ' + TEAMS[G.oppKey].short + '   ·   Round ' + p.round, CX, by + 62, 16, '#f5c542', 'center');
  if (p.sub === 'aim') txt(penShooterTeam() === 0 ? 'Your kick — aim with the MOUSE, click to set power' : TEAMS[G.oppKey].name + ' to kick…', CX, by + 96, 15, '#ffffff', 'center');
  else if (p.sub === 'power') txt('Click again to shoot — power: ' + Math.round(p.power * 100) + '%', CX, by + 96, 15, '#ffffff', 'center');
  else if (p.sub === 'flight') txt('...', CX, by + 96, 15, '#ffffff', 'center');
  else if (p.sub === 'result') txt(p.result, CX, by + 96, 18, '#f5c542', 'center');
  if (p.sub === 'power') {
    var bw = 300, bx2 = CX - bw / 2, by2 = by + 112;
    rect(bx2 - 2, by2 - 2, bw + 4, 14, 'rgba(8,12,28,0.9)');
    var col = p.power < 0.4 ? '#8fd14f' : (p.power < 0.75 ? '#f5c542' : '#e2481f');
    rect(bx2, by2, bw * p.power, 10, col);
  }
  txt('Defending: move the keeper with A / D, SPACE to dive', CX, by + 138, 12, '#8fa3c8', 'center');
  drawBanner();
}
function drawFulltime() {
  drawPitch();
  for (var i = 0; i < players.length; i++) drawPlayer(players[i]);
  drawRef(CX, CY - 40);
  drawScoreboard();
  var bx = CX - 330, by = 150;
  rect(bx, by, 660, 300, 'rgba(8,12,28,0.94)');
  rect(bx, by, 660, 4, '#f5c542');
  rect(bx, by + 296, 660, 4, '#f5c542');
  var headline = G.cupWon ? 'CHAMPIONS! LANTERN ROVERS LIFT THE STARFALL CUP' : (G.won ? 'ROVERS WIN IT — ON TO THE NEXT ROUND' : (G.score[0] === G.score[1] ? 'FULL-TIME — DRAW' : 'ROVERS ARE OUT OF THE CUP'));
  txt('FULL-TIME', CX, by + 44, 34, '#f5c542', 'center');
  txt(headline, CX, by + 76, 16, '#ffffff', 'center');
  txt(scoreLine(), CX, by + 116, 30, '#ffffff', 'center');
  txt('MATCH REPORT', CX, by + 152, 13, '#8fa3c8', 'center');
  var rows = [
    ['Shots', G.shots[0], G.shots[1]],
    ['Saves', G.saves[0], G.saves[1]],
    ['Possession', G.possession[0] + '%', G.possession[1] + '%'],
    ['Fouls', G.fouls[0], G.fouls[1]]
  ];
  for (var r = 0; r < rows.length; r++) {
    var ry = by + 182 + r * 24;
    txt(rows[r][0], CX, ry, 14, '#8fa3c8', 'center');
    txt(String(rows[r][1]), CX - 120, ry, 14, '#ffffff', 'center');
    txt(String(rows[r][2]), CX + 120, ry, 14, '#ffffff', 'center');
  }
  if (G.ftStep >= 2) {
    var next = G.cupWon ? 'PRESS ENTER — BACK TO TITLE' : (G.won ? 'PRESS ENTER — NEXT CUP ROUND' : 'PRESS ENTER — TRY AGAIN');
    if (Math.floor(G.t * 2) % 2 === 0) txt(next, CX, by + 280, 15, '#f5c542', 'center');
  }
  txt('Both teams shake hands at midfield', CX, 690, 13, '#8fa3c8', 'center');
}
function render() {
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (G.shake > 0) ctx.translate(rr(-4, 4) * G.shake, rr(-4, 4) * G.shake);
  if (G.screen === 'title') drawTitle();
  else if (G.screen === 'prematch') drawPrematch();
  else if (G.screen === 'entrance') drawEntrance();
  else if (G.screen === 'coin') drawCoin();
  else if (G.screen === 'kickoff') drawKickoff();
  else if (G.screen === 'play') drawPlay();
  else if (G.screen === 'goal') drawGoal();
  else if (G.screen === 'halftime') drawHalftime();
  else if (G.screen === 'penalty') drawPenalty();
  else if (G.screen === 'fulltime') drawFulltime();
  ctx.restore();
}

// ---------------- shot staging (deterministic screenshots) ----------------
function stageShot(mode) {
  rng = mulberry32(1000 + shotSeed);
  buildTeams();
  if (mode === 'start') {
    // kick-off: teams lined up at midfield, KICK OFF banner
    placeKickoff(0);
    G.score = [0, 0]; G.half = 1; G.matchMin = 0; G.matchSec = 0;
    go('kickoff');
    setBanner('KICK OFF', TEAMS.LAN.name + ' to start', 999);
  } else if (mode === 'play') {
    // through ball, Formation C — ball in flight to the winger
    G.formation = 'C'; applyFormation();
    placeKickoff(0);
    G.score = [2, 1]; G.half = 2; G.matchMin = 67; G.matchSec = 24;
    var winger = players[6];
    winger.x = P.x + P.w * 0.72; winger.y = P.y + 60; winger.moving = true; winger.run = 1.2;
    var carrier = players[4];
    carrier.x = CX - 120; carrier.y = CY + 40;
    ball.x = CX + 60; ball.y = CY - 90; ball.vx = 7; ball.vy = -4; ball.owner = null; ball.passTarget = winger;
    ball.trail = [[520, 404], [546, 385], [571, 367], [597, 348], [623, 330], [649, 311], [674, 293], [700, 274]];
    G.active = 4;
    go('play');
    setMsg('THROUGH BALL! North Wing!', 999);
  } else if (mode === 'save') {
    // diving save: keeper mid-dive, shot arrow, SHOT! cue
    G.formation = 'B'; applyFormation();
    placeKickoff(0);
    G.score = [2, 1]; G.half = 2; G.matchMin = 78; G.matchSec = 41;
    var shooter = players[7];
    shooter.x = P.x + P.w - 260; shooter.y = CY - 30; shooter.kickFlash = 0.2;
    ball.x = P.x + P.w - 180; ball.y = CY - 20; ball.vx = 9; ball.vy = 1.5; ball.owner = null;
    ball.shot = true; ball.shooter = shooter;
    ball.trail = [[P.x + P.w - 320, CY - 40], [P.x + P.w - 270, CY - 32], [P.x + P.w - 220, CY - 26]];
    var gk = gkOf(1);
    gk.x = P.x + P.w - 20; gk.y = CY - 6; gk.dive = 1; gk.diveT = 0.4; gk.diveDir = -1; gk.diveY = CY - 46; gk.diveReach = 0.8;
    G.shotArrow = 999; G.shotFlash = 0.4;
    go('play');
    setMsg('EMB keeper dives for it!', 999);
  } else if (mode === 'end') {
    // full-time: handshake line + result + match report
    G.score = [3, 2]; G.half = 2; G.matchMin = 90; G.matchSec = 0;
    G.shots = [11, 8]; G.saves = [3, 2]; G.possession = [54, 46]; G.fouls = [2, 3];
    G.won = true;
    placeKickoff(0);
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      p.x = p.team === 0 ? CX - 60 : CX + 60;
      p.y = 480 + ((p.idx % 4) * 30);
    }
    go('fulltime'); G.ftStep = 2;
  }
}

// ---------------- main loop ----------------
var lastT = 0;
function frame(ts) {
  var dt = Math.min(0.05, (ts - lastT) / 1000 || 0.016);
  lastT = ts;
  if (!shotMode) update(dt);
  else {
    // staged shots: frozen scene, only the clock of the dive anim moves
    G.t += dt;
    if (G.screen === 'goal') G.replayT += dt;
  }
  render();
  if (!window.__shotReady) {
    window.__shotPaints = (window.__shotPaints || 0) + 1;
    if (window.__shotPaints >= 2) window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}
buildTeams();
placeKickoff(0);
if (shotMode) stageShot(shotMode);
window.__starfall = {
  G: G, players: players, ball: ball,
  version: 'starfall-cup-1',
  debugGoal: function (team) {
    ball.owner = null;
    ball.x = team === 0 ? P.x + P.w - 300 : P.x + 300;
    ball.y = CY;
    ball.vx = team === 0 ? 10 : -10; ball.vy = 0; ball.z = 0;
    ball.shot = true; ball.shooter = players[team * 8 + 7];
    if (G.screen !== 'play') { go('play'); }
  },
  debugDive: function () {
    var gk = gkOf(1);
    ball.owner = null;
    ball.x = P.x + P.w - 300; ball.y = CY; ball.vx = 9; ball.vy = 0; ball.z = 0;
    ball.shot = true; ball.shooter = players[7];
    keeperDive(gk, 0, 0.7);
    if (G.screen !== 'play') go('play');
  }
};
requestAnimationFrame(frame);
