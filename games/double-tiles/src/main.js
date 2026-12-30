import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { swipe } from '../../../common/input.js';
import { N, newGame, move } from './game.js';

const $ = (id) => document.getElementById(id);
const KEY = 'double-tiles-best-v1';
const NAMES = { ArrowLeft: '왼쪽', ArrowRight: '오른쪽', ArrowUp: '위', ArrowDown: '아래' };
const WASD = { KeyA: 'ArrowLeft', KeyD: 'ArrowRight', KeyW: 'ArrowUp', KeyS: 'ArrowDown' };
const COLORS = { 2: '#f3e9d8', 4: '#efdcb8', 8: '#f4b56a', 16: '#f29a4c', 32: '#d9602f', 64: '#c93f26', 128: '#a97b12', 256: '#806410', 512: '#55853a', 1024: '#2f8f83', 2048: '#5b4bb3' };

let game;
let best = 0, before = 0; // 지금의 최고 기록, 이 판을 시작할 때의 최고 기록
let told = false;         // 2048을 만들었다고 이 판에서 알렸다
let round = 0;
let leaving = [];         // 합쳐진 자리로 미끄러지는 중인, 곧 지울 요소들
const elements = new Map(); // 타일 id → 요소

const holes = Array.from({ length: N * N }, () => {
  const hole = document.createElement('div');
  hole.className = 'hole';
  return hole;
});

const slide = (el, at) => { el.style.transform = `translate(${at % N * 100}%, ${Math.floor(at / N) * 100}%)`; };
function clear(list) { for (const el of list) el.remove(); }

function draw() {
  clear(leaving);
  leaving = game.merged.map((tile) => {
    const el = elements.get(tile.id);
    elements.delete(tile.id);
    el.className = 'tile gone';
    slide(el, tile.at);
    return el;
  });
  if (leaving.length) setTimeout(clear, 130, leaving);
  for (const tile of game.tiles) {
    let el = elements.get(tile.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'tile';
      elements.set(tile.id, el);
      $('board').append(el);
    }
    slide(el, tile.at);
    if (!tile.fresh && !tile.grown) continue;
    const face = document.createElement('div'); // 새로 만들어야 애니메이션이 다시 돈다
    face.className = `face d${String(tile.value).length} ${tile.fresh ? 'fresh' : 'grown'}`;
    face.style.background = COLORS[tile.value] ?? '#2d2350';
    face.style.color = tile.value < 32 ? '#5b4636' : '#fff';
    face.textContent = tile.value;
    el.replaceChildren(face);
  }
  const first = game.won && !told;
  if (first) told = true;
  $('hud').textContent = `점수 ${game.score} · 최고 ${best}${first ? ' · 2048을 만들었어요! 계속할 수 있습니다' : ''}`;
  return first;
}

function go(dir) {
  if (!menu.playing || !move(game, dir)) return;
  best = saveBest(KEY, game.score);
  const first = draw();
  $('told').textContent = `${NAMES[dir]}, 점수 ${game.score}${first ? ', 2048을 만들었어요' : ''}`;
  if (game.over) setTimeout(finish, 600, round); // 마지막 자리를 볼 시간
}
function finish(id) {
  if (id !== round || !menu.playing) return;
  menu.end('더 밀 곳이 없어요', `점수 ${game.score}${game.score > before ? ' · 새 기록!' : ` · 최고 ${best}`}`);
}

function reset() {
  round++;
  game = newGame();
  best = before = readBest(KEY);
  told = false;
  leaving = [];
  elements.clear();
  $('board').replaceChildren(...holes);
  $('told').textContent = '';
  draw();
}

const menu = createMenu({
  auto: false,
  start: reset,
  pause: () => `점수 ${game.score} · 최고 ${best}`,
  resume() { if (game.over) finish(round); },
  key(code) {
    const dir = WASD[code] ?? code;
    if (NAMES[dir]) go(dir);
  },
});
swipe($('stage'), menu, go, { once: true });
reset();
