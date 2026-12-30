import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { N, newGame, play, best as think } from './game.js';

const $ = (id) => document.getElementById(id);
const KEY = 'five-line-best-v1';
const DELAY = 350;   // 컴퓨터가 너무 빨리 두면 무엇을 두었는지 보이지 않는다
const SMALL = 32;    // 칸이 이보다 작으면(px) 한 번 더 눌러 확정한다
const CENTER = (N * N) >> 1;
const STARS = new Set([3, 7, 11].flatMap((y) => [3, 7, 11].map((x) => y * N + x)).filter((i) => i === CENTER || (i % N !== 7 && ((i / N) | 0) !== 7)));

let game = newGame();
let cursor = CENTER;
let picked = -1; // 작은 화면에서 골라 둔 자리
let round = 0;   // 새로 예약하거나 새 판을 시작하면 앞서 예약한 것을 버린다
let streak = 0, best = readBest(KEY), record = best;

// ── 판: 버튼과 돌을 한 번만 만든다 ──
const cells = Array.from({ length: N * N }, (_, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.append(document.createElement('span'));
  button.addEventListener('click', (e) => press(i, e));
  return button;
});
$('board').append(...cells);
const edges = cells.map((_, i) => {
  const x = i % N, y = (i / N) | 0;
  return `cell${x === 0 ? ' left' : ''}${x === N - 1 ? ' right' : ''}${y === 0 ? ' top' : ''}${y === N - 1 ? ' bottom' : ''}${STARS.has(i) ? ' star' : ''}`;
});

function draw() {
  cells.forEach((button, i) => {
    const v = game.cells[i], stone = button.firstElementChild;
    button.className = `${edges[i]}${i === game.last ? ' last' : ''}${game.line.includes(i) ? ' win' : ''}`;
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${((i / N) | 0) + 1}행 ${i % N + 1}열 ${v ? (v === 1 ? '검은 돌' : '흰 돌') : i === picked ? '고른 자리' : '빈칸'}${i === game.last ? ' 마지막 수' : ''}`;
    stone.hidden = !v && i !== picked;
    stone.className = `stone${v === -1 ? ' white' : ''}${v ? '' : ' ghost'}`;
  });
  const turn = game.over ? '끝' : game.turn === 1 ? '내 차례' : '컴퓨터가 생각 중';
  $('hud').textContent = `${turn} · ${streak}연승 (최고 ${best})${picked < 0 ? '' : '\n한 번 더 누르면 둡니다'}`;
}

// ── 두기 ──
function press(i, e) {
  if (!menu.playing) return;
  cursor = i;
  const mine = game.turn === 1 && !game.over;
  if (mine && !game.cells[i] && i !== picked && e.detail !== 0 && cells[i].getBoundingClientRect().width < SMALL) {
    picked = i;
    draw();
    return;
  }
  picked = -1;
  if (mine && play(game, i)) next();
  else draw();
}
function next() { // 한 수를 둔 뒤
  if (game.over) {
    if (game.winner === 1) best = saveBest(KEY, ++streak);
    if (game.winner === -1) streak = 0;
    setTimeout(finish, 900, ++round); // 마지막 자리를 볼 시간
  } else if (game.turn === -1) ask();
  draw();
}
function ask() { setTimeout(answer, DELAY, ++round); }
function answer(id) {
  if (id !== round || !menu.playing) return; // 멈췄으면 resume에서 다시 생각한다
  play(game, think(game.cells, -1));
  next();
}
function finish(id) {
  if (id !== round || !menu.playing) return;
  menu.end({ 1: '이겼어요', '-1': '졌어요', 0: '무승부' }[game.winner],
    `${game.count}수 · ${streak}연승 · ${streak > record ? '새 기록!' : `최고 ${best}연승`}`);
}

const STEP = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -N, ArrowDown: N };
const menu = createMenu({
  auto: false,
  start() {
    if (game.count && !game.over) streak = 0; // 지는 판을 버려 연승을 늘릴 수 없게
    best = record = readBest(KEY);
    game = newGame();
    cursor = CENTER;
    picked = -1;
    round++;
    draw();
    cells[cursor].focus();
  },
  pause: () => `${game.count}수 · ${streak}연승`,
  resume() {
    cells[cursor].focus();
    if (game.over) finish(round);
    else if (game.turn === -1) ask();
  },
  key(code) {
    const step = STEP[code], x = cursor % N;
    if (!step || (step === -1 && !x) || (step === 1 && x === N - 1) || cursor + step < 0 || cursor + step >= N * N) return;
    cursor += step;
    draw();
    cells[cursor].focus();
  },
});
draw();
