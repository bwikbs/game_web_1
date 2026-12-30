import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { setupCanvas } from '../../../common/canvas.js';
import { drag } from '../../../common/input.js';
import { newGame, update, shift, rotate, hardDrop, ghost, spots, level, COLS, ROWS, DROP, POP } from './game.js';

const KEY = 'twin-drops-best-v1';
const W = 360, H = 520, CELL = 40, LEFT = 12, TOP = 20, SIDE = 306; // SIDE: 오른쪽 칸의 가운데
const $ = (id) => document.getElementById(id);
const canvas = $('board'), ctx = setupCanvas(canvas, W, H);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

let game = newGame();
let best = readBest(KEY), record = best; // record: 이 판을 시작할 때의 최고 기록
let pulling = false;                     // 아래로 끌고 있다
let ended = 0, sparks = [], shout = { chain: 0, left: 0 };

const keep = () => { best = saveBest(KEY, Math.max(best, game.score)); };
const menu = createMenu({
  start() {
    game = newGame();
    pulling = false;
    ended = 0;
    sparks = [];
    shout = { chain: 0, left: 0 };
    record = best = Math.max(best, readBest(KEY));
  },
  pause() { pulling = false; keep(); return `점수 ${game.score} · 최고 ${best}`; },
  key(code, repeat) {
    if (code === 'ArrowLeft') shift(game, -1);
    if (code === 'ArrowRight') shift(game, 1);
    if (repeat) return;
    if (code === 'ArrowUp' || code === 'KeyX') rotate(game, 1);
    if (code === 'KeyZ') rotate(game, -1);
    if (code === 'Space') hardDrop(game);
  },
});

let anchor = 0, pressedAt = 0, still = true; // 마지막으로 옮긴 자리, 누른 때, 거의 안 움직였는가
drag(canvas, menu, {
  down(p) { anchor = p.x; pressedAt = performance.now(); still = true; },
  move(p, from) {
    if (Math.hypot(p.x - from.x, p.y - from.y) >= 12) still = false;
    for (; Math.abs(p.x - anchor) >= CELL; anchor += Math.sign(p.x - anchor) * CELL) shift(game, Math.sign(p.x - anchor));
    pulling = p.y - from.y >= 30;
  },
  up(p, from) {
    pulling = false;
    if (p.y - from.y >= 90 && performance.now() - pressedAt < 250) hardDrop(game);
    else if (still) rotate(game, 1);
  },
  cancel() { pulling = false; },
}, [W, H]);

// ── 그리기 ──
const COLORS = ['', '#ff6b6b', '#4fb3ff', '#7ddc6b', '#ffd24a'], DARK = ['', '#b52f45', '#1f68b8', '#358a35', '#c07a10'];
const SHINE = COLORS.map((color, i) => { // 방울의 가운데가 원점인 그라데이션
  if (!i) return null;
  const g = ctx.createRadialGradient(-6, -7, 2, 0, 0, 19);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.3, color);
  g.addColorStop(1, DARK[i]);
  return g;
});
const cx = (x) => LEFT + x * CELL + CELL / 2, cy = (y) => TOP + (y - 1) * CELL + CELL / 2;
const circle = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); };

