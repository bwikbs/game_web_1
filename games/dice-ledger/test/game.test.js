import test from 'node:test';
import assert from 'node:assert/strict';
import { BOXES, newGame, roll, toggleHold, write, upper, bonus, total } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

const score = (name, text) => BOXES.find((b) => b.name === name).score(text.split(' ').map(Number));

test('채점표', () => {
  for (const [dice, name, points] of [
    ['1 2 3 4 4', '작은 줄', 15], ['1 2 3 4 4', '큰 줄', 0],
    ['2 3 4 5 6', '작은 줄', 15], ['2 3 4 5 6', '큰 줄', 30], ['5 4 3 2 1', '큰 줄', 30],
    ['6 6 6 6 6', '포카드', 30], ['6 6 6 6 6', '풀하우스', 0], ['6 6 6 6 6', '다섯 쌍둥이', 50],
    ['3 3 3 5 5', '풀하우스', 19], ['1 1 2 2 2', '풀하우스', 8], ['3 3 3 5 6', '풀하우스', 0],
    ['1 3 4 5 6', '작은 줄', 15], ['1 3 4 5 6', '큰 줄', 0], ['1 2 3 5 6', '작은 줄', 0],
    ['2 2 2 2 5', '포카드', 13], ['2 2 2 5 5', '포카드', 0], ['2 2 2 2 5', '다섯 쌍둥이', 0],
    ['1 2 3 5 6', '초이스', 17], ['3 3 1 3 5', '3의 합', 9], ['3 3 1 3 5', '6의 합', 0],
  ]) assert.equal(score(name, dice), points, `${dice} ${name}`);
});

test('첫 굴림 전에는 못 적고 못 남긴다', () => {
  const game = newGame(seeded(1));
  assert.equal(write(game, 0), false);
  assert.equal(toggleHold(game, 0), false);
  assert.deepEqual([game.boxes[0], game.held[0]], [null, false]);
});

test('세 번까지 굴리고, 남긴 것은 그대로다', () => {
  const game = newGame(seeded(2));
  assert.ok(roll(game));
  assert.ok(toggleHold(game, 1) && toggleHold(game, 3));
  const kept = [game.dice[1], game.dice[3]];
  assert.ok(roll(game) && roll(game));
  assert.deepEqual([game.dice[1], game.dice[3]], kept);
  assert.ok(game.dice.every((d) => d >= 1 && d <= 6));
  assert.equal(roll(game), false);
  assert.equal(toggleHold(game, 0), false);
});

test('다섯을 모두 남기면 못 굴린다', () => {
  const game = newGame(seeded(3));
  roll(game);
  for (let i = 0; i < 5; i++) toggleHold(game, i);
  assert.equal(roll(game), false);
  toggleHold(game, 0);
  assert.ok(roll(game));
});

test('적으면 남김이 풀리고 같은 칸에 다시 못 적는다', () => {
  const game = newGame(seeded(4));
  roll(game);
  toggleHold(game, 2);
  assert.ok(write(game, 6));
  assert.deepEqual([game.held.includes(true), game.rolls], [false, 0]);
  roll(game);
  const before = game.boxes[6];
  assert.equal(write(game, 6), false);
  assert.equal(game.boxes[6], before);
  assert.equal(game.rolls, 1);
});

test('보너스는 63부터', () => {
  const game = newGame();
  game.boxes = [2, 6, 9, 12, 15, 18, null, null, null, null, null, 50];
  assert.deepEqual([upper(game), bonus(game), total(game)], [62, 0, 112]);
  game.boxes[0] = 3;
  assert.deepEqual([upper(game), bonus(game), total(game)], [63, 35, 148]);
});

test('열두 칸을 채우면 끝난다', () => {
  const game = newGame(seeded(5));
  for (let i = 0; i < 12; i++) {
    assert.equal(game.over, false);
    roll(game);
    assert.ok(write(game, i));
  }
  assert.ok(game.over);
  assert.equal(roll(game), false);
});

// ── 화면 ──
test('초점을 잃지 않고 한 판을 마치면 기록이 남고, 새 판은 비어 있다', async () => {
  const page = await openPage(new URL('../', import.meta.url)), { $ } = page;
  const boxes = $('list').children, focused = () => page.document.activeElement;
  try {
    page.press('Enter');
    assert.equal(focused(), $('roll'));
    for (let i = 0; i < 12; i++) {
      for (let k = 0; k < 3; k++) page.press('Enter');
      assert.ok($('roll').disabled);
      assert.equal(focused(), boxes[i], '굴리기가 잠기면 첫 빈 칸으로');
      page.press('Enter');
      if (i < 11) assert.equal(focused(), $('roll'), '적고 나면 굴리기로');
    }
    page.run(1);
    assert.equal($('title').textContent, '장부를 다 채웠어요');
    const points = $('message').textContent.match(/^(\d+)점 · 새 기록!/)[1];
    assert.equal(page.store.get('dice-ledger-best-v1'), points);
    page.run(0.6);
    page.tap($('start'));
    assert.match($('sum').textContent, /총점 0$/);
    assert.ok(boxes.every((b) => !b.classList.contains('done')));
  } finally { page.close(); }
});
