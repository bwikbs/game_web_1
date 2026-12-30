import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { swipe } from '../../../common/input.js';
import { LEVELS } from './levels.js';
import { newGame, move, undo } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const KEY = 'moon-warehouse-best-v1'; // 깬 단계 수
const NAMES = { ArrowLeft: '왼쪽', ArrowRight: '오른쪽', ArrowUp: '위', ArrowDown: '아래' };
const WASD = { KeyA: 'ArrowLeft', KeyD: 'ArrowRight', KeyW: 'ArrowUp', KeyS: 'ArrowDown' };

let level = Math.min(readBest(KEY), LEVELS.length - 1);
let game, boxes, man;
let round = 0;

function thing(name) {
  const el = document.createElement('div');
  el.className = `thing ${name}`;
  el.append(document.createElement('i'));
  return el;
}
// 어느 바닥에도 닿지 않는 벽은 어둡게 물러난다
function isDeep(i) {
  const { w, h, walls } = game, x = i % w, y = Math.floor(i / w);
  for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) {
    for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) if (!walls.has(b * w + a)) return false;
  }
  return true;
}
function begin() {
  round++;
  game = newGame(level);
  const { w, h, walls, goals } = game;
  board.style.setProperty('--ratio', `${w}/${h}`);
  board.style.setProperty('--w', w);
  board.style.setProperty('--h', h);
  const floor = Array.from({ length: w * h }, (_, i) => {
    const el = document.createElement('div');
    el.className = walls.has(i) ? (isDeep(i) ? 'deep' : 'wall') : goals.has(i) ? 'floor goal' : 'floor';
    return el;
  });
  boxes = game.boxes.map(() => thing('box'));
  man = thing('man');
  board.replaceChildren(...floor, ...boxes, man);
  $('told').textContent = '';
  draw();
}

const slide = (el, at) => { el.style.transform = `translate(${at % game.w * 100}%, ${Math.floor(at / game.w) * 100}%)`; };
function draw() {
  boxes.forEach((el, k) => {
    slide(el, game.boxes[k]);
    el.classList.toggle('set', game.goals.has(game.boxes[k]));
  });
  slide(man, game.man);
  man.className = `thing man ${game.face}`;
  $('hud').textContent = `${level + 1}단계 / ${LEVELS.length} · ${game.steps}걸음`;
}
const placed = () => `놓은 상자 ${game.boxes.filter((b) => game.goals.has(b)).length}/${game.boxes.length}`;

function go(dir) {
  if (!menu.playing || game.over) return;
  const moved = move(game, dir);
  draw();
  $('told').textContent = `${NAMES[dir]}, ${moved ? `${game.steps}걸음, ${placed()}` : '막혔어요'}`;
  if (!game.over) return;
  saveBest(KEY, level + 1);
  setTimeout(finish, 600, round); // 다 놓은 자리를 볼 시간
}
function finish(id) {
  if (id !== round || !menu.playing) return;
  const steps = `${game.steps}걸음`;
  if (level < LEVELS.length - 1) menu.end(`${++level}단계 완료`, steps, '다음 단계');
  else {
    level = 0;
    menu.end('모든 창고를 정리했어요', `마지막 단계 ${steps}`, '처음부터');
  }
}

const menu = createMenu({
  auto: false,
  start: begin,
  pause: () => `${level + 1}단계 · ${game.steps}걸음 · ${placed()}`,
  resume() { if (game.over) finish(round); },
  key(code, repeat) {
    const dir = WASD[code] ?? code;
    if (NAMES[dir]) go(dir);
    if (code === 'KeyZ' && undo(game)) {
      draw();
      $('told').textContent = `되돌림, ${game.steps}걸음, ${placed()}`;
    }
    if (code === 'KeyR' && !repeat && !game.over) begin();
  },
});
swipe($('stage'), menu, go, { step: 32 });
begin();
