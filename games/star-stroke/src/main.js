import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { drag } from '../../../common/input.js';
import { LEVELS } from './levels.js';
import { newGame, visit, undo, here, lineTo, waysOut, stuck } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board'), sky = $('sky'), pick = $('level');
const KEY = 'star-stroke-best-v1'; // 깬 단계 수
const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const TOUCH = 0.5, PASS = 0.45; // 누를 때와 끌고 지나갈 때 별에 닿는 반지름 (별 간격이 1)

let cleared = readBest(KEY);
let level = Math.min(cleared, LEVELS.length - 1);
let game, stars = new Map(), inks = [], arrows = [], rope, cursor = 0;
let pull = null; // 끄는 중인 손가락의 마지막 자리 [x, y]. 별 간격 단위
let round = 0;   // 끝난 판의 setTimeout이 새 판을 끝내지 않게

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
const spot = (star) => [star % game.n + 0.5, Math.floor(star / game.n) + 0.5];
function shape(tag, attributes) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
  return el;
}
const ends = ([x1, y1], [x2, y2]) => ({ x1, y1, x2, y2 });
function begin() {
  round++;
  game = newGame(level);
  cursor = game.stars[0];
  pull = null;
  const { n, lines } = game;
  board.style.setProperty('--n', n);
  sky.setAttribute('viewBox', `0 0 ${n} ${n}`);
  const paths = lines.map((l) => shape('line', { class: 'path', ...ends(spot(l.a), spot(l.b)) }));
  inks = lines.map((l) => shape('line', { class: 'ink', pathLength: 1, ...ends(spot(l.a), spot(l.b)) }));
  arrows = lines.map((l) => {
    if (!l.one) return null;
    const [x1, y1] = spot(l.a), [x2, y2] = spot(l.b), turn = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
    return shape('polygon', { class: 'arrow', points: '-0.11,-0.11 0.13,0 -0.11,0.11', transform: `translate(${(x1 + x2) / 2} ${(y1 + y2) / 2}) rotate(${turn})` });
  });
  rope = shape('line', { class: 'rope off' });
  sky.replaceChildren(...paths, ...inks, rope, ...arrows.filter(Boolean));
  stars = new Map(game.stars.map((star, i) => {
    const button = document.createElement('button'), [x, y] = spot(star);
    button.type = 'button';
    button.style.left = `${x / n * 100}%`;
    button.style.top = `${y / n * 100}%`;
    button.style.setProperty('--i', i);
    button.addEventListener('click', (e) => { if (e.detail === 0) go(star); }); // 포인터는 아래의 drag가 맡는다
    return [star, button];
  }));
  board.replaceChildren(sky, ...stars.values());
  draw();
  say('시작할 별을 고르세요');
}
const say = (text) => { $('note').textContent = text; };

function draw() {
  const at = here(game);
  for (const [star, button] of stars) {
    button.className = ['star', game.trail.includes(star) ? 'seen' : '', star === at ? 'here' : ''].filter(Boolean).join(' ');
    button.tabIndex = star === cursor ? 0 : -1;
    const left = game.lines.filter((l, k) => !game.drawn.includes(k) && (l.a === star || l.b === star)).length;
    button.ariaLabel = `${Math.floor(star / game.n) + 1}행 ${star % game.n + 1}열 별, 남은 선 ${left}개${star === at ? ', 지금 자리' : lineTo(game, star) >= 0 ? ', 갈 수 있음' : ''}`;
  }
  inks.forEach((el, k) => {
    const on = game.drawn.includes(k);
    el.setAttribute('class', on ? 'ink on' : 'ink');
    arrows[k]?.setAttribute('class', on ? 'arrow on' : 'arrow');
  });
  board.classList.toggle('won', game.over);
  $('count').textContent = `${level + 1}단계/${LEVELS.length} · 남은 선 ${game.lines.length - game.drawn.length}`;
}

