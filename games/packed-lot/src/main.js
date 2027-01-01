import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { drag } from '../../../common/input.js';
import { LEVELS } from './levels.js';
import { N, newGame, carAt, span, slide, undo } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board'), pick = $('level');
const KEY = 'packed-lot-best-v1'; // 깬 단계 수
const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const PAINTS = ['#3f83d6', '#e0a526', '#3f9e62', '#8d6bd0', '#cfd6da', '#2f9aa0', '#d9803a', '#b76a94', '#7c8c3a', '#6c7f92', '#a8774c', '#5c62b8'];

let cleared = readBest(KEY);
let level = Math.min(cleared, LEVELS.length - 1);
let game, cars = [], cursor = 0;
let lifted = false; // 키보드로 cursor 차를 잡았다
let held = null;    // 끄는 중 { k, from 잡을 때의 자리, low, high, to }
let round = 0;      // 끝난 판의 setTimeout이 새 판을 끝내지 않게

const options = LEVELS.map((_, i) => {
  const option = document.createElement('option');
  option.value = String(i + 1);
  option.textContent = `${i + 1}단계`;
  return option;
});
pick.append(...options);
function offer() { // 깬 단계의 다음까지 고를 수 있다
  options.forEach((o, i) => { o.disabled = i > cleared; });
  pick.value = String(level + 1);
}

// ── 판 ──
const percent = (cells) => `${cells / N * 100}%`;
function begin() {
  round++;
  game = newGame(level);
  cursor = 0;
  lifted = false;
  held = null;
  cars = game.cars.map((car, k) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.style.width = percent(car.v ? 1 : car.len);
    button.style.height = percent(car.v ? car.len : 1);
    button.style[car.v ? 'left' : 'top'] = percent(car.line);
    button.style.setProperty('--paint', k ? PAINTS[(k - 1) % PAINTS.length] : '#d8342c');
    button.append(document.createElement('i'));
    if (!k) {
      const mark = document.createElement('b');
      mark.textContent = '★';
      button.append(mark);
    }
    button.addEventListener('click', (e) => { if (e.detail === 0) lift(k); }); // 포인터는 아래의 drag가 맡는다
    return button;
  });
  board.replaceChildren(...cars);
  draw();
  say('');
}
const say = (text) => { $('note').textContent = text; };

function draw() {
  cars.forEach((button, k) => {
    const car = game.cars[k], dragged = held?.k === k;
    button.className = ['car', car.v ? '' : 'flat', car.len > 2 ? 'long' : '', k ? '' : 'mine', dragged ? 'held' : '', !k && game.over ? 'gone' : ''].filter(Boolean).join(' ');
    button.style[car.v ? 'top' : 'left'] = percent(dragged ? held.to : car.at);
    button.tabIndex = k === cursor ? 0 : -1;
    button.ariaPressed = String(lifted && k === cursor);
    const [x, y] = car.v ? [car.line, car.at] : [car.at, car.line];
    button.ariaLabel = `${k ? `${k}번 차` : '내 차'}, ${car.v ? '세로' : '가로'} ${car.len}칸, ${y + 1}행 ${x + 1}열부터`;
  });
  $('count').textContent = `${level + 1}단계/${LEVELS.length} · ${game.history.length}번`;
}

function push(k, to) {
  const moved = slide(game, k, to);
  draw();
  if (!game.over) return moved;
  lifted = false;
  draw();
  say('빠져나갔어요!');
  cleared = Math.max(cleared, saveBest(KEY, level + 1));
  setTimeout(finish, 1000, round); // 나가는 모습을 볼 시간
  return true;
}
function finish(id) {
  if (id !== round || !menu.playing) return;
  const done = level + 1, last = done === LEVELS.length, steps = `${game.history.length}번 만에 나왔어요`;
  level = last ? 0 : done;
  offer();
  menu.end(last ? '모든 주차장을 빠져나왔어요' : `${done}단계 완료`, steps, last ? '처음부터' : '다음 단계');
}

// ── 키보드 ──
const hint = (k) => `${game.cars[k].v ? '위아래로' : '왼쪽·오른쪽으로'} 밀기`;
function lift(k) {
  if (!menu.playing || game.over) return;
  lifted = !(lifted && cursor === k);
  cursor = k;
  draw();
  say(lifted ? hint(k) : '놓았어요');
}
const middle = ({ v, line, at, len }) => (v ? [line, at + len / 2 - 0.5] : [at + len / 2 - 0.5, line]);
function toward(from, [dx, dy]) { // 그 방향에서 가장 가까운 차
  const [x, y] = middle(game.cars[from]);
  let best = from, least = Infinity;
  game.cars.forEach((car, k) => {
    const [a, b] = middle(car), along = (a - x) * dx + (b - y) * dy, aside = Math.abs((a - x) * dy) + Math.abs((b - y) * dx);
    if (along > 0.25 && along + aside * 2 < least) { least = along + aside * 2; best = k; }
  });
  return best;
}

const menu = createMenu({
  auto: false,
  start() {
    level = Number(pick.value) - 1;
    begin();
    cars[cursor].focus();
  },
  pause() {
    held = null; // 끌던 차는 잡기 전 자리로
    draw();
    offer();
    return `${level + 1}단계 · ${game.history.length}번 옮김`;
  },
  resume() {
    if (game.over) finish(round);
    else cars[cursor].focus();
  },
  key(code, repeat) {
    if (game.over || held) return; // 끄는 동안에는 손가락만
    if (code === 'KeyZ' && undo(game)) {
      draw();
      say('되돌렸어요');
    }
    if (code === 'KeyR' && !repeat) {
      begin();
      say('처음부터 다시');
      cars[cursor].focus();
    }
    if (!STEP[code]) return;
    const [dx, dy] = STEP[code], car = game.cars[cursor];
    if (lifted) {
      const moved = push(cursor, car.at + (car.v ? dy : dx));
      if (!game.over) say(moved ? hint(cursor) : '더 밀 수 없어요');
      return;
    }
    cursor = toward(cursor, STEP[code]);
    draw();
    cars[cursor].focus();
  },
});

// ── 끌기. 잡을 때 갈 수 있는 범위를 정해 그 안에 가둔다 ──
drag(board, menu, {
  down(p) {
    const k = carAt(game, Math.min(N - 1, Math.max(0, Math.floor(p.y))) * N + Math.min(N - 1, Math.max(0, Math.floor(p.x))));
    if (k < 0 || game.over) return;
    const [low, high] = span(game, k), { at } = game.cars[k];
    held = { k, from: at, low, high, to: at };
    cursor = k;
    lifted = false;
    draw();
    cars[k].focus();
  },
  move(p, from) {
    if (!held) return;
    held.to = Math.min(held.high, Math.max(held.low, held.from + (game.cars[held.k].v ? p.y - from.y : p.x - from.x)));
    draw();
  },
  up() {
    if (!held) return;
    const { k, to } = held;
    held = null;
    say('');
    push(k, Math.round(to)); // 반 칸을 넘지 않으면 제자리다
  },
  cancel() {
    held = null;
    draw();
  },
}, [N, N]);
offer();
begin();
