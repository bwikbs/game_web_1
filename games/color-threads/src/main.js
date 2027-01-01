import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { drag } from '../../../common/input.js';
import { newGame, dotAt, threadAt, joined, blanks, grab, head, extend, follow, release, cancel, trail, update, record } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const INKS = ['#c62828', '#1b5fc4', '#2b7a2f', '#a84a00', '#7b2fa8', '#37474f'];
const LETTERS = ['가', '나', '다', '라', '마', '바']; // 색을 구분하지 못해도 짝을 알 수 있게
const keyOf = (size) => `color-threads-${size}-best-v1`;
const clock = (n) => `${Math.floor(n / 600)}:${(n % 600 / 10).toFixed(1).padStart(4, '0')}`; // 0.1초 → 분:초

let game, cells = [], lines = [], dots = [], cursor = 0;
let stroke = null;        // 끄는 중: { x, y 마지막 자리(칸 단위), on 손가락이 있는 칸, moving }
let best = 0, before = 0; // 지금의 최고 기록, 이 판을 시작할 때의 최고 기록
let ended = 0;            // 끝난 판을 보여 준 시간

// ── 판: 칸은 버튼, 실과 단추는 그 위에 겹친 SVG(한 칸이 100) ──
function svg(tag, attributes, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  el.append(...children);
  return el;
}
const center = (i) => [i % game.size * 100 + 50, Math.floor(i / game.size) * 100 + 50];
function build() {
  const { size, pairs } = game;
  board.style.setProperty('--n', size);
  cells = Array.from({ length: size * size }, (_, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = (i % size + Math.floor(i / size)) % 2 ? 'cell alt' : 'cell';
    button.addEventListener('click', (e) => { if (e.detail === 0) toggle(i); }); // 포인터는 아래의 drag가 맡는다
    return button;
  });
  lines = pairs.map((_, c) => [svg('polyline', { class: 'thread', stroke: INKS[c] }), svg('polyline', { class: 'twist' })]);
  dots = pairs.map((pair, c) => pair.map((i) => {
    const [x, y] = center(i);
    return svg('g', { class: 'dot' }, svg('circle', { cx: x, cy: y, r: 34, fill: INKS[c] }), svg('text', { x, y }, LETTERS[c]));
  }));
  board.replaceChildren(...cells, svg('svg', { id: 'threads', viewBox: `0 0 ${size * 100} ${size * 100}`, 'aria-hidden': 'true' }, ...lines.flat(), ...dots.flat()));
}

function draw() {
  const { size, held } = game;
  game.threads.forEach((path, c) => {
    const points = path.length > 1 ? path.map((i) => center(i).join()).join(' ') : '';
    for (const line of lines[c]) line.setAttribute('points', points);
    lines[c][0].setAttribute('class', held?.color === c ? 'thread held' : 'thread');
    for (const dot of dots[c]) dot.setAttribute('class', joined(game, c) ? 'dot done' : 'dot');
  });
  cells.forEach((button, i) => {
    const dot = dotAt(game, i), color = threadAt(game, i);
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${Math.floor(i / size) + 1}행 ${i % size + 1}열 ${dot >= 0 ? `${LETTERS[dot]} 단추${joined(game, dot) ? ', 이음' : ''}` : color >= 0 ? `${LETTERS[color]} 실` : '빈칸'}${held && head(game) === i ? ', 잡고 있음' : ''}`;
  });
  board.classList.toggle('won', game.over);
}
function hud() {
  $('hud').textContent = `빈칸 ${blanks(game)} · ${clock(Math.round(game.time * 10))} · 최고 ${best ? clock(best) : '–'}`;
}

// ── 조작 ──
function moved() {
  cursor = head(game);
  if (game.over) {
    release(game);
    best = saveBest(keyOf(game.size), record(game), true);
  }
}
function toggle(i) { // 키보드로 잡기와 놓기
  if (!menu.playing) return;
  cursor = i;
  if (game.held) release(game);
  else grab(game, i);
  draw();
}
const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const menu = createMenu({
  start() {
    game = newGame(Number(document.querySelector('input[name="level"]:checked').value));
    best = before = readBest(keyOf(game.size));
    ended = 0;
    stroke = null;
    cursor = game.pairs[0][0];
    build();
    draw();
    board.classList.remove('veiled');
    cells[cursor].focus();
  },
  pause() { // 멈춘 동안 판을 보며 생각하지 못하게 가린다
    if (stroke) cancel(game); // 끌던 것은 버리고, 키보드로 이은 데까지는 남긴다
    stroke = null;
    release(game);
    draw();
    board.classList.add('veiled');
    return `빈칸 ${blanks(game)} · ${clock(record(game))}`;
  },
  resume() {
    board.classList.remove('veiled');
    cells[cursor].focus();
  },
  key(code) {
    if (!STEP[code] || stroke) return;
    const { size } = game, [dx, dy] = STEP[code], x = cursor % size + dx, y = Math.floor(cursor / size) + dy, to = y * size + x;
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    if (!game.held) cursor = to;
    else if (extend(game, to)) moved();
    draw();
    cells[cursor].focus();
  },
});

const toCells = ({ x, y }) => ({ x: x * game.size, y: y * game.size });
drag(board, menu, {
  down(p) {
    release(game); // 키보드로 잡고 있던 실
    const at = toCells(p), x = Math.floor(at.x), y = Math.floor(at.y);
    stroke = null;
    if (x < 0 || y < 0 || x >= game.size || y >= game.size) return;
    cursor = y * game.size + x;
    if (grab(game, cursor)) stroke = { ...at, on: cursor };
    draw();
  },
  move(p) {
    if (!stroke || game.over) return;
    const at = toCells(p);
    if (!stroke.moving && Math.hypot(at.x - stroke.x, at.y - stroke.y) <= 0.5) return; // 누를 때의 손떨림
    let changed = false, { on } = stroke;
    for (const i of trail(game.size, stroke, at, on)) { on = i; changed = follow(game, i) || changed; }
    stroke = { ...at, on, moving: true };
    if (!changed) return;
    moved();
    draw();
  },
  up() {
    stroke = null;
    release(game);
    draw();
    cells[cursor].focus();
  },
  cancel() {
    if (stroke) cancel(game);
    stroke = null;
    draw();
  },
}, [1, 1]);

function finish() {
  const time = record(game);
  menu.end('모두 이었어요', `${clock(time)}${!before || time < before ? ' · 새 기록!' : ` · 최고 ${clock(best)}`}`);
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
    if (game.over && (ended += Math.min(dt, 0.05)) > 1.3) finish();
  }
  hud();
}
requestAnimationFrame(loop);
