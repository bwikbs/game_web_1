import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { newGame, press, remaining, update, record } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const keyOf = (size) => `lantern-night-${size}-best-v1`;
const clock = (n) => `${Math.floor(n / 600)}:${(n % 600 / 10).toFixed(1).padStart(4, '0')}`; // 0.1초 → 분:초

let game, cells = [], cursor = 0;
let best = 0, before = 0; // 지금의 최고 기록, 이 판을 시작할 때의 최고 기록
let ended = 0;            // 끝난 판을 보여 준 시간

// ── 판 ──
function build() {
  const { size } = game;
  board.style.setProperty('--n', size);
  cells = game.lit.map((_, i) => {
    const button = document.createElement('button'), lamp = document.createElement('span');
    button.type = 'button';
    button.style.setProperty('--delay', `${(i % size + Math.floor(i / size)) * 0.05}s`);
    lamp.className = 'lamp';
    button.append(lamp);
    button.addEventListener('click', () => {
      if (!menu.playing) return;
      if (press(game, i) && game.over) best = saveBest(keyOf(size), record(game), true);
      select(i);
    });
    return button;
  });
  board.replaceChildren(...cells);
}

function draw() {
  const { size } = game;
  cells.forEach((button, i) => {
    button.className = game.lit[i] ? 'cell lit' : 'cell';
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${Math.floor(i / size) + 1}행 ${i % size + 1}열 ${game.lit[i] ? '켜짐' : '꺼짐'}`;
  });
  board.classList.toggle('won', game.over);
}
function hud() {
  $('hud').textContent = `등불 ${remaining(game)} · 누름 ${game.presses} · ${clock(Math.round(game.time * 10))} · 최고 ${best ? clock(best) : '–'}`;
}

// ── 조작 ──
function select(i) {
  cursor = i;
  draw();
  cells[i].focus();
}
const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const menu = createMenu({
  start() {
    game = newGame(Number(document.querySelector('input[name="level"]:checked').value));
    best = before = readBest(keyOf(game.size));
    ended = 0;
    build();
    board.classList.remove('veiled');
    select(0);
  },
  pause() { // 멈춘 동안 판을 보며 생각하지 못하게 가린다
    board.classList.add('veiled');
    return `등불 ${remaining(game)} · ${clock(record(game))}`;
  },
  resume() {
    board.classList.remove('veiled');
    cells[cursor].focus();
  },
  key(code) {
    if (!STEP[code]) return;
    const { size } = game, [dx, dy] = STEP[code], x = cursor % size + dx, y = Math.floor(cursor / size) + dy;
    if (x >= 0 && x < size && y >= 0 && y < size) select(y * size + x);
  },
});

function finish() {
  const time = record(game);
  menu.end('밤이 고요해졌어요', `${game.presses}번 눌러 ${clock(time)}${!before || time < before ? ' · 새 기록!' : ` · 최고 ${clock(best)}`}`);
}

game = newGame(4);
best = readBest(keyOf(4));
build();
draw();
board.classList.add('veiled'); // 시작하면 새 판이 나오므로 이 판은 보이지 않는다

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000;
  last = now;
  if (menu.playing) {
    update(game, Math.min(dt, 1)); // 화면이 멈춰 있던 동안(절전 등)은 세지 않는다
    if (game.over && (ended += Math.min(dt, 0.05)) > 1.2) finish();
  }
  hud();
}
requestAnimationFrame(loop);
