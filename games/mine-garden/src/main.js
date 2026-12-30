import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { newGame, open, toggleFlag, flagsLeft, update, record } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const HOLD = 400; // 길게 누르기 (ms)
const keyOf = (level) => `mine-garden-${level}-best-v1`;
const seconds = (n) => `${(n / 10).toFixed(1)}초`;

let game, cells = [], cursor = 0, flagging = false;
let best = 0, before = 0; // 지금의 최고 기록, 이 판을 시작할 때의 최고 기록
let ended = 0;            // 끝난 판을 보여 준 시간
let pressed = null;         // 누른 자리. 여기서 멀어지면 길게 누르기가 아니다
let hold = 0, held = false; // held: 길게 누르기나 우클릭으로 이미 깃발을 꽂아, 뒤따르는 click을 버린다

// ── 판 ──
function build() {
  board.style.setProperty('--n', game.w);
  cells = game.cells.map((_, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', (e) => press(i, e.detail !== 0));
    button.addEventListener('pointerdown', (e) => {
      clearTimeout(hold);
      held = false;
      pressed = e;
      if (e.button === 0) hold = setTimeout(() => { held = true; flag(i); }, HOLD);
    });
    button.addEventListener('pointermove', (e) => { if (pressed && Math.hypot(e.clientX - pressed.clientX, e.clientY - pressed.clientY) > 10) clearTimeout(hold); });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, () => clearTimeout(hold));
    button.addEventListener('contextmenu', () => { // 터치로 길게 눌러도 온다
      clearTimeout(hold);
      if (!held) flag(i);
      held = true;
    });
    return button;
  });
  board.replaceChildren(...cells);
}

function draw() {
  const { w, over, won, hit } = game;
  cells.forEach((button, i) => {
    const c = game.cells[i], x = i % w, y = (i - x) / w;
    const wrong = over && c.flag && !c.mine, shown = over && c.mine;
    button.className = ['cell', (x + y) % 2 ? 'alt' : '', c.open ? 'open' : '', c.open && c.around && !c.mine ? `n${c.around}` : '',
      c.open && !c.around && !c.mine && i % 5 === 0 ? 'flower' : '', i === hit ? 'hit' : '', wrong ? 'wrong' : '', i === cursor ? 'cursor' : ''].filter(Boolean).join(' ');
    button.textContent = shown ? (won ? '🌼' : '💣') : c.flag ? '🚩' : c.open && c.around ? c.around : '';
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${y + 1}행 ${x + 1}열 ${shown ? (won ? '꽃' : '지뢰') : wrong ? '잘못 꽂은 깃발' : c.flag ? '깃발' : !c.open ? '닫힘' : c.around ? `숫자 ${c.around}` : '빈칸'}`;
  });
}
function hud() {
  $('hud').textContent = `🚩 ${flagsLeft(game)} · ${seconds(game.placed ? record(game) : 0)} · 최고 ${best ? seconds(best) : '–'}`;
}

// ── 조작 ──
function select(i) {
  cursor = i;
  draw();
  cells[i].focus();
}
function press(i, pointer) {
  if (!menu.playing || (pointer && held)) return;
  const small = pointer && cells[i].getBoundingClientRect().width < 32; // 손가락보다 작은 칸은 고르고 다시 눌러 확정한다
  if (small && i !== cursor) { select(i); return; }
  if (flagging) toggleFlag(game, i);
  else if (open(game, i) && game.won) best = saveBest(keyOf(game.level), record(game), true);
  select(i);
}
function flag(i) {
  if (!menu.playing) return;
  toggleFlag(game, i);
  select(i);
}
function setFlagging(on) {
  flagging = on;
  $('flag').ariaPressed = String(on);
}
$('flag').addEventListener('click', (e) => {
  if (!menu.playing) return;
  setFlagging(!flagging);
  if (e.detail !== 0) cells[cursor].focus(); // Space가 버튼을 다시 누르지 않게
});

const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const menu = createMenu({
  start() {
    clearTimeout(hold);
    held = false;
    game = newGame(document.querySelector('input[name="level"]:checked').value);
    best = before = readBest(keyOf(game.level));
    ended = 0;
    setFlagging(false);
    if (cells.length !== game.cells.length) build();
    board.classList.remove('veiled');
    select((game.h >> 1) * game.w + (game.w >> 1));
  },
  pause() { // 멈춘 동안 판을 보며 생각하지 못하게 가린다
    clearTimeout(hold);
    board.classList.add('veiled');
    return `🚩 ${flagsLeft(game)} · ${seconds(game.placed ? record(game) : 0)}`;
  },
  resume() {
    board.classList.remove('veiled');
    cells[cursor].focus();
  },
  key(code, repeat) {
    held = false; // 메뉴 키로 부르는 contextmenu도 듣게
    if (code === 'KeyF' && !repeat) flag(cursor);
    if (!STEP[code]) return;
    const [dx, dy] = STEP[code], x = cursor % game.w + dx, y = Math.floor(cursor / game.w) + dy;
    if (x >= 0 && x < game.w && y >= 0 && y < game.h) select(y * game.w + x);
  },
});

function finish() {
  const time = seconds(record(game));
  if (!game.won) menu.end('지뢰를 밟았어요', `${time} 동안 꽃밭을 돌봤어요.`);
  else menu.end('꽃밭을 지켰어요', `${time}${!before || record(game) < before ? ' · 새 기록!' : ` · 최고 ${seconds(best)}`}`);
}

game = newGame('small');
best = readBest(keyOf('small'));
build();
draw();

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000;
  last = now;
  if (menu.playing) {
    update(game, Math.min(dt, 1)); // 화면이 멈춰 있던 동안(절전 등)은 세지 않는다
    if (game.over && (ended += Math.min(dt, 0.05)) > 0.9) finish();
  }
  hud();
}
requestAnimationFrame(loop);
