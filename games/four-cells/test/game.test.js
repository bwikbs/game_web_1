import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, suit, rank, isRed, picked, limit, canMove, move, undo, stuck } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

const card = (text) => '♠♥♣♦'.indexOf(text.at(-1)) * 13 + ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'].indexOf(text.slice(0, -1));
const cards = (text) => text.split(' ').filter(Boolean).map(card);
const table = (columns, free = '', home = [0, 0, 0, 0]) => ({
  ...newGame(seeded(1)), columns: Array.from({ length: 8 }, (_, i) => cards(columns[i] ?? '')),
  free: Array.from({ length: 4 }, (_, i) => cards(free)[i] ?? null), home,
});
const column = (i, at = 0) => ({ pile: 'column', i, at }), free = (i) => ({ pile: 'free', i }), home = { pile: 'home' };
const all = (g) => [...g.columns.flat(), ...g.free.filter((c) => c !== null), ...g.home.flatMap((n, s) => Array.from({ length: n }, (_, k) => s * 13 + k))].sort((a, b) => a - b);
const DECK = Array.from({ length: 52 }, (_, i) => i);
const filler = ['K♠', 'K♥', 'K♣', 'K♦', 'Q♠', 'Q♥', 'Q♣', 'Q♦']; // 빈 줄이 생기지 않게 채운다

test('카드의 무늬, 수, 색', () => {
  assert.deepEqual([suit(card('10♥')), rank(card('10♥')), isRed(card('10♥'))], [1, 10, true]);
  assert.deepEqual([suit(card('K♣')), rank(card('K♣')), isRed(card('K♣'))], [2, 13, false]);
});

test('52장을 겹침 없이 7·7·7·7·6·6·6·6으로 나눈다', () => {
  const game = newGame(seeded(9));
  assert.deepEqual(game.columns.map((c) => c.length), [7, 7, 7, 7, 6, 6, 6, 6]);
  assert.deepEqual(all(game), DECK);
});

test('한 번에 옮길 수 있는 장수', () => {
  assert.equal(limit(table(filler), false), 5);
  const game = table(filler.slice(0, 7), 'A♠ A♥');
  assert.equal(limit(game, false), 6);
  assert.equal(limit(game, true), 3);
  const long = table(['9♠ 8♥ 7♠ 6♥', '10♥', ...filler.slice(0, 5)], 'A♠ A♥');
  assert.equal(canMove(long, column(0, 0), column(7)), false, '줄을 통째로 빈 줄로 옮기지 않는다');
  assert.ok(canMove(long, column(0, 1), column(7)), '빈 줄로는 세 장까지');
  assert.ok(canMove(long, column(0, 0), column(1)), '다른 줄로는 네 장');
  const over = table(['K♣ 9♠ 8♥ 7♠ 6♥', '10♥', ...filler.slice(0, 5)], 'A♠ A♥');
  assert.equal(canMove(over, column(0, 1), column(7)), false, '빈 줄로 네 장은 안 된다');
});

test('색이 같거나 순서가 틀리면 집지도 놓지도 못한다', () => {
  const game = table(['9♠ 8♣', '9♠ 7♥', '9♠ 8♦', '9♥', '10♠', '9♣']);
  assert.equal(picked(game, column(0)), null);
  assert.equal(picked(game, column(1)), null);
  assert.deepEqual(picked(game, column(2)), cards('9♠ 8♦'));
  assert.equal(picked(game, column(7)), null);
  assert.equal(picked(game, free(0)), null);
  assert.equal(canMove(game, column(0, 1), column(5)), false, '같은 색');
  assert.equal(canMove(game, column(1, 1), column(5)), false, '하나 차이가 아님');
  assert.ok(canMove(game, column(0, 1), column(3)));
  assert.equal(canMove(game, column(3), column(3)), false, '제자리');
});

test('완성 더미는 A부터 무늬별로', () => {
  const game = table(['2♠ A♠', 'A♥', '2♥']);
  assert.equal(move(game, column(2), home), false);
  assert.ok(move(game, column(0, 1), home));
  assert.ok(move(game, column(0), home));
  assert.deepEqual(game.home, [2, 0, 0, 0]);
  assert.equal(move(game, column(2), home), false, '다른 무늬의 A는 소용없다');
});

