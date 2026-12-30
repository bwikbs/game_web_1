import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { setupCanvas } from '../../../common/canvas.js';
import { drag } from '../../../common/input.js';
import { newGame, update, launch, W, H, BALL, PADDLE, LIVES, LEVELS, BW, BH } from './game.js';

const KEY = 'brick-breaker-best-v1';
const $ = (id) => document.getElementById(id);
const canvas = $('board'), ctx = setupCanvas(canvas, W, H);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

let game = newGame();
let best = readBest(KEY), record = best; // record: 이 판을 시작할 때의 최고 기록
let to = null, grab = 0;                 // 끌어서 보낼 자리(끌지 않으면 null), 끌기 시작할 때의 받침대
let ended = 0, glow = 0, trail = [], shards = [];

const keep = () => { best = saveBest(KEY, Math.max(best, game.score)); };
const menu = createMenu({
  start() {
    game = newGame();
    to = null;
    ended = glow = 0;
    trail = [];
    shards = [];
    record = best = Math.max(best, readBest(KEY));
  },
  pause() { to = null; keep(); return `${game.level + 1}단계 · 점수 ${game.score} · 최고 ${best}`; },
  key(code, repeat) { if (!repeat && (code === 'Space' || code === 'ArrowUp')) launch(game); },
});
drag(canvas, menu, {
  down() { grab = game.paddle; },
  move(p, from) { to = grab + (p.x - from.x) * 1.2; },
  up(p, from) {
    to = null;
    if (Math.hypot(p.x - from.x, p.y - from.y) < 12) launch(game);
  },
  cancel() { to = null; },
}, [W, H]);

function input() {
  if (to !== null) return { to };
  const { keys } = menu;
  return { x: (keys.has('ArrowRight') || keys.has('KeyD')) - (keys.has('ArrowLeft') || keys.has('KeyA')) };
}

// ── 그리기 ──
const ROWS = ['#ff6b5e', '#ff9f45', '#ffd34d', '#7bd66a', '#4fb8f0', '#9a7df0', '#f07dc4'];
const gradient = (x0, y0, x1, y1, ...colors) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
  return g;
};
const NIGHT = gradient(0, 0, 0, H, '#1c2444', '#0c0f1c');
const METAL = gradient(0, PADDLE.y, 0, PADDLE.y + PADDLE.h, '#f2f5fa', '#aab3c5', '#5f6980');
const LIT = gradient(0, PADDLE.y, 0, PADDLE.y + PADDLE.h, '#ffffff', '#fff0d0', '#c9b48a');

function brick(b) {
  const x = b.x + 1, y = b.y + 1, w = BW - 2, h = BH - 2;
  ctx.fillStyle = ROWS[b.row];
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(x + 2, y + 1, w - 4, 2);
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x + 2, y + h - 3, w - 4, 2);
  if (b.full < 2) return;
  ctx.fillStyle = '#c4ccd8'; ctx.fillRect(x, y + 6, w, 8); // 두 번 맞아야 깨지는 강철 띠
  ctx.fillStyle = '#4b5568';
  ctx.beginPath();
  for (const dx of [6, w - 6]) { ctx.moveTo(x + dx + 2, y + 10); ctx.arc(x + dx, y + 10, 2, 0, Math.PI * 2); }
  ctx.fill();
  if (b.hits > 1) return;
  ctx.strokeStyle = '#1a1a24'; // 금
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + 18, y); ctx.lineTo(x + 24, y + 7); ctx.lineTo(x + 18, y + 12); ctx.lineTo(x + 25, y + h);
  ctx.moveTo(x + 24, y + 7); ctx.lineTo(x + 33, y + 11);
  ctx.stroke();
}
function draw() {
  ctx.fillStyle = NIGHT;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.03)'; // 옅은 빗금
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let x = -H; x < W; x += 40) { ctx.moveTo(x, H); ctx.lineTo(x + H, 0); }
  ctx.stroke();

  for (const b of game.bricks) brick(b);
  for (const s of shards) {
    ctx.globalAlpha = Math.min(1, s.left * 3);
    ctx.fillStyle = s.color;
    ctx.fillRect(s.x - 3, s.y - 2, 6, 4);
  }
  ctx.globalAlpha = 1;

  const left = game.paddle - PADDLE.w / 2;
  ctx.fillStyle = glow > 0 ? LIT : METAL;
  ctx.beginPath(); ctx.roundRect(left, PADDLE.y, PADDLE.w, PADDLE.h, 7); ctx.fill();
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.roundRect(left, PADDLE.y, 14, PADDLE.h, 7);
  ctx.roundRect(left + PADDLE.w - 14, PADDLE.y, 14, PADDLE.h, 7);
  ctx.fill();

  const { x, y } = game.ball;
  trail.forEach((p, i) => {
    ctx.fillStyle = `rgba(190,215,255,${0.04 * (i + 1)})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, BALL * (0.4 + i * 0.07), 0, Math.PI * 2); ctx.fill();
  });
  const shine = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, BALL);
  shine.addColorStop(0, '#ffffff');
  shine.addColorStop(1, '#b9c6dc');
  ctx.fillStyle = shine;
  ctx.beginPath(); ctx.arc(x, y, BALL, 0, Math.PI * 2); ctx.fill();
  if (game.held) {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Space 또는 탭', Math.max(75, Math.min(W - 75, game.paddle)), PADDLE.y - 32);
  }
  $('hud').textContent = `${game.level + 1}/${LEVELS.length}단계 · 점수 ${game.score} · ${'●'.repeat(game.lives)}${'○'.repeat(LIVES - game.lives)} · 최고 ${Math.max(best, game.score)}`;
}

function effects(before, dt) {
  if (game.event === 'paddle') glow = 0.1;
  glow -= dt;
  if (calm.matches) return;
  for (const b of before) { // 사라진 벽돌
    if (game.bricks.includes(b)) continue;
    for (let k = 0; k < 8; k++) shards.push({ x: b.x + Math.random() * BW, y: b.y + Math.random() * BH, vx: (Math.random() - 0.5) * 220, vy: -Math.random() * 140, color: ROWS[b.row], left: 0.7 });
  }
  shards = shards.slice(-200);
  for (const s of shards) { s.vy += 700 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.left -= dt; }
  shards = shards.filter((s) => s.left > 0);
  trail = game.held ? [] : [...trail, { x: game.ball.x, y: game.ball.y }].slice(-8);
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) {
    const before = game.bricks, short = Math.min(dt, 0.05);
    update(game, dt, input());
    effects(before, short);
    if (game.over && (ended += short) > 0.6) {
      keep();
      menu.end(game.won ? '모든 벽돌을 부쉈어요' : '공을 모두 잃었어요', `${game.score > record ? '새 기록! ' : ''}점수 ${game.score} · 최고 ${best}`);
    }
  }
  draw();
}
requestAnimationFrame(loop);
