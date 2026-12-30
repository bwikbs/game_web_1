import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { setupCanvas } from '../../../common/canvas.js';
import { drag } from '../../../common/input.js';
import { newGame, nextFoe, fire, update, aim, cannon, height, W, H, R, BLAST, ANGLE, POWER } from './game.js';

const KEY = 'hill-cannon-best-v1';
const $ = (id) => document.getElementById(id);
const canvas = $('board'), ctx = setupCanvas(canvas, W, H);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const TAU = Math.PI * 2, FONT = '"Segoe UI", "Malgun Gothic", sans-serif';

let game = newGame();
let best = readBest(KEY), record = best; // record: 이 판을 시작할 때의 최고 기록
let angle = 50, power = 60;
let pulled = null;           // 당기기 전의 { angle, power }. 취소하면 되돌린다
let foeAngle = 50, think = 0, plan = null; // 상대의 포신, 생각한 시간, { from, angle, power }
let next = false;            // 다음 상대로 넘어가는 메뉴가 열려 있다
let ended = 0, clock = 0, smoke = [];

const ready = () => game.turn === 0 && !game.shell && !game.blast && !game.over && !game.won;
const nudge = (code, amount) => {
  if (code === 'ArrowLeft') angle = Math.min(ANGLE.max, angle + amount);
  if (code === 'ArrowRight') angle = Math.max(ANGLE.min, angle - amount);
  if (code === 'ArrowDown') power = Math.max(POWER.min, power - amount);
  if (code === 'ArrowUp') power = Math.min(POWER.max, power + amount);
};

const menu = createMenu({
  start() {
    if (next) nextFoe(game);
    else {
      game = newGame();
      record = best = readBest(KEY);
    }
    next = false;
    pulled = plan = null;
    ended = think = 0;
    foeAngle = 50;
    smoke = [];
  },
  pause() {
    best = saveBest(KEY, game.wins);
    return `이긴 상대 ${game.wins} · 내 체력 ${game.hp[0]} · 상대 체력 ${game.hp[1]}`;
  },
  key(code, repeat) {
    if (!ready() || pulled || repeat) return;
    if (code === 'Space') fire(game, angle, power);
    else nudge(code, 0.5); // 톡 누르면 조금만
  },
});

// 새총: 끈 반대쪽으로 나간다
const length = (p, from) => Math.hypot(from.x - p.x, from.y - p.y);
function cancel() {
  if (pulled) ({ angle, power } = pulled);
  pulled = null;
}
drag(canvas, menu, {
  down() { pulled = ready() ? { angle, power } : null; },
  move(p, from) {
    if (!pulled) return;
    if (length(p, from) < 12) { ({ angle, power } = pulled); return; }
    const degrees = Math.atan2(p.y - from.y, from.x - p.x) * 180 / Math.PI;
    angle = clamp(degrees < -90 ? 180 : degrees, ANGLE.min, ANGLE.max); // 왼쪽 아래를 가리키면 가장 세운 것으로 본다
    power = clamp(length(p, from) / 1.6, POWER.min, POWER.max);
  },
  up(p, from) {
    if (!pulled) return;
    if (length(p, from) < 12) { cancel(); return; }
    pulled = null;
    fire(game, angle, power);
  },
  cancel,
}, [W, H]);

// 상대: 0.8초 생각하고, 0.4초 포신을 돌리고, 쏜다
function foe(dt) {
  if (game.turn !== 1 || game.shell || game.blast || game.over || game.won) { think = 0; plan = null; return; }
  think += dt;
  if (think < 0.8) return;
  plan ??= { from: foeAngle, ...aim(game) };
  const t = Math.min(1, (think - 0.8) / 0.4);
  foeAngle = plan.from + (plan.angle - plan.from) * t;
  if (t === 1) fire(game, plan.angle, plan.power);
}

// ── 그리기 ──
function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
function text(words, x, y, size, color, align = 'center') {
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(10,16,30,0.85)';
  ctx.lineWidth = 4;
  ctx.strokeText(words, x, y);
  ctx.fillStyle = color;
  ctx.fillText(words, x, y);
}

