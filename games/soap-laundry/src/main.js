import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { setupCanvas } from '../../../common/canvas.js';
import { LEVELS } from './levels.js';
import { newGame, update, jump, shoot, W, H, CELL, R, HOLD, WARN } from './game.js';

const KEY = 'soap-laundry-best-v1';
const $ = (id) => document.getElementById(id);
const canvas = $('board'), ctx = setupCanvas(canvas, W, H);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

let game = newGame();
let best = readBest(KEY), record = best; // record: 이 판을 시작할 때의 최고 기록
let from = 1;                            // 다음 판을 시작할 단계
let ended = 0;
const touches = new Map();               // 이동 버튼을 누른 손가락마다의 쪽 -1, 1

const keep = () => { best = saveBest(KEY, Math.max(best, game.score)); };
const release = () => { touches.clear(); game.jump = 0; game.shot = false; };
const menu = createMenu({
  start() {
    game = newGame(undefined, from);
    from = 1;
    ended = 0;
    release();
    record = best = Math.max(best, readBest(KEY));
  },
  pause() { release(); keep(); return `${game.level}단계 · ${game.score}점 · 최고 ${best}점`; },
  key(code, repeat) {
    if (repeat) return;
    if (code === 'ArrowUp' || code === 'KeyW' || code === 'KeyX') jump(game);
    if (code === 'Space' || code === 'KeyZ') shoot(game);
  },
});
// 버튼을 잡은 포인터는 메뉴가 그 버튼에 묶어 두므로, 떼지 않고 반대쪽으로 미끄러진 것은 여기서 읽는다
const pads = $('steer');
const side = (e) => { const r = pads.getBoundingClientRect(); touches.set(e.pointerId, e.clientX < r.left + r.width / 2 ? -1 : 1); };
pads.addEventListener('pointerdown', (e) => { if (menu.playing && e.button === 0 && e.target.closest('button')) side(e); });
pads.addEventListener('pointermove', (e) => { if (touches.has(e.pointerId)) side(e); });
for (const type of ['pointerup', 'pointercancel']) pads.addEventListener(type, (e) => touches.delete(e.pointerId));

const on = (...codes) => codes.some((c) => menu.keys.has(c));
const steer = () => [...touches.values()].at(-1) ?? on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA');

