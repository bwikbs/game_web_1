import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { setupCanvas } from '../../../common/canvas.js';
import { drag } from '../../../common/input.js';
import { seeded } from '../../../common/random.js';
import { newGame, shoot, update, nextHole, preview, total, HOLES, POWER, BALL, CUP, W, H } from './game.js';

const KEY = 'planet-golf-best-v1';
const $ = (id) => document.getElementById(id);
const canvas = $('board'), ctx = setupCanvas(canvas, W, H);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const TAU = Math.PI * 2;

let game = newGame();
let best = readBest(KEY), record = best; // record: 이 판을 시작할 때의 최고 기록
let angle = 0, power = 50;
let pulled = null;           // 당기기 전의 { angle, power }. 취소하면 되돌린다
let held = 0;                // 방향키를 누르고 있은 시간
let shown = 0;               // 홀의 결과를 보여 준 시간
let clock = 0, trail = [];

const ready = () => !game.flying && !game.over && game.event !== 'cup' && game.event !== 'limit';
const strokes = () => total(game) + (game.over ? 0 : game.strokes);
const status = () => `${game.hole + 1}번 홀 (기준 ${HOLES[game.hole].par}타) · ${game.strokes}타 · 총 ${strokes()}타`;

function face() { // 홀 쪽을 겨눈다
  const [x, y] = HOLES[game.hole].cup;
  angle = Math.atan2(y - game.ball.y, x - game.ball.x);
}
function hit() {
  if (shoot(game, angle, power)) trail = [];
}

const menu = createMenu({
  start() {
    game = newGame();
    record = best = readBest(KEY);
    power = 50;
    pulled = null;
    held = shown = 0;
    trail = [];
    face();
  },
  pause: status,
  key(code, repeat) {
    if (!ready() || pulled || repeat) return;
    if (code === 'Space') hit();
    else nudge(code, 0.5, 1); // 톡 누르면 한 칸
  },
});
face();

function nudge(code, degrees, amount) {
  if (code === 'ArrowLeft') angle -= degrees * Math.PI / 180;
  if (code === 'ArrowRight') angle += degrees * Math.PI / 180;
  if (code === 'ArrowDown') power = Math.max(POWER.min, power - amount);
  if (code === 'ArrowUp') power = Math.min(POWER.max, power + amount);
}
function steer(dt) {
  const codes = [...menu.keys].filter((code) => code.startsWith('Arrow'));
  if (!codes.length || !ready() || pulled) { held = 0; return; }
  held += dt;
  const speed = held < 0.25 ? 0.25 : 1; // 처음에는 천천히 움직여 조금씩 맞출 수 있다
  for (const code of codes) nudge(code, 60 * speed * dt, 45 * speed * dt);
}

// 새총: 끈 반대쪽으로 나간다
const pull = (p, from) => ({ x: from.x - p.x, y: from.y - p.y, length: Math.hypot(from.x - p.x, from.y - p.y) });
function cancel() {
  if (pulled) ({ angle, power } = pulled);
  pulled = null;
}
drag(canvas, menu, {
  down() { pulled = ready() ? { angle, power } : null; },
  move(p, from) {
    if (!pulled) return;
    const { x, y, length } = pull(p, from);
    if (length < 12) { ({ angle, power } = pulled); return; }
    angle = Math.atan2(y, x);
    power = clamp(length / 2.2, POWER.min, POWER.max);
  },
  up(p, from) {
    if (!pulled) return;
    if (pull(p, from).length < 12) { cancel(); return; }
    pulled = null;
    hit();
  },
  cancel,
}, [W, H]);

// ── 그리기 ──
const random = seeded(3);
const STARS = Array.from({ length: 90 }, () => [random() * W, random() * H, 0.5 + random() * 1.2, random() * TAU]);
const MARKS = Array.from({ length: 9 }, () => [random() * 2 - 1, random() * 2 - 1, 0.08 + random() * 0.14]); // 분화구. 행성의 반지름이 1

function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }

function planet([x, y, r], i) {
  const hue = (game.hole * 47 + i * 80 + 15) % 360;
  ctx.strokeStyle = `hsla(${hue},80%,75%,0.22)`;
  ctx.lineWidth = 1.5;
  circle(x, y, r * 1.35); ctx.stroke();
  ctx.strokeStyle = `hsla(${hue},80%,75%,0.12)`;
  circle(x, y, r * 1.75); ctx.stroke();

  ctx.save();
  circle(x, y, r);
  ctx.clip();
  ctx.fillStyle = `hsl(${hue},55%,52%)`;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  if ((game.hole + i) % 2) { // 띠
    ctx.translate(x, y);
    ctx.rotate(-0.35);
    ctx.fillStyle = `hsla(${(hue + 25) % 360},60%,72%,0.5)`;
    for (const [at, thick] of [[-0.62, 0.16], [-0.2, 0.26], [0.3, 0.14], [0.6, 0.2]]) ctx.fillRect(-r * 1.1, at * r, r * 2.2, thick * r);
    ctx.rotate(0.35);
    ctx.translate(-x, -y);
  } else {
    for (const [dx, dy, size] of MARKS) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      circle(x + dx * r, y + dy * r, size * r); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      circle(x + dx * r + size * r * 0.25, y + dy * r + size * r * 0.25, size * r * 0.8); ctx.fill();
    }
  }
  const light = ctx.createRadialGradient(x - r * 0.45, y - r * 0.45, r * 0.05, x - r * 0.2, y - r * 0.2, r * 1.25);
  light.addColorStop(0, 'rgba(255,255,255,0.55)');
  light.addColorStop(0.4, 'rgba(255,255,255,0)');
  light.addColorStop(1, 'rgba(0,0,20,0.75)');
  ctx.fillStyle = light;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

