import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { setupCanvas } from '../../../common/canvas.js';
import { swipe } from '../../../common/input.js';
import { newGame, update, turn, score, interval, N, DIRS } from './game.js';

const KEY = 'garden-worm-best-v1';
const CELL = 30, SIZE = N * CELL;
const WASD = { KeyW: 'ArrowUp', KeyA: 'ArrowLeft', KeyS: 'ArrowDown', KeyD: 'ArrowRight' };
const $ = (id) => document.getElementById(id);
const ctx = setupCanvas($('board'), SIZE, SIZE);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

let game = newGame();
let best = readBest(KEY), record = best; // record: 이 판을 시작할 때의 최고 기록
let tail = game.body.at(-1);             // 꼬리가 마지막으로 떠난 칸. 먹은 직후에는 지금 꼬리와 같다
let ended = 0, clock = 0;

const keep = () => { best = saveBest(KEY, Math.max(best, score(game))); };
const menu = createMenu({
  start() {
    game = newGame();
    tail = game.body.at(-1);
    ended = 0;
    record = best = Math.max(best, readBest(KEY));
  },
  pause() { keep(); return `열매 ${score(game)} · 최고 ${best}`; },
  key(code) { turn(game, WASD[code] ?? code); },
});
swipe($('stage'), menu, (dir) => turn(game, dir), { step: 22 });

// ── 그리기 ──
const at = (i) => [(i % N) * CELL + CELL / 2, Math.floor(i / N) * CELL + CELL / 2];
const between = (a, b, t) => { const [ax, ay] = at(a), [bx, by] = at(b); return [ax + (bx - ax) * t, ay + (by - ay) * t]; };
const dot = (x, y, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };

function lawn() {
  ctx.fillStyle = '#8ecb5c';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = '#83c052';
  for (let i = 1; i < N * N; i += 2) ctx.fillRect((i % N) * CELL, Math.floor(i / N) * CELL, CELL, CELL); // N이 홀수라 체크무늬가 된다
}
function berry() {
  const [x, y] = at(game.fruit), s = calm.matches ? 1 : 1 + Math.sin(clock * 4) * 0.07;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#d92b3a';
  ctx.strokeStyle = '#7d1220';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 12);
  ctx.bezierCurveTo(-14, 3, -12, -8, 0, -6);
  ctx.bezierCurveTo(12, -8, 14, 3, 0, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffe9a0';
  for (const [dx, dy] of [[-5, -1], [0, 1], [5, -1], [-3, 5], [3, 5]]) ctx.fillRect(dx - 0.75, dy - 1, 1.5, 2);
  ctx.fillStyle = '#1f7a35';
  ctx.beginPath();
  ctx.moveTo(-8, -7); ctx.lineTo(-3, -8); ctx.lineTo(0, -13); ctx.lineTo(3, -8); ctx.lineTo(8, -7); ctx.lineTo(0, -3);
  ctx.fill();
  ctx.restore();
}
function worm() {
  const { body } = game, t = calm.matches || game.over ? 1 : Math.min(1, game.wait / interval(body.length));
  const head = between(body[1], body[0], t);
  const line = [head, ...body.slice(1).map(at), between(tail, body.at(-1), t)];
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [width, color] of [[26, '#9c4238'], [22, '#f08a7a']]) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (const [x, y] of line) ctx.lineTo(x, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,225,215,0.55)'; // 마디의 줄무늬
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 1; i < body.length; i++) {
    const [x, y] = at(body[i]), flat = Math.abs(body[i - 1] - body[i]) === 1; // 가로로 이어졌다
    ctx.moveTo(x - (flat ? 0 : 7), y - (flat ? 7 : 0));
    ctx.lineTo(x + (flat ? 0 : 7), y + (flat ? 7 : 0));
  }
  ctx.stroke();

  const [x, y] = head, [dx, dy] = DIRS[game.dir];
  dot(x, y, 14, '#9c4238');
  dot(x, y, 12, '#f59a8b');
  for (const side of [-6, 6]) {
    const ex = x + dx * 4 - dy * side, ey = y + dy * 4 + dx * side;
    dot(ex, ey, 4, '#fff');
    dot(ex + dx * 1.5, ey + dy * 1.5, 2.2, '#2a1512');
  }
}
function draw() {
  lawn();
  if (game.fruit >= 0) berry();
  worm();
  $('hud').textContent = `열매 ${score(game)} · 최고 ${Math.max(best, score(game))}`;
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) {
    const old = game.body.at(-1), short = Math.min(dt, 0.05);
    if (update(game, dt)) tail = old;
    clock += short;
    if (game.over && (ended += short) > 0.6) {
      keep();
      menu.end(game.won ? '정원을 가득 채웠어요!' : '부딪혔어요', `${score(game) > record ? '새 기록! ' : ''}열매 ${score(game)} · 최고 ${best}`);
    }
  }
  draw();
}
requestAnimationFrame(loop);