function scenery() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#3a4a80');
  sky.addColorStop(0.45, '#c4708a');
  sky.addColorStop(0.8, '#ffc27a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,236,190,0.85)';
  circle(470, 210, 26); ctx.fill();
  for (const [base, size, stretch, color] of [[230, 34, 70, '#8a6590'], [268, 26, 43, '#5f527f']]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, base - size * Math.sin(x / stretch + size) - size * 0.4 * Math.sin(x / stretch * 2.7));
    ctx.lineTo(W, H);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  const drift = calm.matches ? 0 : clock * 5;
  for (let i = 0; i < 4; i++) {
    const x = (i * 190 + drift) % (W + 160) - 80, y = 92 + (i * 37) % 60;
    ctx.beginPath();
    for (const [dx, dy, r] of [[-24, 4, 14], [0, -4, 20], [24, 3, 15]]) { ctx.moveTo(x + dx + r, y + dy); ctx.arc(x + dx, y + dy, r, 0, TAU); }
    ctx.fill();
  }
}

function top(down = 0) { // 땅의 윗선. 2px마다
  ctx.beginPath();
  for (let x = 0; x <= W; x += 2) ctx.lineTo(x, height(game, x) + down);
}
function ground() {
  const soil = ctx.createLinearGradient(0, 180, 0, H);
  soil.addColorStop(0, '#8a5a38');
  soil.addColorStop(1, '#3f281c');
  ctx.fillStyle = soil;
  top();
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  for (let i = 0; i < 90; i++) {
    const x = (i * 97) % W, y = 200 + (i * 61) % 196;
    if (y > height(game, x) + 14) { circle(x, y, 1.5 + i % 3); ctx.fill(); }
  }
  ctx.strokeStyle = '#6fa84f'; // 땅 안쪽으로 6px 잔디
  ctx.lineWidth = 6;
  top(3);
  ctx.stroke();
}

function tank(who, degrees) {
  const { x, y } = cannon(game, who), broken = game.hp[who] === 0;
  const [body, dark] = broken ? ['#5a5a5a', '#333'] : who ? ['#e0524a', '#8c2a26'] : ['#4a90e8', '#224d8c'];
  ctx.save();
  ctx.translate(x, y);
  if (who) ctx.scale(-1, 1);
  ctx.save();
  ctx.rotate(-(broken ? -20 : degrees) * Math.PI / 180);
  ctx.fillStyle = dark;
  ctx.fillRect(-6, -4.5, 26, 9);
  ctx.fillStyle = body;
  ctx.fillRect(-4, -3, 22, 4);
  if (who) { // 상대는 줄무늬
    ctx.fillStyle = '#ffd9d5';
    for (const at of [3, 9, 15]) ctx.fillRect(at, -4.5, 2.5, 9);
  }
  ctx.restore();
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(0, 2, 9, Math.PI, 0); ctx.fill();
  if (!who) { // 사람은 별
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 2 : 4.5; ctx.lineTo(Math.cos(a) * r, -2 + Math.sin(a) * r); }
    ctx.fill();
  }
  for (const at of [-6, 6]) {
    ctx.fillStyle = '#22252e';
    circle(at, 5, 6); ctx.fill();
    ctx.fillStyle = '#a7adba';
    circle(at, 5, 2.2); ctx.fill();
  }
  ctx.restore();
  // 이름과 체력. 포신보다 위에
  const bar = 64, center = clamp(x, 56, W - 56), left = center - bar / 2, up = y - 40;
  text(`${who ? '상대' : '나'} ${game.hp[who]}`, center, up - 18, 26, '#fff');
  ctx.fillStyle = 'rgba(10,16,30,0.85)';
  ctx.fillRect(left - 2, up - 2, bar + 4, 10);
  ctx.fillStyle = who ? '#ff7a70' : '#6ab0ff';
  ctx.fillRect(left, up, bar * game.hp[who] / 100, 6);
}

