import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { LEVELS } from './levels.js';
import { newGame, flip, undo, shine, isMirror } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board'), beam = $('beam'), pick = $('level');
const KEY = 'mirror-light-best-v1'; // 깬 단계 수
const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

let cleared = readBest(KEY);
let level = Math.min(cleared, LEVELS.length - 1);
let game, cells = [], cursor = 0;
let round = 0; // 끝난 판의 setTimeout이 새 판을 끝내지 않게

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
function begin() {
  round++;
  game = newGame(level);
  const { n, row } = game;
  cursor = game.cells.findIndex((_, i) => isMirror(game, i));
  board.style.setProperty('--n', n);
  board.style.setProperty('--ratio', `${n + 1}/${n}`);
  beam.setAttribute('viewBox', `-1.5 -0.5 ${n + 1} ${n}`); // 칸 가운데가 정수, 등대가 x = -1
  cells = game.cells.map((_, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => press(i));
    return button;
  });
  board.replaceChildren(...Array.from({ length: n }, (_, y) => {
    const side = document.createElement('div');
    if (y === row) side.className = 'tower';
    return [side, ...cells.slice(y * n, y * n + n)];
  }).flat(), beam);
  draw();
  say('');
}
const say = (text) => { $('note').textContent = text; };

function draw() {
  const { n } = game, { points, lit } = shine(game);
  cells.forEach((button, i) => {
    const c = game.cells[i], x = i % n, y = Math.floor(i / n), on = lit.has(i);
    button.className = ['cell', (x + y) % 2 ? 'alt' : '', isMirror(game, i) ? 'mirror' : '', c === 'Z' ? 'slash' : '', c === '#' ? 'rock' : '', c === '*' ? 'gem' : '', c === '*' && on ? 'lit' : ''].filter(Boolean).join(' ');
    button.tabIndex = i === cursor ? 0 : -1;
    const name = { Z: '거울, 오른쪽 위로 기욺', N: '거울, 오른쪽 아래로 기욺', '#': '바위', '*': '수정', '.': '빈칸' }[c];
    button.ariaLabel = `${y + 1}행 ${x + 1}열 ${name}${on ? ', 빛이 닿음' : ''}`;
  });
  beam.replaceChildren(...['glow', 'core'].map((name) => { // 새로 만들어야 빛이 등대부터 다시 뻗는다
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    line.setAttribute('class', name);
    line.setAttribute('pathLength', 1);
    line.setAttribute('points', points.map((p) => p.join(',')).join(' '));
    return line;
  }));
  board.classList.toggle('won', game.over);
  $('count').textContent = `${level + 1}단계/${LEVELS.length} · ${game.history.length}번 · 수정 ${game.gems.filter((g) => lit.has(g)).length}/${game.gems.length}`;
}

function press(i) {
  if (!menu.playing || game.over) return;
  cursor = i;
  const flipped = flip(game, i);
  draw();
  say(flipped ? `거울을 ${game.cells[i] === 'Z' ? '/' : '\\'}로 뒤집음` : '거울만 뒤집을 수 있어요');
  if (!game.over) return;
  say('모든 수정이 빛나요!');
  cleared = Math.max(cleared, saveBest(KEY, level + 1));
  setTimeout(finish, 1200, round); // 빛의 길을 볼 시간
}
function finish(id) {
  if (id !== round || !menu.playing) return;
  const done = level + 1, last = done === LEVELS.length, steps = `${game.history.length}번 뒤집었어요`;
  level = last ? 0 : done;
  offer();
  menu.end(last ? '모든 수정을 밝혔어요' : `${done}단계 완료`, steps, last ? '처음부터' : '다음 단계');
}

const menu = createMenu({
  auto: false,
  start() {
    level = Number(pick.value) - 1;
    begin();
    cells[cursor].focus();
  },
  pause() {
    offer();
    return `${level + 1}단계 · ${game.history.length}번 뒤집음`;
  },
  resume() {
    if (game.over) finish(round);
    else cells[cursor].focus();
  },
  key(code, repeat) {
    if (game.over) return;
    if (code === 'KeyZ' && undo(game)) {
      draw();
      say('되돌렸어요');
    }
    if (code === 'KeyR' && !repeat) {
      begin();
      say('처음부터 다시');
      cells[cursor].focus();
    }
    if (!STEP[code]) return;
    const { n } = game, [dx, dy] = STEP[code], x = cursor % n + dx, y = Math.floor(cursor / n) + dy;
    if (x < 0 || x >= n || y < 0 || y >= n) return;
    cells[cursor].tabIndex = -1;
    cursor = y * n + x;
    cells[cursor].tabIndex = 0;
    cells[cursor].focus();
  },
});
offer();
begin();