// 별을 눌렀거나 끌고 지나갔다
function go(star) {
  if (!menu.playing || game.over) return;
  cursor = star;
  const from = here(game), result = visit(game, star);
  if (result === 'line') { // 걸어간 방향으로 그어지게
    const el = inks[game.drawn.at(-1)];
    for (const [k, v] of Object.entries(ends(spot(from), spot(star)))) el.setAttribute(k, v);
  }
  draw();
  stars.get(star).focus();
  if (result === 'start') say('여기서 시작해요');
  else if (result === 'line') say(stuck(game) ? '막혔어요. 되돌려 보세요' : `갈 수 있는 별 ${waysOut(game)}곳`);
  else if (star !== from) say(game.lines.some((l, k) => l.one && l.a === star && l.b === from && !game.drawn.includes(k)) ? '화살표 반대로는 못 가요' : '남은 선이 없는 곳이에요');
  if (!game.over) return;
  pull = null;
  rope.setAttribute('class', 'rope off');
  say('별자리를 그렸어요!');
  cleared = Math.max(cleared, saveBest(KEY, level + 1));
  setTimeout(finish, 1200, round); // 다 그린 별자리를 볼 시간
}
function finish(id) {
  if (id !== round || !menu.playing) return;
  const done = level + 1, last = done === LEVELS.length, text = `선 ${game.lines.length}개를 한붓에 그렸어요`;
  level = last ? 0 : done;
  offer();
  menu.end(last ? '모든 별자리를 그렸어요' : `${done}단계 완료`, text, last ? '처음부터' : '다음 단계');
}

// ── 끌기 ──
const near = ([x, y], far) => {
  const star = game.stars.find((s) => Math.hypot(spot(s)[0] - x, spot(s)[1] - y) <= far);
  return star ?? -1;
};
function letGo() {
  pull = null;
  rope.setAttribute('class', 'rope off');
}
// ── 메뉴와 키 ──
function toward(from, [dx, dy]) { // 그 방향에서 가장 가까운 별
  const [x, y] = spot(from);
  let best = from, least = Infinity;
  for (const s of game.stars) {
    const along = (spot(s)[0] - x) * dx + (spot(s)[1] - y) * dy, aside = Math.abs((spot(s)[0] - x) * dy) + Math.abs((spot(s)[1] - y) * dx);
    if (along > 0 && along + aside * 2 < least) { least = along + aside * 2; best = s; }
  }
  return best;
}
const menu = createMenu({
  auto: false,
  start() {
    level = Number(pick.value) - 1;
    begin();
    stars.get(cursor).focus();
  },
  pause() {
    letGo();
    offer();
    return `${level + 1}단계 · 남은 선 ${game.lines.length - game.drawn.length}개`;
  },
  resume() {
    if (game.over) finish(round);
    else stars.get(cursor).focus();
  },
  key(code, repeat) {
    if (game.over) return;
    if (code === 'KeyZ' && undo(game)) {
      letGo();
      draw();
      say(game.trail.length ? '되돌렸어요' : '시작할 별을 고르세요');
    }
    if (code === 'KeyR' && !repeat) {
      begin();
      stars.get(cursor).focus();
    }
    if (!STEP[code]) return;
    cursor = toward(cursor, STEP[code]);
    draw();
    stars.get(cursor).focus();
  },
});
drag(board, menu, {
  down(p) {
    const at = [p.x * game.n, p.y * game.n], star = near(at, TOUCH);
    if (star < 0 || game.over) return;
    go(star);
    if (star === here(game) && !game.over) pull = at;
  },
  move(p) {
    if (!pull) return;
    const to = [p.x * game.n, p.y * game.n], from = pull, steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.1);
    for (let k = 1; k <= steps && pull; k++) { // 빠르게 끌어도 사이의 별을 지나치지 않게
      const star = near([from[0] + (to[0] - from[0]) * k / steps, from[1] + (to[1] - from[1]) * k / steps], PASS);
      if (star >= 0 && lineTo(game, star) >= 0) go(star);
    }
    if (!pull) return; // 다 그렸다
    pull = to;
    for (const [k, v] of Object.entries(ends(spot(here(game)), to))) rope.setAttribute(k, v);
    rope.setAttribute('class', 'rope');
  },
  up: letGo,
  cancel: letGo, // 이미 그은 선은 한 수씩이므로 남긴다
}, [1, 1]);
offer();
begin();