function mark(color, y, r) { // 색 없이도 알아보는 무늬: ● ▲ ■ ★
  ctx.beginPath();
  if (color === 1) ctx.arc(0, y, r * 0.8, 0, Math.PI * 2);
  if (color === 2) { ctx.moveTo(0, y - r); ctx.lineTo(r, y + r * 0.75); ctx.lineTo(-r, y + r * 0.75); }
  if (color === 3) ctx.rect(-r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
  if (color === 4) for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? r * 0.5 : r * 1.15;
    ctx.lineTo(Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.strokeStyle = 'rgba(20,10,40,0.6)'; // 금색과 연두색 위에서도 보이게
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fill();
}
function drop(x, y, color, size = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.fillStyle = SHINE[color];
  circle(0, 0, 18);
  ctx.fill();
  mark(color, 8, 6);
  for (const dx of [-6, 6]) {
    ctx.fillStyle = '#fff'; circle(dx, -4, 4); ctx.fill();
    ctx.fillStyle = '#1a1030'; circle(dx, -3.5, 2.2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  circle(-9, -11, 2.4);
  ctx.fill();
  ctx.restore();
}
function shadow(x, y, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = 0.6;
  ctx.strokeStyle = COLORS[color];
  ctx.lineWidth = 2;
  circle(0, 0, 16);
  ctx.stroke();
  ctx.globalAlpha = 0.35;
  mark(color, 0, 6);
  ctx.restore();
}

function board() {
  ctx.fillStyle = '#120d26';
  ctx.fillRect(LEFT, TOP, COLS * CELL, (ROWS - 1) * CELL);
  ctx.save();
  ctx.beginPath();
  ctx.rect(LEFT, TOP, COLS * CELL, (ROWS - 1) * CELL); // 0번 줄은 보이지 않는다
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 1; x < COLS; x++) { ctx.moveTo(LEFT + x * CELL, TOP); ctx.lineTo(LEFT + x * CELL, H - TOP); }
  for (let y = 1; y < ROWS - 1; y++) { ctx.moveTo(LEFT, TOP + y * CELL); ctx.lineTo(LEFT + COLS * CELL, TOP + y * CELL); }
  ctx.stroke();

  for (const [x, y, c] of ghost(game)) shadow(cx(x), cy(y), c);

  const { cells } = game, popping = new Set(game.pops);
  const from = new Map(game.phase === 'drop' ? game.falls.map((f) => [f.to * COLS + f.x, f.from]) : []);
  const resting = (i) => cells[i] && !from.has(i) && !popping.has(i);
  ctx.globalAlpha = 0.6; // 같은 색끼리 잇는 다리
  for (let i = COLS; i < cells.length; i++) {
    if (!resting(i)) continue;
    const x = i % COLS, y = Math.floor(i / COLS);
    ctx.fillStyle = COLORS[cells[i]];
    if (x < COLS - 1 && cells[i + 1] === cells[i] && resting(i + 1)) ctx.fillRect(cx(x), cy(y) - 10, CELL, 20);
    if (y < ROWS - 1 && cells[i + COLS] === cells[i] && resting(i + COLS)) ctx.fillRect(cx(x) - 10, cy(y), 20, CELL);
  }
  ctx.globalAlpha = 1;
  const t = Math.min(1, 1 - game.wait / DROP), p = Math.min(1, 1 - game.wait / POP);
  cells.forEach((c, i) => {
    if (!c) return;
    const y = Math.floor(i / COLS), start = from.get(i) ?? y;
    const size = !popping.has(i) ? 1 : p < 0.4 ? 1 + p * 0.5 : (1 - p) * 2; // 커졌다가 사라진다
    drop(cx(i % COLS), cy(start + (y - start) * t * t), c, size);
  });
  if (game.piece) for (const [x, y, c] of spots(game.piece)) drop(cx(x), cy(y), c);
  for (const s of sparks) {
    ctx.globalAlpha = Math.min(1, s.left * 3);
    ctx.fillStyle = COLORS[s.color];
    circle(s.x, s.y, 3);
    ctx.fill();
  }
  ctx.restore();
}

function draw() {
  ctx.fillStyle = '#2a2050';
  ctx.fillRect(0, 0, W, H);
  board();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('다음', SIDE, 42);
  ctx.fillStyle = '#120d26';
  ctx.beginPath();
  ctx.roundRect(SIDE - 32, 54, 64, 96, 10);
  ctx.fill();
  drop(SIDE, 82, game.next[1]); // 나올 때와 같이 둘째 방울이 위다
  drop(SIDE, 122, game.next[0]);
  if (shout.left > 0) {
    ctx.fillStyle = '#ff9ecb';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(`${shout.chain}연쇄!`, SIDE, 200);
  }
  $('hud').textContent = `점수 ${game.score} · 단계 ${level(game)} · 최고 ${Math.max(best, game.score)}`;
}

function burst() { // 막 터지기 시작했다
  if (game.chain > 1) shout = { chain: game.chain, left: 1.2 };
  if (calm.matches) return;
  for (const i of game.pops) for (let k = 0; k < 5; k++) {
    const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 120;
    sparks.push({ x: cx(i % COLS), y: cy(Math.floor(i / COLS)), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, color: game.cells[i], left: 0.6 });
  }
  sparks = sparks.slice(-200);
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) {
    const { phase } = game, short = Math.min(dt, 0.05);
    update(game, dt, pulling || menu.keys.has('ArrowDown'));
    if (game.phase === 'pop' && phase !== 'pop') burst();
    shout.left -= short;
    for (const s of sparks) { s.vy += 500 * short; s.x += s.vx * short; s.y += s.vy * short; s.left -= short; }
    sparks = sparks.filter((s) => s.left > 0);
    if (game.over && (ended += short) > 0.9) {
      keep();
      menu.end('방울이 가득 찼어요', `${game.score > record ? '새 기록! ' : ''}점수 ${game.score} · 최고 ${best}`);
    }
  }
  draw();
}
requestAnimationFrame(loop);
