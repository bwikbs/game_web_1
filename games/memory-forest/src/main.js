import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { ANIMALS, newGame, flip, cover } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const SHOW = 0.9; // 짝이 아닌 두 장을 보여 주는 시간 (초)
const keyOf = (count) => `memory-forest-${count}-best-v1`;
const portrait = matchMedia('(orientation: portrait)');

let game, cells = [], cursor = 0;
let best = 0, before = 0; // 지금의 최고 기록, 이 판을 시작할 때의 최고 기록
let shown = 0, ended = 0; // 두 장이 열려 있던 시간, 끝난 판을 보여 준 시간. 메뉴가 열린 동안은 흐르지 않는다

// ── 판 ──
const columns = () => (cells.length === 24 ? (portrait.matches ? 4 : 6) : Math.sqrt(cells.length)); // CSS와 같은 조건
function build() {
  board.className = `fit n${game.cards.length}`; // 가린 것(veiled)도 걷힌다
  cells = game.cards.map((_, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => turn(i));
    return button;
  });
  board.replaceChildren(...cells);
}

// 덮인 카드에는 그림도 이름도 남기지 않는다
function draw() {
  cells.forEach((button, i) => {
    const found = game.found.has(i), [picture, name] = found || game.open.includes(i) ? ANIMALS[game.cards[i]] : ['', '덮임'];
    button.className = found ? 'cell found' : picture ? 'cell open' : 'cell';
    button.textContent = picture;
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${i + 1}번째 카드 ${name}${found ? ', 찾음' : ''}`;
  });
  $('hud').textContent = `시도 ${game.tries} · 짝 ${game.found.size / 2}/${cells.length / 2} · 최고 ${best || '–'}`;
}

// ── 조작 ──
function select(i) {
  cursor = i;
  draw();
  cells[i].focus();
}
function turn(i) {
  if (!menu.playing) return;
  const { tries } = game;
  if (flip(game, i)) {
    shown = 0;
    if (game.over) best = saveBest(keyOf(cells.length), game.tries, true);
    $('told').textContent = `${ANIMALS[game.cards[i]][1]}${game.tries === tries ? '' : game.found.has(i) ? ', 짝을 찾았어요' : ', 짝이 아니에요'}`;
  }
  select(i);
}
const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const menu = createMenu({
  auto: false,
  start() {
    game = newGame(Number(document.querySelector('input[name="level"]:checked').value));
    best = before = readBest(keyOf(game.cards.length));
    ended = 0;
    $('told').textContent = '';
    build();
    select(0);
  },
  pause() { // 멈춘 동안 펼친 카드를 외우지 못하게 가린다
    board.classList.add('veiled');
    return `시도 ${game.tries} · 짝 ${game.found.size / 2}/${cells.length / 2}`;
  },
  resume() {
    board.classList.remove('veiled');
    cells[cursor].focus();
  },
  key(code) {
    if (!STEP[code]) return;
    const w = columns(), [dx, dy] = STEP[code], x = cursor % w + dx, y = Math.floor(cursor / w) + dy;
    if (x >= 0 && x < w && y >= 0 && y < cells.length / w) select(y * w + x);
  },
});

function finish() {
  const { tries } = game;
  menu.end('모두 찾았어요', `${tries}번 만에 찾았어요${!before || tries < before ? ' · 새 기록!' : ` · 최고 ${best}번`}`);
}

game = newGame(16);
best = readBest(keyOf(16));
build();
draw();

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!menu.playing) return;
  if (game.open.length === 2 && (shown += dt) > SHOW) {
    cover(game);
    draw();
  }
  if (game.over && (ended += dt) > 1) finish();
}
requestAnimationFrame(loop);
