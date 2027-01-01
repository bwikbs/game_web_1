import test from 'node:test';
import assert from 'node:assert/strict';
import { SIZES, ANIMALS, newGame, flip, cover } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage } from '../../../common/test/dom.js';

const twins = (cards) => cards.flatMap((a, i) => { const j = cards.indexOf(a, i + 1); return j < 0 ? [] : [[i, j]]; });

test('카드: 동물 18종이 서로 다르고, 모든 크기에서 두 장씩이다', () => {
  assert.equal(new Set(ANIMALS.map((a) => a[0])).size, 18);
  assert.equal(new Set(ANIMALS.map((a) => a[1])).size, 18);
  for (const count of SIZES) for (let seed = 1; seed <= 200; seed++) {
    const { cards } = newGame(count, seeded(seed));
    assert.equal(cards.length, count);
    assert.equal(new Set(cards).size, count / 2);
    assert.equal(twins(cards).length, count / 2);
  }
});

test('같은 카드를 두 번 누르거나 보이는 카드를 누르면 아무 일도 없다', () => {
  const game = newGame(16, seeded(1)), [a, b] = twins(game.cards)[0], other = game.cards.findIndex((v) => v !== game.cards[a]);
  assert.ok(flip(game, a));
  assert.equal(flip(game, a), false);
  assert.equal(game.tries, 0);
  flip(game, other);
  assert.equal(game.tries, 1);
  assert.equal(flip(game, a), false, '열려 있는 두 장');
  assert.equal(flip(game, other), false);
  cover(game);
  flip(game, a);
  flip(game, b);
  assert.deepEqual([...game.found].sort((x, y) => x - y), [a, b]);
  assert.deepEqual(game.open, []);
  assert.equal(flip(game, a), false, '찾은 카드');
  assert.equal(game.tries, 2);
});

test('다른 두 장이 열린 채 셋째를 누르면 덮고 셋째만 연다', () => {
  const game = newGame(16, seeded(2)), [[a], [b], [c]] = twins(game.cards);
  flip(game, a);
  flip(game, b);
  assert.ok(flip(game, c));
  assert.deepEqual(game.open, [c]);
  assert.equal(game.tries, 1);
});

test('모든 짝을 찾으면 끝난다', () => {
  for (const count of SIZES) {
    const game = newGame(count, seeded(3));
    for (const pair of twins(game.cards)) { assert.ok(!game.over); pair.forEach((i) => flip(game, i)); }
    assert.ok(game.over);
    assert.equal(game.tries, count / 2);
    assert.equal(flip(game, 0), false);
  }
});

test('화면: 덮인 카드에서 답이 새지 않고, 메뉴가 열린 동안 덮이지 않으며, 다 찾으면 저장된다', async () => {
  const random = Math.random, store = new Map([['memory-forest-16-best-v1', '-3']]);
  Math.random = seeded(4);
  const page = await openPage(new URL('../', import.meta.url), { store });
  try {
    const { $, run, tap, press } = page, board = $('board'), cells = () => board.querySelectorAll('.cell');
    Math.random = seeded(12);
    const { cards } = newGame(16, seeded(12)), [[a, b], [c], ...rest] = twins(cards);
    tap($('start'));
    assert.match($('hud').textContent, /최고 –$/);
    const plain = (i) => { const el = cells()[i]; return JSON.stringify([el.attributes, el.textContent, el.style]).replace(/\d+번째/, '').replace(/"tabindex":"-?\d"/, ''); };
    const covered = plain(15);
    assert.ok(cells().every((_, i) => plain(i) === covered), '덮인 카드는 모두 똑같다');

    tap(cells()[a]);
    tap(cells()[c]);
    assert.equal(cells()[a].textContent, ANIMALS[cards[a]][0]);
    run(0.5);
    press('Escape');
    assert.ok(board.classList.contains('veiled'), '메뉴를 열면 가린다');
    run(3);
    press('Escape');
    assert.ok(!board.classList.contains('veiled'));
    assert.ok(cells()[a].classList.contains('open'), '메뉴가 열린 동안은 세지 않는다');
    run(0.6);
    assert.equal(plain(a), covered);
    assert.equal(plain(c), covered);

    // 두 장이 열린 채 새 판을 시작하면 남은 시간이 새 판의 카드를 덮지 않는다
    tap(cells()[a]);
    tap(cells()[c]);
    run(0.8);
    press('Escape');
    Math.random = seeded(12);
    tap($('restart'));
    assert.ok(!board.classList.contains('veiled'));
    tap(cells()[a]);
    run(0.3);
    assert.ok(cells()[a].classList.contains('open'));
    tap(cells()[b]);
    run(2);
    assert.ok(cells()[a].classList.contains('found') && cells()[b].classList.contains('found'));

    for (const pair of [twins(cards)[1], ...rest]) for (const i of pair) tap(cells()[i]);
    assert.equal(store.get('memory-forest-16-best-v1'), '8');
    press('Escape');
    press('Escape');
    run(2);
    assert.equal($('title').textContent, '모두 찾았어요');
  } finally {
    Math.random = random;
    page.close();
  }
});

test('화면: 24장은 세로 화면에서 네 칸, 가로 화면에서 여섯 칸씩 움직인다', async () => {
  for (const [calm, step] of [[true, 4], [false, 6]]) { // 가짜 화면의 matchMedia는 calm을 그대로 돌려준다
    const page = await openPage(new URL('../', import.meta.url), { calm });
    try {
      const { $, press, tap } = page;
      $('menu').querySelector('input[value="24"]').checked = true;
      tap($('start'));
      press('ArrowDown');
      assert.equal(page.document.activeElement, $('board').querySelectorAll('.cell')[step]);
    } finally {
      page.close();
    }
  }
});