// 포신 끝에서 0.35초만큼 (속력과 중력은 game.js와 같다). 바람은 읽는 사람의 몫이라 넣지 않는다
function guide() {
  const a = angle * Math.PI / 180, { x, y } = cannon(game, 0), v = power * 4;
  ctx.fillStyle = '#fff';
  for (let i = 1; i <= 7; i++) {
    const t = i * 0.05;
    ctx.globalAlpha = 1 - i * 0.1;
    circle(x + Math.cos(a) * (R + 12 + v * t), y - Math.sin(a) * (R + 12 + v * t) + 100 * t * t, 2.5); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function boom({ x, y, hurt, age }) {
  const t = Math.min(1, age / 0.25), fade = clamp(1 - (age - 0.25) / 0.5, 0, 1);
  ctx.globalAlpha = fade;
  const fireball = ctx.createRadialGradient(x, y, 0, x, y, BLAST);
  fireball.addColorStop(0, '#fff3b8');
  fireball.addColorStop(0.5, '#ff9a3c');
  fireball.addColorStop(1, '#c43c1c');
  ctx.fillStyle = fireball;
  circle(x, y, BLAST * t); ctx.fill();
  ctx.fillStyle = '#6b4329';
  if (!calm.matches) for (let i = 0; i < 12; i++) { // 흙 파편
    const a = Math.PI * (1.1 + 0.8 * i / 11), v = 90 + (i * 53) % 80;
    circle(x + Math.cos(a) * v * age, y + Math.sin(a) * v * age + 100 * age * age, 2 + i % 3); ctx.fill();
  }
  ctx.globalAlpha = 1;
  hurt.forEach((n, who) => {
    if (!n) return;
    const c = cannon(game, who);
    text(`-${n}`, clamp(c.x, 30, W - 30), c.y - 90 - (calm.matches ? 0 : 20 * age), 26, '#ffe27a');
  });
}

function wind() {
  const strength = Math.round(Math.abs(game.wind) * 10), dir = Math.sign(game.wind), x = W / 2, y = 54;
  text(`바람 ${strength}`, x, 20, 26, '#fff');
  if (!strength) return;
  const reach = 14 + strength * 5;
  ctx.lineCap = 'round';
  for (const [color, thick] of [['rgba(10,16,30,0.85)', 9], ['#ffe27a', 4]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(x - dir * reach, y); ctx.lineTo(x + dir * reach, y);
    ctx.moveTo(x + dir * (reach - 9), y - 8); ctx.lineTo(x + dir * reach, y); ctx.lineTo(x + dir * (reach - 9), y + 8);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

function draw() {
  scenery();
  ground();
  if (ready()) guide();
  tank(0, angle);
  tank(1, foeAngle);
  smoke.forEach(([x, y], i) => {
    ctx.fillStyle = `rgba(240,240,240,${0.4 * (i + 1) / smoke.length})`;
    circle(x, y, 2 + 4 * (1 - i / smoke.length)); ctx.fill();
  });
  if (game.shell) {
    const { x, y } = game.shell;
    ctx.fillStyle = '#15171d';
    if (y < 0) { ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x - 8, 20); ctx.lineTo(x + 8, 20); ctx.fill(); } // 화면 위로 나간 포탄의 자리
    else { circle(x, y, 5); ctx.fill(); }
  }
  if (game.blast) boom(game.blast);
  wind();
  if (game.turn === 1 && !game.over && !game.won) text('상대 차례', W / 2, 90, 26, '#ffd2c8');
  $('hud').textContent = `각도 ${Math.round(angle)}° · 세기 ${Math.round(power)} · 이긴 상대 ${game.wins} · 최고 ${Math.max(best, game.wins)}`;
}

function finish() { // 마지막 폭발을 잠깐 보인 뒤 메뉴를 연다
  best = saveBest(KEY, game.wins);
  if (game.won) {
    next = true;
    menu.end(`${game.wins}번째 상대를 이겼어요`, '체력 30을 되찾습니다', '다음 상대');
  } else menu.end('대포가 부서졌어요', `${game.wins > record ? '새 기록! ' : ''}이긴 상대 ${game.wins} · 최고 ${best}`);
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000, shortDt = Math.min(dt, 0.05); // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) {
    clock += shortDt;
    if (ready() && !pulled) for (const code of menu.keys) nudge(code, 25 * shortDt);
    foe(shortDt);
    update(game, dt);
    if (game.shell) {
      smoke.push([game.shell.x, game.shell.y]);
      if (smoke.length > 18) smoke.shift();
    } else smoke = [];
    if ((game.over || game.won) && (ended += shortDt) > 1) finish();
  }
  draw();
}
requestAnimationFrame(loop);
