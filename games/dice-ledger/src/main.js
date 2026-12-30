import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { BOXES, ROLLS, BONUS_AT, BONUS, newGame, roll, toggleHold, write, upper, bonus, total } from './game.js';

const $ = (id) => document.getElementById(id);
const KEY = 'dice-ledger-best-v1';
const PIPS = [[], [4], [2, 6], [2, 4, 6], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]; // 3×3에서 눈이 찍히는 자리

let game = newGame();
let cursor = 0;
let motion = Array(5).fill(''); // 마지막으로 굴러간 동작의 이름
let round = 0;
let best = readBest(KEY), record = best;

const make = (tag, name, ...children) => {
  const el = document.createElement(tag);
  el.className = name;
  el.append(...children);
  return el;
};
const dice = Array.from({ length: 5 }, (_, i) => {
  const tag = make('span', 'tag', '남김');
  const pips = Array.from({ length: 9 }, () => make('span', 'pip'));
  const button = make('button', 'die', ...pips, tag);
  button.type = 'button';
  button.addEventListener('click', () => hold(i));
  return { button, pips, tag };
});
$('dice').append(...dice.map((d) => d.button));
const boxes = BOXES.map(({ name, help }, i) => {
  const score = make('span', 'score');
  const button = make('button', 'box', make('span', 'name', name), make('span', 'rule', help), score);
  button.type = 'button';
  button.addEventListener('click', () => put(i));
  return { button, score };
});
$('list').append(...boxes.map((b) => b.button));

function draw() {
  const focused = document.activeElement === $('roll'); // 굴리기 버튼이 잠기면 초점을 잃는다
  dice.forEach(({ button, pips, tag }, i) => {
    const value = game.dice[i], held = game.held[i];
    button.className = `die ${motion[i]}${held ? ' held' : ''}${game.rolls ? '' : ' idle'}`;
    button.ariaPressed = String(held);
    button.ariaLabel = `주사위 ${value}${held ? ', 남김' : ''}`;
    pips.forEach((pip, k) => { pip.className = `pip${PIPS[value].includes(k) ? ' on' : ''}`; });
    tag.hidden = !held;
  });
  boxes.forEach(({ button, score }, i) => {
    const { name, help, score: rate } = BOXES[i], done = game.boxes[i] !== null;
    const points = done ? game.boxes[i] : game.rolls ? rate(game.dice) : null;
    button.className = `box${done ? ' done' : ''}`;
    button.tabIndex = i === cursor ? 0 : -1;
    button.ariaLabel = `${name}, ${done ? `${points}점 적음` : points === null ? `비어 있음, ${help}` : `지금 적으면 ${points}점`}`;
    score.textContent = points === null ? '' : String(points);
  });
  $('sum').textContent = `위 칸 합 ${upper(game)} / ${BONUS_AT}${bonus(game) ? ` · 보너스 +${BONUS}` : ` (채우면 +${BONUS})`} · 총점 ${total(game)}`;
  const left = ROLLS - game.rolls;
  $('roll').textContent = `굴리기 (${left}번 남음)`;
  $('roll').disabled = game.over || !left || game.held.every(Boolean);
  if (focused && $('roll').disabled && !game.over) {
    cursor = game.boxes.indexOf(null);
    boxes.forEach(({ button }, i) => { button.tabIndex = i === cursor ? 0 : -1; });
    boxes[cursor].button.focus();
  }
  const filled = game.boxes.filter((v) => v !== null).length;
  const guide = game.over ? '장부를 다 채웠어요' : !game.rolls ? '주사위를 굴리세요' : left ? '남길 것을 고르거나 칸에 적으세요' : '칸을 골라 적으세요';
  $('hud').textContent = `${filled} / 12칸${best ? ` · 최고 ${best}점` : ''}\n${guide}`;
}

function throwDice() {
  if (!menu.playing || !roll(game)) return;
  motion = motion.map((name, i) => (game.held[i] ? name : name === 'roll0' ? 'roll1' : 'roll0'));
  draw();
}
function hold(i) {
  if (menu.playing && toggleHold(game, i)) draw();
}
function put(i) {
  if (!menu.playing) return;
  cursor = i;
  const done = write(game, i);
  if (game.over && done) {
    best = saveBest(KEY, total(game));
    setTimeout(finish, 900, ++round); // 마지막 점수를 볼 시간
  }
  draw();
  if (done) $('roll').focus();
}
function finish(id) {
  if (id !== round || !menu.playing) return;
  const score = total(game);
  menu.end('장부를 다 채웠어요', `${score}점 · ${score > record ? '새 기록!' : `최고 ${best}점`}`);
}
$('roll').addEventListener('click', throwDice);

const focus = () => ($('roll').disabled ? boxes[cursor].button : $('roll')).focus();
const STEP = { ArrowLeft: -6, ArrowRight: 6, ArrowUp: -1, ArrowDown: 1 };
const menu = createMenu({
  auto: false,
  start() {
    best = record = readBest(KEY);
    game = newGame();
    motion.fill('');
    cursor = 0;
    round++;
    draw();
    focus();
  },
  pause: () => `${game.boxes.filter((v) => v !== null).length} / 12칸 · 총점 ${total(game)}`,
  resume() {
    focus();
    if (game.over) finish(round);
  },
  key(code, repeat) {
    const step = STEP[code];
    if (step) {
      const to = cursor + step;
      if (to < 0 || to > 11 || (Math.abs(step) === 1 && (to / 6 | 0) !== (cursor / 6 | 0))) return;
      cursor = to;
      draw();
      boxes[cursor].button.focus();
    } else if (repeat) return;
    else if (code === 'KeyR') throwDice();
    else if (/^Digit[1-5]$/.test(code)) hold(code.at(-1) - 1);
  },
});
draw();
