import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, newGame, neighbors, open, toggleFlag, flagsLeft, update, record } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

test('첫 칸 둘레는 비고, 지뢰 수와 숫자가 맞다', () => {
  for (const [level, { w, h, mines }] of Object.entries(LEVELS)) {
    for (const first of [0, w - 1, w * (h - 1), w * h - 1, (h >> 1) * w + (w >> 1)]) {
      for (let seed = 0; seed < 100; seed++) {
        const game = newGame(level, seeded(seed));
        assert.ok(open(game, first));
        assert.equal(game.cells.filter((c) => c.mine).length, mines);
        assert.equal(game.cells[first].around, 0);
        assert.ok(!game.cells[first].mine);
        game.cells.forEach((c, i) => {
          const x = i % w, y = Math.floor(i / w);
          const count = game.cells.filter((o, j) => o.mine && j !== i && Math.abs(j % w - x) <= 1 && Math.abs(Math.floor(j / w) - y) <= 1).length;
          assert.equal(c.around, count);
        });
      }
    }
  }
});

test('줄 끝 칸의 이웃은 반대편으로 넘어가지 않는다', () => {
  const game = newGame('small');
  assert.deepEqual(neighbors(game, 0), [1, 9, 10]);
  assert.deepEqual(neighbors(game, 17), [7, 8, 16, 25, 26]);
  assert.deepEqual(neighbors(game, 80), [70, 71, 79]);
  assert.equal(neighbors(game, 40).length, 8);
});

test('깃발 칸은 눌러도, 연쇄로도 열리지 않는다', () => {
  const game = newGame('small', seeded(1));
  assert.ok(toggleFlag(game, 1));
  assert.equal(flagsLeft(game), 9);
  assert.equal(open(game, 1), false);
  assert.equal(game.placed, false);
  open(game, 0);
  assert.equal(game.cells[1].open, false);
  assert.equal(game.cells[9].open, true);
  assert.equal(toggleFlag(game, 0), false, '열린 칸에는 꽂지 못한다');
  toggleFlag(game, 1);
  assert.ok(open(game, 1));
});

test('지뢰 아닌 칸을 모두 열면 깃발과 상관없이 이긴다', () => {
  const game = newGame('big', seeded(2));
  open(game, 0);
  game.cells.forEach((c, i) => { if (!c.mine) { assert.equal(game.won, game.over); open(game, i); } });
  assert.ok(game.won && game.over);
  assert.equal(flagsLeft(game), 40);
});

test('지뢰를 열면 끝나고 그 뒤로 바뀌지 않는다', () => {
  const game = newGame('small', seeded(3));
  open(game, 0);
  const mine = game.cells.findIndex((c) => c.mine);
  assert.ok(open(game, mine));
  assert.deepEqual([game.over, game.won, game.hit], [true, false, mine]);
  const before = JSON.stringify(game), closed = game.cells.findIndex((c) => !c.open);
  assert.equal(open(game, closed), false);
  assert.equal(toggleFlag(game, closed), false);
  update(game, 5);
  assert.equal(JSON.stringify(game), before);
});

test('시간은 첫 칸을 연 뒤부터 흐른다', () => {
  const game = newGame('small', seeded(4));
  update(game, 3);
  toggleFlag(game, 80);
  update(game, 3);
  assert.equal(game.time, 0);
  open(game, 0);
  assert.equal(record(game), 1);
  update(game, 1.25);
  update(game, 1);
  assert.equal(record(game), 23);
});

test('화면: 길게 누르기와 우클릭은 깃발 하나만 꽂고, 다음 누름은 듣는다', async () => {
  const page = await openPage(new URL('../', import.meta.url));
  try {
    const { $, run, fire, tap, point } = page;
    tap($('start'));
    const cells = $('board').children, flags = () => cells.filter((c) => c.textContent === '🚩').length;
    const isOpen = (c) => c.classList.contains('open');
    point(cells[0], 'pointerdown');
    run(0.5);
    fire(cells[0], 'contextmenu'); // 안드로이드: 길게 누르기 뒤에 온다
    assert.equal(flags(), 1);
    tap(cells[80]); // click이 뒤따르지 않았어도 다음 누름을 버리지 않는다
    assert.ok(isOpen(cells[80]));

    tap($('restart'));
    page.press('Escape');
    assert.ok($('board').classList.contains('veiled'));
    tap($('restart'));
    assert.ok(!$('board').classList.contains('veiled'));
    assert.equal(flags(), 0);

    point(cells[3], 'pointerdown');
    run(0.5);
    point(cells[3], 'pointerup');
    fire(cells[3], 'click', { detail: 1 });
    assert.equal(flags(), 1);
    assert.ok(!isOpen(cells[3]));

    fire(cells[5], 'pointerdown', { button: 2 });
    fire(cells[5], 'contextmenu', { button: 2 });
    assert.equal(flags(), 2);
    fire(cells[5], 'pointerdown', { button: 2 });
    fire(cells[5], 'contextmenu', { button: 2 });
    assert.equal(flags(), 1);

    tap($('flag'));
    tap(cells[7]);
    assert.equal(flags(), 2);
    assert.equal($('flag').ariaPressed, 'true');
    tap($('flag'));
    tap(cells[40]);
    assert.ok(isOpen(cells[40]));
  } finally {
    page.close();
  }
});

test('화면: 누른 채 움직이면 깃발을 꽂지 않고, 작은 칸은 두 번 눌러야 열린다', async () => {
  const page = await openPage(new URL('../', import.meta.url));
  try {
    const { $, run, tap, point } = page;
    tap($('start'));
    const cells = $('board').children, isOpen = (c) => c.classList.contains('open');
    for (const [x, want] of [[211, ''], [209, '🚩']]) {
      point(cells[0], 'pointerdown', 200, 200);
      point(cells[0], 'pointermove', x, 200);
      run(0.5);
      point(cells[0], 'pointerup', x, 200);
      assert.equal(cells[0].textContent, want);
    }
    for (const c of cells) c.getBoundingClientRect = () => ({ left: 0, top: 0, width: 21, height: 21 });
    tap(cells[80]);
    assert.ok(!isOpen(cells[80]) && cells[80].classList.contains('cursor'));
    tap(cells[80]);
    assert.ok(isOpen(cells[80]));
    const closed = cells.find((c) => !isOpen(c) && !c.textContent);
    closed.click(); // 키보드는 바로 연다
    assert.ok(isOpen(closed));
  } finally {
    page.close();
  }
});
