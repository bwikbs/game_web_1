import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { LEVELS } from './levels.js';
import { CAP, newGame, tap, undo, topRun, sealed, stuck } from './game.js';

const $ = (id) => document.getElementById(id);
const board = $('board'), pick = $('level');
const KEY = 'potion-sort-best-v1'; // 깬 단계 수
const COLORS = { A: ['빨강', '●'], B: ['파랑', '▲'], C: ['노랑', '★'], D: ['초록', '■'], E: ['보라', '◆'], F: ['하늘', '○'], G: ['분홍', '✚'], H: ['갈색', '▼'] };
const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

let cleared = readBest(KEY);
let level = Math.min(cleared, LEVELS.length - 1);
let game, tubes = [], cols = 1, cursor = 0;
let round = 0; // 끝난 판의 setTimeout이 새 판을 끝내지 않게

// ── 단계 고르기: 깬 단계의 다음까지 ──
const options = LEVELS.map((_, i) => {
  const option = document.createElement('option');
  option.value = String(i + 1);
  option.textContent = `${i + 1}단계`;
  return option;
});
pick.append(...options);
function offer() {
  options.forEach((o, i) => { o.disabled = i > cleared; });
  pick.value = String(level + 1);
}

// ── 판 ──
function begin() {
  round++;
  game = newGame(level);
  cursor = 0;
  cols = Math.ceil(game.tubes.length / 2);
  board.style.setProperty('--cols', cols);
  board.style.setProperty('--ratio', `${cols}/5.4`);
  tubes = game.tubes.map((_, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.style.setProperty('--i', i);
    button.addEventListener('click', () => press(i));
    return button;
  });
  board.replaceChildren(...tubes);
  draw();
  say('');
}
const say = (text) => { $('note').textContent = text; };

// fresh: 방금 부은 { to, n }. 그 칸만 차오른다
function draw(fresh) {
  tubes.forEach((button, i) => {
    const tube = game.tubes[i], picked = game.picked === i;
    button.className = ['tube', picked ? 'picked' : '', sealed(tube) ? 'sealed' : ''].filter(Boolean).join(' ');
    button.ariaPressed = String(picked);
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${i + 1}번 병, ${tube.length ? `위부터 ${tube.map((c) => COLORS[c][0]).reverse().join(' ')}` : '비었음'}${sealed(tube) ? ', 완성' : ''}`;
    button.replaceChildren(...tube.map((c, k) => {
      const dose = document.createElement('span');
      dose.className = `dose ${c}${fresh?.to === i && k >= tube.length - fresh.n ? ' fresh' : ''}`;
      dose.textContent = COLORS[c][1];
      return dose;
    }));
  });
  board.classList.toggle('won', game.over);
  $('count').textContent = `${level + 1}단계/${LEVELS.length} · ${game.history.length}번`;
}

function press(i) {
  if (!menu.playing || game.over) return;
  cursor = i;
  const result = tap(game, i), tube = game.tubes[i], last = game.history.at(-1);
  draw(result === 'pour' ? { to: i, n: last[2] } : undefined);
  if (result === 'pick') say(`${COLORS[tube.at(-1)][0]} ${topRun(tube)}칸을 골랐어요`);
  else if (result === 'drop') say('내려놓았어요');
  else if (result === 'pour') say(stuck(game) ? '막혔어요. 되돌려 보세요' : `${COLORS[tube.at(-1)][0]} ${last[2]}칸 부음`);
  else say(tube.length ? '완성한 병이에요' : '빈 병이에요');
  if (!game.over) return;
  say('모두 나눴어요!');
  cleared = Math.max(cleared, saveBest(KEY, level + 1));
  setTimeout(finish, 1100, round); // 다 나눈 병을 볼 시간
}
function finish(id) {
  if (id !== round || !menu.playing) return;
  const done = level + 1, last = done === LEVELS.length, steps = `${game.history.length}번 부었어요`;
  level = last ? 0 : done;
  offer();
  menu.end(last ? '모든 물약을 나눴어요' : `${done}단계 완료`, steps, last ? '처음부터' : '다음 단계');
}

const menu = createMenu({
  auto: false,
  start() {
    level = Number(pick.value) - 1;
    begin();
    tubes[cursor].focus();
  },
  pause() {
    offer();
    return `${level + 1}단계 · ${game.history.length}번 부음`;
  },
  resume() {
    if (game.over) finish(round);
    else tubes[cursor].focus();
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
      tubes[cursor].focus();
    }
    if (!STEP[code]) return;
    const [dx, dy] = STEP[code], x = cursor % cols + dx, to = cursor + dx + dy * cols;
    if (x < 0 || x >= cols || to < 0 || to >= tubes.length) return;
    cursor = to;
    tubes.forEach((button, i) => { button.tabIndex = i === cursor ? 0 : -1; });
    tubes[cursor].focus();
  },
});
offer();
begin();
