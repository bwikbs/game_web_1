import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { newGame, links, maskAt, water, turn, update, record } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const SIDES = ['위', '오른쪽', '아래', '왼쪽'];
const ENDS = ['M50 50V0', 'M50 50H100', 'M50 50V100', 'M50 50H0']; // 한 칸은 100×100. 가운데에서 열린 쪽 끝까지
const keyOf = (size) => `turn-pipes-${size}-best-v1`;
const clock = (n) => `${Math.floor(n / 600)}:${(n % 600 / 10).toFixed(1).padStart(4, '0')}`; // 0.1초 → 분:초

let game, cells = [], cursor = 0, wet = 0;
let best = 0, before = 0; // 지금의 최고 기록, 이 판을 시작할 때의 최고 기록
let ended = 0;            // 끝난 판을 보여 준 시간

// ── 판: 관은 처음 모양대로 한 번만 그리고 통째로 돌린다 ──
function svg(tag, attributes, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  el.append(...children);
  return el;
}
function build() {
  board.style.setProperty('--n', game.size);
  cells = game.shapes.map((shape, i) => {
    const button = document.createElement('button'), d = links(shape).map((k) => ENDS[k]).join('');
    button.type = 'button';
    button.append(svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' },
      ...['case', 'pipe', 'flow'].map((name) => svg('path', { class: name, d })),
      ...(i === game.spring ? [svg('circle', { class: 'spring', cx: 50, cy: 50, r: 27 }), svg('circle', { class: 'drop', cx: 50, cy: 50, r: 11 })]
        : links(shape).length === 1 ? [svg('circle', { class: 'bud', cx: 50, cy: 50, r: 22 }), svg('circle', { class: 'bloom', cx: 50, cy: 50, r: 22 })] : [])));
    button.addEventListener('click', () => rotate(i, 1));
    return button;
  });
  board.replaceChildren(...cells);
}

function draw() {
  const far = water(game), longest = Math.max(1, ...far.values()), { size } = game;
  wet = far.size;
  cells.forEach((button, i) => {
    button.className = far.has(i) ? 'cell wet' : 'cell';
    button.style.setProperty('--delay', `${game.over ? (far.get(i) / longest).toFixed(2) : 0}s`); // 다 이으면 샘에서부터 차례로
    button.children[0].style.transform = `rotate(${game.turns[i] * 90}deg)`;
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${Math.floor(i / size) + 1}행 ${i % size + 1}열${i === game.spring ? ' 샘' : ''}, 열린 쪽 ${links(maskAt(game, i)).map((d) => SIDES[d]).join(' ')}, ${far.has(i) ? '물 닿음' : '마름'}`;
  });
  board.classList.toggle('won', game.over);
}
function hud() {
  $('hud').textContent = `물 ${wet}/${cells.length} · ${clock(Math.round(game.time * 10))} · 최고 ${best ? clock(best) : '–'}`;
}

// ── 조작 ──
function select(i) {
  cursor = i;
  draw();
  cells[i].focus();
}
function rotate(i, by) {
  if (!menu.playing) return;
  if (turn(game, i, by) && game.over) best = saveBest(keyOf(game.size), record(game), true);
  select(i);
}
const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const menu = createMenu({
  start() {
    game = newGame(Number(document.querySelector('input[name="level"]:checked').value));
    best = before = readBest(keyOf(game.size));
    ended = 0;
    build();
    board.classList.remove('veiled');
    select(game.spring);
  },
  pause() { // 멈춘 동안 판을 보며 생각하지 못하게 가린다
    board.classList.add('veiled');
    return `물 ${wet}/${cells.length} · ${clock(record(game))}`;
  },
  resume() {
    board.classList.remove('veiled');
    cells[cursor].focus();
  },
  key(code, repeat) {
    if (code === 'KeyX' && !repeat) rotate(cursor, -1);
    if (!STEP[code]) return;
    const { size } = game, [dx, dy] = STEP[code], x = cursor % size + dx, y = Math.floor(cursor / size) + dy;
    if (x >= 0 && x < size && y >= 0 && y < size) select(y * size + x);
  },
});

function finish() {
  const time = record(game);
  menu.end('꽃이 모두 피었어요', `${clock(time)}${!before || time < before ? ' · 새 기록!' : ` · 최고 ${clock(best)}`}`);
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
    if (game.over && (ended += Math.min(dt, 0.05)) > 1.6) finish();
  }
  hud();
}
requestAnimationFrame(loop);
