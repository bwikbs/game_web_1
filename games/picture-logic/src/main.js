import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { drag } from '../../../common/input.js';
import { newGame, set, rowDone, columnDone, update, record } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const LEAD = { 5: 2.2, 10: 3.4 }; // 단서가 차지하는 칸 수
const keyOf = (size) => `picture-logic-${size}-best-v1`;
const seconds = (n) => `${(n / 10).toFixed(1)}초`;

let game, cells = [], rowClues = [], columnClues = [];
let cursor = 0, tool = 1; // tool: 누르거나 끌 때 넣는 값 (1 칠하기, 2 X)
let stroke = null;        // 끄는 중: { value 넣을 값, from 바꿔도 되는 값, x, y 마지막 자리(칸 단위) }
let best = 0, before = 0; // 지금의 최고 기록, 이 판을 시작할 때의 최고 기록
let ended = 0;            // 끝난 판을 보여 준 시간

// ── 판 ──
function clueOf(runs, name) {
  const el = document.createElement('div');
  el.className = name;
  el.append(...runs.map((n) => {
    const span = document.createElement('span');
    span.textContent = n;
    return span;
  }));
  return el;
}
function build() {
  const { size, puzzle } = game;
  board.style.setProperty('--n', size);
  board.style.setProperty('--lead', LEAD[size]);
  board.style.setProperty('--track', LEAD[size] + 'fr'); // calc()는 fr을 곱하지 못한다
  board.classList.remove('won');
  rowClues = puzzle.rows.map((runs) => clueOf(runs, 'clue'));
  columnClues = puzzle.columns.map((runs) => clueOf(runs, 'clue column'));
  cells = game.cells.map((_, i) => {
    const button = document.createElement('button'), x = i % size, y = Math.floor(i / size);
    button.type = 'button';
    button.style.setProperty('--color', `hsl(${(x + y) * 20}, 65%, 55%)`);
    button.style.setProperty('--delay', `${(x + y) * 0.04}s`);
    button.addEventListener('click', (e) => { if (e.detail === 0) toggle(i, 1); }); // 포인터는 아래의 drag가 맡는다
    return button;
  });
  board.replaceChildren(document.createElement('div'), ...columnClues, ...rowClues.flatMap((el, y) => [el, ...cells.slice(y * size, y * size + size)]));
}

function draw() {
  const { size, puzzle } = game, cx = cursor % size, cy = Math.floor(cursor / size);
  rowClues.forEach((el, y) => { el.classList.toggle('done', rowDone(game, y)); el.classList.toggle('here', y === cy); });
  columnClues.forEach((el, x) => { el.classList.toggle('done', columnDone(game, x)); el.classList.toggle('here', x === cx); });
  cells.forEach((button, i) => {
    const x = i % size, y = Math.floor(i / size), v = game.cells[i];
    button.className = ['cell', v === 1 ? 'on' : '', x && x % 5 === 0 ? 'left' : '', y && y % 5 === 0 ? 'top' : '', i === cursor ? 'cursor' : ''].filter(Boolean).join(' ');
    button.textContent = v === 2 ? '✕' : '';
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${y + 1}행 ${x + 1}열 ${['빈칸', '칠함', 'X 표시'][v]}, 행 단서 ${puzzle.rows[y].join(' ')}, 열 단서 ${puzzle.columns[x].join(' ')}`;
  });
  board.classList.toggle('won', game.over);
}
function hud() {
  $('hud').textContent = `${game.size}×${game.size} · ${seconds(Math.round(game.time * 10))} · 최고 ${best ? seconds(best) : '–'}`;
}

// ── 조작 ──
function change(i, value) {
  if (set(game, i, value) && game.over) best = saveBest(keyOf(game.size), record(game), true);
}
function toggle(i, value) {
  if (!menu.playing) return;
  cursor = i;
  change(i, game.cells[i] === value ? 0 : value);
  draw();
}

const toCells = ({ x, y }) => { // 단서를 포함한 판의 비율 좌표 → 칸 단위
  const lead = LEAD[game.size], total = lead + game.size;
  return { x: x * total - lead, y: y * total - lead };
};
const cellAt = ({ x, y }) => (x >= 0 && y >= 0 && x < game.size && y < game.size ? Math.floor(y) * game.size + Math.floor(x) : -1);
function setTool(value) {
  tool = value;
  $('tool').ariaPressed = String(value === 2);
  $('tool').textContent = value === 2 ? '지금: X 표시' : '지금: 칠하기';
}
$('tool').addEventListener('click', (e) => {
  if (!menu.playing) return;
  setTool(3 - tool);
  if (e.detail !== 0) cells[cursor].focus(); // Space가 버튼을 다시 누르지 않게
});

const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const menu = createMenu({
  start() {
    game = newGame(Number(document.querySelector('input[name="level"]:checked').value));
    best = before = readBest(keyOf(game.size));
    cursor = ended = 0;
    stroke = null;
    setTool(1);
    build();
    draw();
    board.classList.remove('veiled');
    cells[cursor].focus();
  },
  pause() { // 멈춘 동안 판을 보며 생각하지 못하게 가린다
    board.classList.add('veiled');
    return `${game.size}×${game.size} · ${seconds(record(game))}`;
  },
  resume() {
    board.classList.remove('veiled');
    cells[cursor].focus();
  },
  key(code, repeat) {
    if (code === 'KeyX' && !repeat) toggle(cursor, 2);
    if (!STEP[code]) return;
    const { size } = game, [dx, dy] = STEP[code], x = cursor % size + dx, y = Math.floor(cursor / size) + dy;
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    cursor = y * size + x;
    draw();
    cells[cursor].focus();
  },
});

drag(board, menu, {
  down(p) {
    stroke = null;
    const at = toCells(p), i = cellAt(at);
    if (i < 0) return;
    const value = game.cells[i] === tool ? 0 : tool;
    stroke = { value, from: value ? 0 : tool, ...at };
    toggle(i, tool);
  },
  move(p) {
    if (!stroke) return;
    const at = toCells(p);
    if (!stroke.moving && Math.hypot(at.x - stroke.x, at.y - stroke.y) <= 0.5) return; // 누를 때의 손떨림
    stroke.moving = true;
    const n = Math.ceil(Math.max(Math.abs(at.x - stroke.x), Math.abs(at.y - stroke.y)) * 4);
    for (let k = 1; k <= n; k++) { // 빠르게 끌어도 사이의 칸이 빠지지 않게
      const i = cellAt({ x: stroke.x + (at.x - stroke.x) * k / n, y: stroke.y + (at.y - stroke.y) * k / n });
      if (i < 0) continue;
      cursor = i;
      if (game.cells[i] === stroke.from) change(i, stroke.value);
    }
    Object.assign(stroke, at);
    if (n) draw();
  },
  up() {
    stroke = null;
    cells[cursor].focus();
  },
  cancel() { stroke = null; },
}, [1, 1]);

function finish() {
  const time = record(game);
  menu.end('완성했어요', `${seconds(time)}${!before || time < before ? ' · 새 기록!' : ` · 최고 ${seconds(best)}`}`);
}

game = newGame(5);
best = readBest(keyOf(5));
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