test('빈칸에는 한 장만, 비어 있을 때만', () => {
  const game = table(['9♠ 8♦', '3♣'], 'K♠');
  assert.equal(move(game, column(1), free(0)), false);
  assert.equal(move(game, column(0), free(1)), false);
  assert.equal(move(game, free(0), free(1)), false);
  assert.ok(move(game, column(1), free(1)));
  assert.ok(move(game, free(1), column(1)));
});

test('여러 장을 옮겨도 되돌리기 한 번', () => {
  const game = table(['3♣ 9♠ 8♦ 7♠', '10♥']), before = structuredClone(game);
  assert.equal(undo(game), false);
  assert.ok(move(game, column(0, 1), column(1)));
  assert.deepEqual(game.columns[1], cards('10♥ 9♠ 8♦ 7♠'));
  assert.equal(game.moves, 1);
  assert.ok(undo(game));
  assert.deepEqual(game, before);
});

test('무작위로 옮기고 되돌려도 언제나 52장', () => {
  const random = seeded(6), pick = (n) => Math.floor(random() * n);
  for (let n = 0; n < 100; n++) {
    const game = newGame(random), start = structuredClone(game);
    for (let k = 0; k < 300; k++) {
      const i = pick(8), from = random() < 0.3 ? free(pick(4)) : column(i, Math.max(0, game.columns[i].length - 1 - pick(3)));
      move(game, from, [home, free(pick(4)), column(pick(8))][pick(3)]);
      if (random() < 0.05) undo(game);
    }
    assert.deepEqual(all(game), DECK);
    if (n < 10 && !game.over) { while (undo(game)); assert.deepEqual(game, start); }
  }
});

test('마지막 카드를 올리면 끝난다', () => {
  const game = table(['K♦'], '', [13, 13, 13, 12]);
  assert.ok(move(game, column(0), home));
  assert.ok(game.over);
  assert.equal(undo(game), false);
  assert.equal(stuck(game), false);
});

test('움직일 수 없는 판', () => {
  const blocked = ['3♠', '3♣', '5♠', '5♣', '7♠', '7♣', '9♠', '9♣'];
  assert.equal(stuck(table(blocked, 'J♠ J♣ K♠ K♣')), true);
  assert.equal(stuck(table(blocked, 'J♠ J♣ K♠')), false);
  assert.equal(stuck(table(blocked, 'J♠ J♣ K♠ 2♥')), false);
  assert.equal(stuck(newGame(seeded(2))), false);
});

// ── 화면 ──
test('카드를 두 번 눌러 모두 올리면 이기고 기록이 남는다', async () => {
  // 줄마다 큰 수부터 놓여 차례로 올릴 수 있는 판이 나오도록 섞기를 거꾸로 푼다
  const want = DECK.map((k) => (k % 4) * 13 + 12 - (k >> 2)), deck = [...DECK], values = [];
  for (let i = 51; i > 0; i--) {
    const j = deck.indexOf(want[i]);
    values.push((j + 0.5) / (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const page = await openPage(new URL('../', import.meta.url)), { $ } = page, original = Math.random;
  const last = (i) => $('board').querySelectorAll('.column')[i].children.at(-1);
  try {
    Math.random = () => values.shift();
    page.press('Enter');
    Math.random = original;
    page.tap(last(0)); // 스페이드 A를 빈칸에 두었다가 되돌린다
    page.tap($('board').querySelectorAll('.slot')[0]);
    assert.match($('hud').textContent, /^이동 1/);
    page.press('KeyZ');
    assert.match($('hud').textContent, /^이동 0/);
    for (let k = 51; k >= 0; k--) { page.tap(last(k % 8)); page.tap(last(k % 8)); }
    assert.match($('hud').textContent, /^이동 52/);
    page.run(1);
    assert.equal($('title').textContent, '모두 정리했어요');
    assert.match($('message').textContent, /52번 이동 · 새 기록!/);
    assert.equal(page.store.get('four-cells-best-v1'), '52');
  } finally { Math.random = original; page.close(); }
});
