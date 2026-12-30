import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { setupCanvas } from '../../../common/canvas.js';
import { newGame, update, score, W, H, CLOUD } from './game.js';

const KEY = 'cloud-stairs-best-v1';
const $ = (id) => document.getElementById(id);
const canvas = $('board'), ctx = setupCanvas(canvas, W, H);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

let game = newGame();
let best = readBest(KEY), record = best; // record: 이 판을 시작할 때의 최고 기록
const touches = new Map();               // 누르고 있는 손가락마다의 쪽 -1, 1. 마지막에 누른 쪽으로 간다

const keep = () => { best = saveBest(KEY, Math.max(best, score(game))); };
const menu = createMenu({
  start() {
    game = newGame();
    touches.clear();
    record = best = Math.max(best, readBest(KEY));
  },
  pause() { touches.clear(); keep(); return `${score(game)}m`; },
});
// 두 엄지를 번갈아 쓰므로 한 손가락만 따르는 drag 대신 직접 듣는다. 판 밖의 빈 곳도 누를 수 있다
const stage = $('stage');
const side = (e) => { const r = stage.getBoundingClientRect(); touches.set(e.pointerId, e.clientX < r.left + r.width / 2 ? -1 : 1); };
stage.addEventListener('pointerdown', (e) => {
  if (!menu.playing || e.button !== 0) return;
  stage.setPointerCapture(e.pointerId);
  side(e);
});
stage.addEventListener('pointermove', (e) => { if (touches.has(e.pointerId)) side(e); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(type, (e) => touches.delete(e.pointerId));

function input() {
  const { keys } = menu, x = (keys.has('ArrowRight') || keys.has('KeyD')) - (keys.has('ArrowLeft') || keys.has('KeyA'));
  return x || ([...touches.values()].at(-1) ?? 0);
}

// ── 그리기. 높이 y를 화면 좌표로 ──
const up = (y) => H - (y - game.bottom);
const PUFFS = [[-22, 2, 13], [-8, -5, 17], [10, -3, 15], [24, 3, 11]];
const TINT = { still: ['#ffffff', '#c9dcf2'], sway: ['#dff6ff', '#8fc7e8'], once: ['#fff1f6', '#e6a9c2'], spring: ['#fff6cf', '#eec24f'] };
function cloud(c) {
  const y = up(c.y), [top, bottom] = TINT[c.kind], fill = ctx.createLinearGradient(0, y - 18, 0, y + 18);
  fill.addColorStop(0, top);
  fill.addColorStop(1, bottom);
  for (const x of [c.x, c.x - W, c.x + W]) { // 옆으로 걸친 구름은 양쪽에 그린다
    if (x < -CLOUD - 10 || x > W + CLOUD + 10) continue;
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (const [dx, dy, r] of PUFFS) { ctx.moveTo(x + dx + r, y + dy + 9); ctx.arc(x + dx, y + dy + 9, r, 0, Math.PI * 2); }
    ctx.fill();
    // 색 없이도 알아보는 무늬: 움직임 ↔, 한 번 점선, 스프링 ∧
    ctx.strokeStyle = 'rgba(40,60,90,0.6)';
    ctx.lineWidth = 2;
    ctx.setLineDash(c.kind === 'once' ? [4, 4] : []);
    ctx.beginPath();
    if (c.kind === 'once') { ctx.moveTo(x - 24, y + 9); ctx.lineTo(x + 24, y + 9); }
    if (c.kind === 'sway') { ctx.moveTo(x - 7, y + 4); ctx.lineTo(x - 13, y + 9); ctx.lineTo(x - 7, y + 14); ctx.moveTo(x + 7, y + 4); ctx.lineTo(x + 13, y + 9); ctx.lineTo(x + 7, y + 14); }
    if (c.kind === 'spring') { ctx.moveTo(x - 9, y + 13); ctx.lineTo(x, y + 4); ctx.lineTo(x + 9, y + 13); }
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
function hero(x) { // 목도리를 두른 새
  const y = up(game.y), fast = calm.matches ? 0 : Math.max(-1, Math.min(1, game.vy / 800));
  ctx.save();
  ctx.translate(x, y - 17);
  ctx.scale(game.face * (1 - fast * 0.08), 1 + fast * 0.12);
  ctx.fillStyle = '#e8574a';
  ctx.beginPath(); ctx.moveTo(-8, 3); ctx.lineTo(-26, 2 + fast * 9); ctx.lineTo(-22, 9 + fast * 9); ctx.lineTo(-6, 9); ctx.fill();
  ctx.fillStyle = '#2f4a78';
  ctx.beginPath(); ctx.ellipse(0, 0, 14, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f7f3ea';
  ctx.beginPath(); ctx.ellipse(4, 4, 8, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8574a'; ctx.fillRect(-11, 1, 22, 5);
  ctx.fillStyle = '#ffb33c';
  ctx.beginPath(); ctx.moveTo(12, -7); ctx.lineTo(21, -3); ctx.lineTo(12, 0); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(6, -7, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(7.5, -7, 2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function draw() {
  const night = Math.min(1, game.bottom / 9000); // 오를수록 어두워진다
  const sky = ctx.createLinearGradient(0, 0, 0, H), mix = (a, b) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * night))})`;
  sky.addColorStop(0, mix([64, 134, 205], [12, 14, 48]));
  sky.addColorStop(1, mix([190, 226, 245], [70, 60, 120]));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = `rgba(255,255,255,${night * 0.8})`;
  for (let i = 0; i < 40; i++) ctx.fillRect((i * 97) % W, (i * 173 + game.bottom * 0.1) % H, 2, 2);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; // 천천히 흐르는 먼 구름
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse((i * 131) % W, (i * 210 + game.bottom * 0.3) % (H + 120) - 60, 90, 26, 0, 0, Math.PI * 2); ctx.fill(); }
  for (const c of game.clouds) if (!c.gone) cloud(c);
  for (const x of [game.x - W, game.x, game.x + W]) hero(x);
  $('hud').textContent = `${score(game)}m · 최고 ${Math.max(best, score(game))}m`;
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) {
    update(game, dt, input());
    if (game.over) {
      keep();
      menu.end('떨어졌어요', `${score(game) > record ? '새 기록! ' : ''}${score(game)}m · 최고 ${best}m`);
    }
  }
  draw();
}
requestAnimationFrame(loop);
