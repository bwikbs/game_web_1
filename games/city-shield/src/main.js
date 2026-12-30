import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { setupCanvas } from '../../../common/canvas.js';
import { seeded } from '../../../common/random.js';
import { newGame, update, fire, radius, W, H, GROUND, CITY_X, BASE } from './game.js';

const KEY = 'city-shield-best-v1';
const AIM_SPEED = 420;
const $ = (id) => document.getElementById(id);
const canvas = $('board'), ctx = setupCanvas(canvas, W, H);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

let game = newGame();
let best = readBest(KEY), record = best; // record: 이 판을 시작할 때의 최고 기록
let aim = { x: 240, y: 300 };
let ended = 0, clock = 0;

const keep = () => { best = saveBest(KEY, Math.max(best, game.score)); };
const menu = createMenu({
  start() {
    game = newGame();
    aim = { x: 240, y: 300 };
    ended = 0;
    record = best = Math.max(best, readBest(KEY));
  },
  pause() { keep(); return `물결 ${game.wave} · 점수 ${game.score} · 최고 ${best}`; },
  key(code, repeat) { if (code === 'Space' && !repeat) fire(game, aim.x, aim.y); },
});
function point(x, y) { aim = { x: Math.max(0, Math.min(W, x)), y: Math.max(0, Math.min(GROUND - 40, y)) }; }
// drag는 첫 손가락만 따른다. 두 엄지로 번갈아 눌러도 모두 쏘게 직접 듣는다
canvas.addEventListener('pointerdown', (e) => {
  if (!menu.playing || e.button !== 0) return;
  const r = canvas.getBoundingClientRect();
  point((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H);
  fire(game, aim.x, aim.y);
});

function steer(dt) {
  const { keys } = menu, on = (a, b) => keys.has(a) || keys.has(b);
  const x = on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA'), y = on('ArrowDown', 'KeyS') - on('ArrowUp', 'KeyW');
  const move = AIM_SPEED * Math.min(dt, 0.1) / (Math.hypot(x, y) || 1);
  point(aim.x + x * move, aim.y + y * move);
}

// ── 그리기 ──
const random = seeded(11);
const sky = document.createElement('canvas');
{ // 바뀌지 않는 하늘과 땅은 한 번만 그린다
  const c = setupCanvas(sky, W, H), night = c.createLinearGradient(0, 0, 0, GROUND);
  night.addColorStop(0, '#070a1c');
  night.addColorStop(1, '#2a1f4d');
  c.fillStyle = night;
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) {
    c.fillStyle = `rgba(255,255,255,${0.25 + random() * 0.6})`;
    c.beginPath(); c.arc(random() * W, random() * (GROUND - 80), 0.5 + random(), 0, Math.PI * 2); c.fill();
  }
  const glow = c.createLinearGradient(0, GROUND - 90, 0, GROUND); // 지평선 불빛
  glow.addColorStop(0, 'rgba(255,150,90,0)');
  glow.addColorStop(1, 'rgba(255,150,90,0.35)');
  c.fillStyle = glow;
  c.fillRect(0, GROUND - 90, W, 90);
  c.fillStyle = '#161226';
  c.fillRect(0, GROUND, W, H - GROUND);
  c.fillStyle = '#4a3a6b';
  c.fillRect(0, GROUND, W, 2);
}
// 도시마다 건물 넷: 높이와 불 켜진 창
const TOWERS = CITY_X.map(() => Array.from({ length: 4 }, () => ({ h: 18 + random() * 26, lit: Array.from({ length: 10 }, () => random() < 0.65) })));