// ── 그리기 ──
const INK = '#22343c';
function shape(c, fill, points, line = INK) { // 꼭짓점을 이은 도형
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.closePath();
  paint(c, fill, line);
}
function oval(c, fill, x, y, rx, ry, line = INK) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); paint(c, fill, line); }
function box(c, fill, x, y, w, h, r, line = INK) { c.beginPath(); c.roundRect(x, y, w, h, r); paint(c, fill, line); }
function paint(c, fill, line) {
  c.fillStyle = fill;
  c.fill();
  if (!line) return;
  c.strokeStyle = line;
  c.lineWidth = 1.5;
  c.stroke();
}
function lines(c, color, width, ...paths) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.beginPath();
  for (const [first, ...rest] of paths) { c.moveTo(...first); for (const p of rest) c.lineTo(...p); }
  c.stroke();
}
function text(value, x, y, size, color = INK) {
  ctx.font = `bold ${size}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

// 단계마다 한 번만 그리는 가게: 벽, 발판, 바구니
const shop = document.createElement('canvas'), back = setupCanvas(shop, W, H);
const BASKET = { x: 446, y: 412 };
let shown = null;
const CLOTHES = ['#f3c6b4', '#bfe0dc', '#f6e3ad', '#d5d0e6'];
function furnish(map) {
  const c = back;
  c.fillStyle = '#f8eed9'; c.fillRect(0, 0, W, H);                                  // 크림색 벽
  c.fillStyle = '#f2e5ca'; for (let x = 0; x < W; x += 60) c.fillRect(x, 0, 30, H); // 옅은 세로 줄무늬
  c.fillStyle = '#d8ebe5'; c.fillRect(0, 270, W, 120);                              // 아래쪽 타일 벽
  const grid = [];
  for (let x = 0; x <= W; x += 20) grid.push([[x, 270], [x, 390]]);
  for (let y = 270; y < 390; y += 20) grid.push([[0, y], [W, y]]);
  lines(c, '#c5ddd6', 1, ...grid);
  map.forEach((line, row) => {
    for (const run of line.matchAll(/=+|~+|M|#+/g)) {
      const x = run.index * CELL, y = row * CELL, w = run[0].length * CELL, kind = run[0][0];
      if (kind === '#') {
        c.fillStyle = '#b5624c'; c.fillRect(x, y, w, H - y);
        lines(c, '#8d4636', 1, ...Array.from({ length: 8 }, (_, i) => [[i * 60 + 30, y + 3], [i * 60 + 30, H]]));
        c.fillStyle = INK; c.fillRect(x, y, w, 3);
      } else if (kind === '=') { // 나무 선반과 까치발
        for (const at of [x + 8, x + w - 8]) lines(c, '#5f7f86', 3, [[at, y + 8], [at, y + 17]]);
        box(c, '#c98750', x + 1, y + 1, w - 2, 9, 3);
        lines(c, '#edb780', 2, [[x + 5, y + 3.5], [x + w - 5, y + 3.5]]);
      } else if (kind === '~') { // 빨랫줄과 널린 천. 천은 옅어서 적과 헷갈리지 않는다
        for (let i = 0; i < w / CELL; i++) box(c, CLOTHES[(i + row) % 4], x + i * CELL + 5, y + 3, 20, i % 2 ? 20 : 15, 2, '#a9b8b3');
        lines(c, '#1f6f7a', 4, [[x + 2, y + 2], [x + w - 2, y + 2]]);
        for (const at of [x + 3, x + w - 3]) oval(c, '#e2725b', at, y + 2, 4, 4);
      } else { // 세탁기 한 대: 너비 한 칸, 높이 두 칸
        box(c, '#eef4f5', x + 1, y + 1, 28, 59, 4);
        oval(c, '#e2725b', x + 8, y + 10, 2.5, 2.5, null);
        lines(c, '#7fa3aa', 2, [[x + 15, y + 10], [x + 24, y + 10]]);
        oval(c, '#8cc7cf', x + 15, y + 34, 10, 10);
        oval(c, '#c9ebee', x + 12, y + 31, 3.5, 3.5, null);
      }
    }
  });
  shape(c, '#e6b566', [[BASKET.x - 18, BASKET.y - 14], [BASKET.x + 18, BASKET.y - 14], [BASKET.x + 13, BASKET.y + 5], [BASKET.x - 13, BASKET.y + 5]]);
}

function hero() { // 세탁소 점원: 산호색 머릿수건, 단발머리, 흰 셔츠, 청록 앞치마, 손에 비눗물 고리
  const h = game.hero;
  if (h.safe && (calm.matches ? false : Math.floor(h.safe * 6) % 2)) return; // 1초에 세 번 깜박인다
  ctx.save();
  ctx.translate(h.x, h.y);
  if (h.safe) ctx.globalAlpha = 0.6;
  ctx.scale(h.face, 1);
  const stride = !h.ground ? 4 : h.run ? Math.sin(h.x / 7) * 5 : 0;
  lines(ctx, '#33475c', 5, [[-2, -11], [-3 - stride, -2]], [[3, -11], [3 + stride, -2]]); // 다리
  lines(ctx, '#7a4a33', 4, [[-4 - stride, -2], [-stride, -2]], [[2 + stride, -2], [6 + stride, -2]]); // 신발
  box(ctx, '#ffffff', -7, -22, 14, 13, 3);      // 셔츠
  box(ctx, '#1f8a8f', -3, -20, 10, 13, 2);      // 앞치마
  oval(ctx, '#3b2a2a', -2, -28, 8, 8, null);    // 머리카락
  oval(ctx, '#f2c19a', 1, -27, 6.5, 7);         // 얼굴
  shape(ctx, '#e2725b', [[-9, -29], [-6, -36], [2, -37], [8, -31]]); // 머릿수건
  shape(ctx, '#e2725b', [[-9, -30], [-15, -33], [-13, -26]]);        // 뒤로 묶은 매듭
  oval(ctx, INK, 4, -27, 1.2, 1.8, null);
  lines(ctx, '#f2c19a', 3.5, [[0, -18], [9, -16]]); // 팔
  lines(ctx, '#7a4a33', 2, [[9, -16], [13, -20]]);  // 고리의 자루
  ctx.strokeStyle = '#1f6f7a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(16, -23, 4.5, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
function eyes(y, gap) { for (const x of [-gap, gap]) { oval(ctx, '#fff', x + 1, y, 2.6, 3); oval(ctx, INK, x + 2, y, 1.1, 1.5, null); } }
const FOES = { // 원점은 발의 가운데, 오른쪽을 본다
  sock(e) { // 발목이 긴 양말. 줄무늬와 앞으로 나온 발
    const hop = e.held || calm.matches ? 0 : Math.abs(Math.sin(e.x / 6)) * 2;
    ctx.translate(0, -hop);
    shape(ctx, '#fff6e6', [[-9, -25], [3, -25], [4, -11], [11, -8], [12, -1], [8, 0], [-8, 0], [-10, -6]]);
    shape(ctx, '#e2725b', [[-9, -25], [3, -25], [3, -21], [-9, -21]]);
    shape(ctx, '#4b8fb0', [[7, -9.5], [11, -8], [12, -1], [8, 0], [6, 0]]);
    lines(ctx, '#4b8fb0', 2.5, [[-8, -7], [3, -7]]);
    eyes(-15, 3);
  },
  peg(e) { // 나무 빨래집게. 벌어진 두 다리와 쇠 용수철
    const low = e.ground && e.wait < 0.35 ? 0.75 : 1; // 뛰기 전에 움츠린다
    ctx.scale(1, low);
    shape(ctx, '#d99a55', [[-8, -25], [-2, -25], [1, -10], [-3, 0], [-9, 0], [-6, -11]]);
    shape(ctx, '#f0b873', [[8, -25], [2, -25], [-1, -10], [3, 0], [9, 0], [6, -11]]);
    lines(ctx, '#5f7f86', 3, [[-6, -11], [6, -11]], [[-5, -8], [5, -8]]);
    eyes(-18, 4);
  },
  lint() { // 연보라 솜털 뭉치. 뾰족뾰족한 둘레와 늘어진 실밥
    shape(ctx, '#c9b6e4', Array.from({ length: 18 }, (_, i) => { const a = i / 18 * Math.PI * 2, r = i % 2 ? 8.5 : 13; return [Math.cos(a) * r, -11 + Math.sin(a) * r]; }), '#6b568f');
    lines(ctx, '#e2725b', 1.5, [[-6, -3], [-9, 3], [-5, 6]]);
    lines(ctx, '#1f8a8f', 1.5, [[5, -3], [6, 4], [10, 5]]);
    lines(ctx, INK, 1.8, [[-5, -13], [-1, -11]], [[3, -11], [7, -13]]); // 졸린 눈
    lines(ctx, INK, 1.5, [[-1, -6], [3, -6]]);
  },
};
function foe(e) {
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.scale(e.dir, 1);
  if (e.safe) ctx.globalAlpha = 0.5; // 막 나온 적은 아직 해치지 않는다
  FOES[e.kind](e);
  ctx.restore();
}
function bubble(b) {
  const warn = b.enemy && b.age > HOLD - WARN;
  const x = b.x + (warn && !calm.matches ? Math.sin(b.age * 40) * 1.5 : 0), r = b.fly && !b.enemy ? R * (1 - b.fly) : R;
  ctx.fillStyle = 'rgba(170,228,236,0.35)';
  ctx.strokeStyle = warn ? '#c2402a' : '#0f6e78';
  ctx.lineWidth = 2.5;
  ctx.setLineDash(warn ? [5, 4] : []); // 곧 나온다는 표시. 색과 모양을 함께 바꾼다
  ctx.beginPath(); ctx.arc(x, b.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(x, b.y, r * 0.68, Math.PI * 1.1, Math.PI * 1.45); ctx.stroke();
}
function laundry(f) { // 터진 자리의 튀는 자국과 바구니로 가는 개어진 빨래
  if (f.age < 0.25) {
    const r = R + f.age * 50;
    lines(ctx, '#0f6e78', 2, ...[0, 1, 2, 3, 4, 5].map((i) => { const a = i * Math.PI / 3; return [[f.x + Math.cos(a) * r, f.y + Math.sin(a) * r], [f.x + Math.cos(a) * (r + 4), f.y + Math.sin(a) * (r + 4)]]; }));
  }
  if (f.points) text(`+${f.points}`, f.x, f.y - 20 - (calm.matches ? 0 : f.age * 20), 18, '#8a2c1b');
  if (!f.kind) return;
  const t = calm.matches ? 0 : f.age * f.age, x = f.x + (BASKET.x - f.x) * t, y = f.y + (BASKET.y - 16 - f.y) * t;
  const color = { sock: '#fff6e6', peg: '#f0b873', lint: '#c9b6e4' }[f.kind];
  box(ctx, color, x - 9, y - 1, 18, 6, 2);
  box(ctx, color, x - 8, y - 7, 16, 6, 2);
}
function banner(value) {
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.beginPath(); ctx.roundRect(W / 2 - 170, 176, 340, 50, 12); ctx.fill();
  text(value, W / 2, 209, 22);
}
function draw() {
  if (shown !== game.map) furnish(shown = game.map);
  ctx.drawImage(shop, 0, 0, W, H);
  for (const e of game.enemies) foe(e);
  if (!game.over || game.won) hero();
  for (const b of game.bubbles) bubble(b);
  for (const f of game.folded) laundry(f);
  if (game.pause) banner(`모두 깨끗! 다음은 ${LEVELS[game.level].name}`);
  else if (!game.over && game.time < 1.5) banner(`${game.level}단계 · ${LEVELS[game.level - 1].name}`);
  $('hud').textContent = `${game.level}단계 · 목숨 ${game.lives} · ${game.score}점 · 최고 ${Math.max(best, game.score)}점`;
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) {
    update(game, dt, steer(), on('Space', 'KeyZ'));
    if (game.over && (ended += Math.min(dt, 0.05)) > 0.9) {
      keep();
      from = game.won ? 1 : game.level;
      const result = `${game.score > record ? '새 기록! ' : ''}${game.score}점 · 최고 ${best}점`;
      if (game.won) menu.end('오늘 빨래 끝!', `여덟 단계를 모두 마쳤어요. ${result}`, '처음부터');
      else menu.end('빨래에 지고 말았어요', `${game.level}단계 · ${result}`, `${game.level}단계부터`);
    }
  }
  draw();
}
requestAnimationFrame(loop);
