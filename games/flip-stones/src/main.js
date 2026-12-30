import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { DEPTHS, newGame, moves, count, play, best as think } from './game.js';

const $ = (id) => document.getElementById(id);
const chosen = () => document.querySelector('input[name="level"]:checked').value;
const DELAY = 350; // 컴퓨터가 너무 빨리 두면 무엇을 두었는지 보이지 않는다

let game = newGame();
let level = 'easy';
let cursor = 19;
let round = 0; // 새로 예약하거나 새 판을 시작하면 앞서 예약한 것을 버린다
let streak = 0, best = 0, record = 0;
const KEY = () => `flip-stones-${level}-best-v1`;

// ── 판: 버튼과 돌을 한 번만 만든다 ──
const cells = Array.from({ length: 64 }, (_, i) => {
  const button = document.createElement('button'), stone = document.createElement('span');
  button.type = 'button';
  button.addEventListener('click', () => press(i));
  for (const name of ['side', 'side back']) {
    const side = document.createElement('span');
    side.className = name;
    stone.append(side);
  }
  button.append(stone);
  return button;
});
$('board').append(...cells);

const distance = (a, b) => Math.max(Math.abs(a % 8 - b % 8), Math.abs((a >> 3) - (b >> 3)));
function draw() {
  const targets = new Set(!game.over && game.turn === 1 ? moves(game.cells, 1) : []);
  cells.forEach((button, i) => {
    const v = game.cells[i], stone = button.firstElementChild;
    button.className = `cell${targets.has(i) ? ' can' : ''}${i === game.last ? ' last' : ''}`;
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${(i >> 3) + 1}행 ${i % 8 + 1}열 ${v ? (v === 1 ? '검은 돌' : '흰 돌') : '빈칸'}${targets.has(i) ? ' 둘 수 있음' : ''}${i === game.last ? ' 마지막 수' : ''}`;
    stone.hidden = !v;
    stone.className = `stone${v === -1 ? ' white' : ''}`;
    stone.style.transitionDelay = `${game.flipped.includes(i) ? distance(i, game.last) * 40 : 0}ms`;
  });
  const turn = game.over ? '끝' : game.turn === 1 ? '내 차례' : '컴퓨터가 생각 중';
  const passed = !game.passed ? '' : game.turn === 1 ? '\n상대가 둘 곳이 없어 한 번 더 둡니다' : '\n둘 곳이 없어 컴퓨터가 한 번 더 둡니다';
  $('hud').textContent = `흑 ${count(game.cells, 1)} : ${count(game.cells, -1)} 백 · ${turn} · ${streak}연승 (최고 ${best})${passed}`;
}

// ── 두기 ──
function press(i) {
  if (!menu.playing) return;
  cursor = i;
  if (game.turn === 1 && play(game, i)) next();
  else draw();
}
function next() { // 한 수를 둔 뒤
  if (game.over) {
    const lead = count(game.cells, 1) - count(game.cells, -1);
    if (lead > 0) best = saveBest(KEY(), ++streak);
    if (lead < 0) streak = 0;
    setTimeout(finish, 900, ++round); // 마지막 자리를 볼 시간
  } else if (game.turn === -1) ask();
  draw();
}
function ask() { setTimeout(answer, game.passed ? 1500 : DELAY, ++round); } // 넘겼으면 그 글을 읽을 시간을 준다
function answer(id) {
  if (id !== round || !menu.playing) return; // 멈췄으면 resume에서 다시 생각한다
  play(game, think(game.cells, -1, DEPTHS[level]));
  next();
}
function finish(id) {
  if (id !== round || !menu.playing) return;
  const mine = count(game.cells, 1), yours = count(game.cells, -1);
  menu.end(mine > yours ? '이겼어요' : mine < yours ? '졌어요' : '무승부',
    `흑 ${mine} : ${yours} 백 · ${streak}연승 · ${streak > record ? '새 기록!' : `최고 ${best}연승`}`);
}

const STEP = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };
const menu = createMenu({
  auto: false,
  start() {
    if (level !== chosen() || (game.last >= 0 && !game.over)) streak = 0; // 지는 판을 버려 연승을 늘릴 수 없게
    level = chosen();
    best = record = readBest(KEY());
    game = newGame();
    cursor = 19;
    round++;
    draw();
    cells[cursor].focus();
  },
  pause: () => `흑 ${count(game.cells, 1)} : ${count(game.cells, -1)} 백 · ${streak}연승`,
  resume() {
    cells[cursor].focus();
    if (game.over) finish(round);
    else if (game.turn === -1) ask();
  },
  key(code) {
    const step = STEP[code], x = cursor % 8;
    if (!step || (step === -1 && !x) || (step === 1 && x === 7) || cursor + step < 0 || cursor + step > 63) return;
    cursor += step;
    draw();
    cells[cursor].focus();
  },
});
draw();