function city(x, i) {
  if (!game.cities[i]) { // 잔해와 연기
    ctx.fillStyle = '#5a5468';
    ctx.beginPath();
    for (const [dx, dy] of [[-22, 0], [-17, -7], [-10, -3], [-4, -11], [3, -4], [9, -8], [15, -3], [22, 0]]) ctx.lineTo(x + dx, GROUND + dy);
    ctx.fill();
    for (let k = 0; k < 3; k++) {
      const t = ((calm.matches ? 0 : clock * 0.35) + k / 3 + i * 0.17) % 1;
      ctx.fillStyle = `rgba(170,165,185,${0.3 * (1 - t)})`;
      ctx.beginPath(); ctx.arc(x + Math.sin(t * 5 + k) * 5, GROUND - 8 - t * 42, 4 + t * 8, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  TOWERS[i].forEach(({ h, lit }, k) => {
    const left = x - 22 + k * 11;
    ctx.fillStyle = k % 2 ? '#4d5f92' : '#3d4d7d';
    ctx.fillRect(left, GROUND - h, 10.5, h);
    ctx.fillStyle = '#ffe08a';
    lit.forEach((on, n) => {
      const y = GROUND - h + 4 + Math.floor(n / 2) * 7;
      if (on && y < GROUND - 5) ctx.fillRect(left + 2 + (n % 2) * 4, y, 2.5, 3.5);
    });
  });
}
function turret() {
  const a = Math.atan2(aim.y - BASE.y, aim.x - BASE.x);
  ctx.strokeStyle = '#cfe9f5';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(BASE.x, BASE.y); ctx.lineTo(BASE.x + Math.cos(a) * 24, BASE.y + Math.sin(a) * 24); ctx.stroke();
  ctx.fillStyle = '#6f8fb5';
  ctx.beginPath(); ctx.arc(BASE.x, GROUND, 20, Math.PI, 0); ctx.fill();
  text(`탄 ${game.ammo}`, BASE.x, GROUND + 25, 17);
}
function text(value, x, y, size) {
  ctx.font = `bold ${size}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.fillText(value, x, y);
}
function meteor(m) {
  const fade = ctx.createLinearGradient(m.x0, -10, m.x, m.y);
  fade.addColorStop(0, 'rgba(255,120,80,0)');
  fade.addColorStop(1, 'rgba(255,180,120,0.9)');
  ctx.strokeStyle = fade;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(m.x0, -10); ctx.lineTo(m.x, m.y); ctx.stroke();
  ctx.fillStyle = '#ff9a5a';
  ctx.beginPath(); ctx.arc(m.x, m.y, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff6e0';
  ctx.beginPath(); ctx.arc(m.x, m.y, 3, 0, Math.PI * 2); ctx.fill();
}
function blast(b) {
  const r = radius(b);
  if (r < 0.5) return;
  const fill = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
  fill.addColorStop(0, '#ffffff');
  fill.addColorStop(0.55, '#ffd27a');
  fill.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill();
  if (b.harmless) return;
  ctx.strokeStyle = 'rgba(255,225,170,0.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.stroke();
}
function draw() {
  ctx.drawImage(sky, 0, 0, W, H);
  for (const m of game.meteors) meteor(m);
  CITY_X.forEach(city);
  ctx.strokeStyle = '#8fdcff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const s of game.shots) {
    ctx.moveTo(BASE.x, BASE.y); ctx.lineTo(s.x, s.y);
    ctx.moveTo(s.to.x - 4, s.to.y - 4); ctx.lineTo(s.to.x + 4, s.to.y + 4);
    ctx.moveTo(s.to.x + 4, s.to.y - 4); ctx.lineTo(s.to.x - 4, s.to.y + 4);
  }
  ctx.stroke();
  turret();
  for (const b of game.blasts) blast(b);

  ctx.strokeStyle = game.ammo ? '#7fe3ff' : '#ff6b6b'; // 조준점
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(aim.x, aim.y, 11, 0, Math.PI * 2);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(aim.x + dx * 5, aim.y + dy * 5); ctx.lineTo(aim.x + dx * 16, aim.y + dy * 16); }
  ctx.stroke();

  if (game.pause) text(`도시 ${game.bonus.cities / 100} × 100 · 남은 탄 ${game.bonus.ammo / 5} × 5`, W / 2, 220, 24);
  else if (game.time < 1.2) text(`${game.wave}번째 물결`, W / 2, 220, 30);
  $('hud').textContent = `물결 ${game.wave} · 점수 ${game.score} · 탄 ${game.ammo} · 최고 ${Math.max(best, game.score)}`;
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) {
    const short = Math.min(dt, 0.05);
    steer(dt);
    update(game, dt);
    clock += short;
    if (game.over && (ended += short) > 0.9) {
      keep();
      menu.end('도시가 모두 무너졌어요', `${game.score > record ? '새 기록! ' : ''}물결 ${game.wave} · 점수 ${game.score} · 최고 ${best}`);
    }
  }
  draw();
}
requestAnimationFrame(loop);