function cup([x, y]) {
  const glow = ctx.createRadialGradient(x, y, CUP * 0.3, x, y, CUP * 2);
  glow.addColorStop(0, 'rgba(178,110,255,0.6)');
  glow.addColorStop(1, 'rgba(178,110,255,0)');
  ctx.fillStyle = glow;
  circle(x, y, CUP * 2); ctx.fill();
  ctx.fillStyle = '#1a0733';
  circle(x, y, CUP); ctx.fill();
  const spin = calm.matches ? 0 : clock * 2;
  ctx.strokeStyle = '#d3a6ff';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x, y, CUP - 1 - i * 4, spin + i * 2, spin + i * 2 + 4);
    ctx.stroke();
  }
  ctx.strokeStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 38); ctx.stroke();
  ctx.fillStyle = '#ff6b6b';
  ctx.beginPath(); ctx.moveTo(x, y - 38); ctx.lineTo(x + 20, y - 31); ctx.lineTo(x, y - 24); ctx.fill();
}

function aim() {
  const { x, y } = game.ball, points = preview(game, angle, power, 1.1);
  ctx.fillStyle = '#ffe07a';
  points.forEach(([px, py], i) => {
    ctx.globalAlpha = 1 - 0.85 * i / points.length;
    circle(px, py, 2.6); ctx.fill();
  });
  ctx.globalAlpha = 1;
  // 세기 막대. 화면 가장자리에서는 공의 왼쪽에
  const left = x > W - 40 ? x - 24 : x + 16, full = 40, height = full * power / POWER.max;
  const top = clamp(y - full / 2, 4, H - full - 4);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(left, top, 8, full);
  ctx.fillStyle = '#ff9d5c';
  ctx.fillRect(left, top + full - height, 8, height);
}

function ball() {
  const { x, y } = game.ball;
  trail.forEach(([tx, ty], i) => {
    ctx.fillStyle = `rgba(190,215,255,${0.45 * (i + 1) / trail.length})`;
    circle(tx, ty, 1 + 3 * i / trail.length); ctx.fill();
  });
  if (x < 0 || x > W || y < 0 || y > H) { // 화면 밖에 있으면 가장자리에 자리를 표시
    ctx.strokeStyle = '#ffe07a';
    ctx.lineWidth = 3;
    circle(clamp(x, 12, W - 12), clamp(y, 12, H - 12), 7); ctx.stroke();
    return;
  }
  const shine = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, BALL);
  shine.addColorStop(0, '#fff');
  shine.addColorStop(1, '#b9c4dd');
  ctx.fillStyle = shine;
  circle(x, y, BALL); ctx.fill();
}

function note() {
  const { par } = HOLES[game.hole];
  if (game.event === 'out') return '밖으로 나가 1타를 더합니다';
  if (game.event === 'limit') return '한 홀은 8타까지입니다';
  if (game.event !== 'cup') return '';
  return game.strokes === 1 ? '홀인원!' : `${game.strokes}타에 넣었어요 (기준 ${par}타)`;
}

function draw() {
  const hole = HOLES[game.hole], sky = ctx.createLinearGradient(0, 0, W, H);
  sky.addColorStop(0, '#14183f');
  sky.addColorStop(0.5, '#1c1440');
  sky.addColorStop(1, '#0a0c22');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  for (const [x, y, r, phase] of STARS) {
    ctx.fillStyle = `rgba(255,255,255,${calm.matches ? 0.6 : 0.55 + 0.3 * Math.sin(clock + phase)})`;
    circle(x, y, r); ctx.fill();
  }
  hole.planets.forEach(planet);
  const [tx, ty] = hole.tee;
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(tx - 9, ty); ctx.lineTo(tx + 9, ty); ctx.moveTo(tx, ty - 9); ctx.lineTo(tx, ty + 9); ctx.stroke();
  cup(hole.cup);
  if (ready()) aim();
  if (game.event !== 'cup') ball();
  const text = note();
  if (text) {
    ctx.font = 'bold 24px "Segoe UI", "Malgun Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // 공이 위쪽에 있으면 아래에 보여 공과 겨눔을 가리지 않는다
    const y = game.ball.y < H / 2 ? H - 28 : 28;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(0, y - 24, W, 48);
    ctx.fillStyle = '#ffe07a';
    ctx.fillText(text, W / 2, y);
  }
  $('hud').textContent = `${status()} · 최고 ${best ? `${best}타` : '-'}`;
}

function finish() {
  const sum = total(game), par = HOLES.reduce((s, h) => s + h.par, 0);
  best = saveBest(KEY, sum, true);
  menu.end('9홀 완주', `${!record || sum < record ? '새 기록! ' : ''}총 ${sum}타 (기준 ${par}타) · 최고 ${best}타`);
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000, shortDt = Math.min(dt, 0.05); // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) {
    clock += shortDt;
    steer(shortDt);
    update(game, dt);
    if (game.flying) {
      trail.push([game.ball.x, game.ball.y]);
      if (trail.length > 24) trail.shift();
    } else trail = [];
    if ((game.event === 'cup' || game.event === 'limit') && (shown += shortDt) > 1.2) {
      shown = 0;
      nextHole(game);
      if (game.over) finish();
      else face();
    }
  }
  draw();
}
requestAnimationFrame(loop);
