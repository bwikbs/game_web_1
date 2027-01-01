import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { newGame, put, clashes, update, record } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const NAMES = { six: '6×6', easy: '9×9 쉬움', normal: '9×9 보통' };
const keyOf = (level) => `nine-rooms-${level}-best-v1`;
const clock = (n) => `${Math.floor(n / 600)}:${(n % 600 / 10).toFixed(1).padStart(4, '0')}`; // 0.1초 → 분:초

let game, cells = [], cursor = 0;
let best = 0, before = 0; // 지금의 최고 기록, 이 판을 시작할 때의 최고 기록
let ended = 0;            // 끝난 판을 보여 준 시간

// ── 판 ──
function build() {
  const { n } = game;
  board.style.setProperty('--n', n);
  cells = game.cells.map((_, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.style.setProperty('--delay', `${(i % n + Math.floor(i / n)) * 0.04}s`);
    button.addEventListener('click', () => { if (menu.playing) select(i); });
    return button;
  });
  board.replaceChildren(...cells);
  for (const button of $('pad').querySelectorAll('button')) button.hidden = Number(button.textContent) > n; // '지우기'는 NaN이라 늘 보인다
  $('pad').classList.toggle('six', n === 6);
}

function draw() {
  const { n, w, h, clues, peers } = game, bad = clashes(game), value = game.cells[cursor];
  cells.forEach((button, i) => {
    const x = i % n, y = Math.floor(i / n), v = game.cells[i];
    button.className = ['cell', clues[i] ? 'given' : v ? 'put' : '', x && x % w === 0 ? 'left' : '', y && y % h === 0 ? 'top' : '',
      peers[cursor].includes(i) ? 'near' : '', v && v === value ? 'same' : '', bad.has(i) ? 'clash' : '', i === cursor ? 'cursor' : ''].filter(Boolean).join(' ');
    button.textContent = v || '';
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${y + 1}행 ${x + 1}열 ${v || '빈칸'}${clues[i] ? ', 처음 숫자' : ''}${bad.has(i) ? ', 겹침' : ''}`;
  });
  board.classList.toggle('won', game.over);
}
function hud() {
  $('hud').textContent = `${NAMES[game.level]} · ${clock(Math.round(game.time * 10))} · 최고 ${best ? clock(best) : '–'}`;
}

// ── 조작 ──
function select(i) {
  cursor = i;
  draw();
  cells[i].focus(); // 숫자 버튼을 누른 뒤에도 방향키가 이어지게
}
const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const menu = createMenu({
  start() {
    game = newGame(document.querySelector('input[name="level"]:checked').value);
    best = before = readBest(keyOf(game.level));
    ended = 0;
    build();
    board.classList.remove('veiled');
    select(game.cells.indexOf(0));
  },
  pause() { // 멈춘 동안 판을 보며 생각하지 못하게 가린다
    board.classList.add('veiled');
    return `${NAMES[game.level]} · ${clock(record(game))}`;
  },
  resume() {
    board.classList.remove('veiled');
    cells[cursor].focus();
  },
  key(code) {
    const { n } = game, digit = code === 'Backspace' || code === 'Delete' ? '0' : code.match(/^(?:Digit|Numpad)(\d)$/)?.[1];
    if (digit) {
      if (put(game, cursor, Number(digit)) && game.over) best = saveBest(keyOf(game.level), record(game), true);
      select(cursor);
    }
    if (!STEP[code]) return;
    const [dx, dy] = STEP[code], x = cursor % n + dx, y = Math.floor(cursor / n) + dy;
    if (x >= 0 && x < n && y >= 0 && y < n) select(y * n + x);
  },
});

function finish() {
  const time = record(game);
  menu.end('모든 방을 채웠어요', `${clock(time)}${!before || time < before ? ' · 새 기록!' : ` · 최고 ${clock(best)}`}`);
}

game = newGame('six');
best = readBest(keyOf('six'));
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
    if (game.over && (ended += Math.min(dt, 0.05)) > 1.4) finish();
  }
  hud();
}
requestAnimationFrame(loop);
