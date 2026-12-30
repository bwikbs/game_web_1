import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { SUITS, RANKS, suit, rank, isRed, newGame, picked, limit, canMove, move, undo, stuck } from './game.js';

const $ = (id) => document.getElementById(id);
const KEY = 'four-cells-best-v1';
const NAMES = ['스페이드', '하트', '클로버', '다이아'];
const glyph = (s) => SUITS[s] + '\uFE0E'; // FE0E: 그림 문자가 아니라 글자로

let game = newGame();
let cursor = { row: 1, i: 0, at: 0 }; // row 0: 빈칸 0~3과 완성 더미 4~7, 1: 여덟 줄
let held = null;                      // 집은 자리 (game.js의 from)
let note = '', shaking = false;
let round = 0;
let best = readBest(KEY), record = best;

// ── 그리기: 카드 수가 바뀌므로 다시 만들고 초점을 되살린다 ──
const span = (name, text) => {
  const el = document.createElement('span');
  el.className = name;
  el.textContent = text;
  return el;
};
const place = ({ row, i, at }) => (row ? { pile: 'column', i, at } : i < 4 ? { pile: 'free', i } : { pile: 'home', i: i - 4 });
const same = (a, b) => a.pile === b.pile && a.i === b.i && a.at === b.at;
const here = (pos) => pos.row === cursor.row && pos.i === cursor.i && pos.at === cursor.at;

function spot(pos, card, label, mark = '') {
  const button = document.createElement('button'), at = place(pos);
  button.type = 'button';
  button.tabIndex = here(pos) ? 0 : -1;
  button.addEventListener('click', () => press(pos));
  if (card === null) {
    button.className = 'slot';
    button.textContent = mark;
    button.ariaLabel = `${label} 비어 있음`;
    return button;
  }
  const on = held && at.pile === held.pile && at.i === held.i && (at.pile === 'free' || at.at >= held.at);
  const royal = rank(card) > 10;
  button.className = `card${isRed(card) ? ' red' : ''}${royal ? ' royal' : ''}${on ? ' held' : ''}${shaking && here(pos) ? ' shake' : ''}`;
  button.ariaLabel = `${label} ${NAMES[suit(card)]} ${RANKS[rank(card) - 1]}`;
  button.ariaPressed = String(Boolean(on));
  button.append(span('corner', RANKS[rank(card) - 1] + glyph(suit(card))), span('face', royal ? RANKS[rank(card) - 1] : glyph(suit(card))));
  return button;
}
function draw() {
  const focused = $('board').contains(document.activeElement);
  const top = document.createElement('div'), columns = document.createElement('div');
  top.className = 'row top';
  columns.className = 'row columns';
  game.free.forEach((card, i) => top.append(spot({ row: 0, i, at: 0 }, card, `빈칸 ${i + 1}`)));
  game.home.forEach((n, s) => top.append(spot({ row: 0, i: s + 4, at: 0 }, n ? s * 13 + n - 1 : null, `완성 더미 ${NAMES[s]}`, glyph(s))));
  game.columns.forEach((cards, i) => {
    const column = document.createElement('div');
    column.className = 'column';
    column.style.setProperty('--n', Math.max(1, cards.length - 1));
    if (!cards.length) column.append(spot({ row: 1, i, at: 0 }, null, `${i + 1}번 줄`));
    cards.forEach((card, at) => {
      const button = spot({ row: 1, i, at }, card, `${i + 1}번 줄`);
      button.style.setProperty('--k', at);
      column.append(button);
    });
    columns.append(column);
  });
  $('board').replaceChildren(top, columns);
  shaking = false;
  if (focused) focus();
  const text = note || (stuck(game) ? '움직일 카드가 없어요. 되돌리거나 새 판을 고르세요' : '');
  $('hud').textContent = `이동 ${game.moves}${best ? ` · 최고 ${best}` : ''}${text && '\n' + text}`;
}
function focus() { $('board').querySelector('[tabindex="0"]')?.focus(); }
const bottom = (i) => Math.max(0, game.columns[i].length - 1);

// ── 집고 놓기 ──
function why(from, to) { // 옮길 수 없는 까닭
  const n = picked(game, from).length;
  if (to.pile === 'home') return n > 1 ? '완성 더미에는 한 장씩 올려요' : '무늬별로 A부터 차례로 올려요';
  if (to.pile === 'free') return n > 1 ? '빈칸에는 한 장만 놓아요' : from.pile === 'free' ? '이미 빈칸에 있어요' : '빈칸이 차 있어요';
  const empty = !game.columns[to.i].length;
  if (empty && from.at === 0) return '줄을 통째로 옮길 필요는 없어요';
  return n > limit(game, empty) ? `지금은 한 번에 ${limit(game, empty)}장까지` : '색이 다르고 하나 큰 카드 아래로';
}
function press(pos) {
  if (!menu.playing || game.over) return;
  cursor = pos;
  note = '';
  const at = place(pos), cards = at.pile === 'home' ? null : picked(game, at);
  if (held && same(held, at)) { // 다시 누르면 올리거나 내려놓는다
    move(game, held, { pile: 'home' });
    held = null;
  } else if (held && move(game, held, at)) {
    held = null;
    if (pos.row) cursor = { ...pos, at: bottom(pos.i) };
  } else {
    if (held && !(at.pile === held.pile && at.i === held.i)) note = why(held, at);
    if (cards) held = at;
    else if (!note && at.pile === 'column' && game.columns[at.i].length) {
      note = '이어진 카드만 집을 수 있어요';
      shaking = true;
    }
  }
  after();
}
function after() {
  if (cursor.row) cursor.at = Math.min(cursor.at, bottom(cursor.i));
  if (game.over) {
    best = saveBest(KEY, game.moves, true);
    setTimeout(finish, 900, ++round); // 마지막 카드를 볼 시간
  }
  draw();
}
function finish(id) {
  if (id !== round || !menu.playing) return;
  menu.end('모두 정리했어요', `${game.moves}번 이동 · ${!record || game.moves < record ? '새 기록!' : `최고 ${best}번`}`);
}

function steer(code) {
  const { row, i, at } = cursor;
  if (code === 'ArrowLeft' || code === 'ArrowRight') {
    const to = i + (code === 'ArrowLeft' ? -1 : 1);
    if (to >= 0 && to < 8) cursor = { row, i: to, at: row ? Math.min(at, bottom(to)) : 0 };
  } else if (code === 'ArrowUp') {
    if (row) cursor = at ? { row, i, at: at - 1 } : { row: 0, i, at: 0 };
  } else cursor = row ? { row, i, at: Math.min(at + 1, bottom(i)) } : { row: 1, i, at: bottom(i) };
}
const menu = createMenu({
  auto: false,
  start() {
    best = record = readBest(KEY);
    game = newGame();
    held = null;
    note = '';
    cursor = { row: 1, i: 0, at: bottom(0) };
    round++;
    draw();
    focus();
  },
  pause: () => `이동 ${game.moves}번 · 남은 카드 ${52 - game.home.reduce((a, b) => a + b, 0)}장`,
  resume() {
    focus();
    if (game.over) finish(round);
  },
  key(code) {
    if (code.startsWith('Arrow')) {
      steer(code);
      draw();
      focus();
    } else if (code === 'KeyZ' && !game.over) {
      note = undo(game) ? '' : '되돌릴 것이 없어요';
      held = null;
      after();
    }
  },
});
draw();
