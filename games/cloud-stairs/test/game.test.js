import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, update, gapAt, jumpHeight, score, across, W, H, CLOUD, HALF } from '../src/game.js';
import { seeded } from '../../../common/random.js';
import { openPage, Element } from '../../../common/test/dom.js';

// 바로 다음 구름으로만 가는 봇
function bot(game, dt = 1 / 60) {
  const target = game.clouds.find((c) => c.id === game.stand + 1) ?? game.clouds[0];
  let d = target.x - game.x;
  if (d > W / 2) d -= W;
  if (d < -W / 2) d += W;
  update(game, dt, Math.max(-1, Math.min(1, d / 20)));
}
const cloud = (props) => ({ id: 1, kind: 'still', x: 200, home: 200, y: 300, sway: 0, phase: 0, gone: false, ...props });
// 구름 하나만 둔 판. 위의 구름은 발이 닿지 않게 옮긴다
function alone(props, hero) {
  const game = newGame(seeded(1));
  game.clouds = [cloud(props), cloud({ id: 2, y: 5000 })];
  return Object.assign(game, hero);
}

test('봇이 120초 동안 떨어지지 않는다. 구름은 끊기거나 쌓이지 않는다', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const game = newGame(seeded(seed)), seen = new Map();
    let bottom = 0;
    for (let i = 0; i < 120 * 60; i++) {
      bot(game);
      assert.ok(!game.over, `시드 ${seed}, ${i / 60}초`);
      assert.ok(game.bottom >= bottom, '화면은 내려가지 않는다');
      bottom = game.bottom;
      assert.ok(game.clouds.length <= 16);
      for (const c of game.clouds) if (!seen.has(c.id)) seen.set(c.id, { y: c.y, kind: c.kind });
    }
    assert.ok(score(game) > 1000);
    for (let id = 1; id < seen.size; id++) {
      const a = seen.get(id - 1), b = seen.get(id);
      assert.ok(b.y - a.y <= 150 && b.y > a.y);
      assert.ok(!(a.kind === 'once' && b.kind === 'once'), '사라지는 구름은 이어지지 않는다');
    }
  }
  assert.ok(gapAt(1e9) === 150 && 150 < jumpHeight);
});

test('올라갈 때는 지나가고 내려올 때만 밟는다', () => {
  const game = alone({}, { x: 200, y: 280, vy: 600 });
  while (game.vy > 0) update(game, 1 / 120, 0);
  assert.equal(game.landed, 0);
  assert.ok(game.y > 300);
  while (!game.landed) update(game, 1 / 120, 0);
  assert.ok(game.vy > 0 && Math.abs(game.y - 300) < 10);
  assert.equal(game.stand, 1);
});

test('프레임이 0.1초여도 구름을 통과하지 않는다', () => {
  const game = alone({}, { x: 200, y: 500, vy: -1200 });
  for (let i = 0; i < 6; i++) update(game, 0.1, 0);
  assert.ok(game.landed && game.y >= 300 && !game.over);
});

test('화면의 옆은 이어져 있어 걸친 구름을 반대쪽에서 밟는다', () => {
  assert.equal(across(5, W - 5), 10);
  const edge = alone({ x: CLOUD, home: CLOUD }, { x: W - 5, y: 310, vy: -100 });
  update(edge, 0.1, 0);
  assert.ok(edge.landed);
  const far = alone({ x: CLOUD, home: CLOUD }, { x: CLOUD + CLOUD + HALF + 2, y: 310, vy: -100 });
  update(far, 0.1, 0);
  assert.ok(!far.landed);
  const game = alone({}, { x: W - 2, y: 400, vy: 0, vx: 330 });
  update(game, 0.1, 1);
  assert.ok(game.x < 100);
});

test('한 번 밟는 구름은 사라지고 스프링 구름은 높이 뛴다', () => {
  const once = alone({ kind: 'once' }, { x: 200, y: 320, vy: 0 });
  for (let i = 0; i < 20; i++) update(once, 1 / 60, 0);
  assert.ok(once.landed && once.clouds[0].gone);
  for (let i = 0; i < 300 && !once.over; i++) update(once, 1 / 60, 0);
  assert.ok(once.over, '두 번은 밟지 못한다');

  const peak = (kind) => {
    const game = alone({ kind }, { x: 200, y: 320, vy: 0 });
    let top = 0;
    for (let i = 0; i < 90; i++) { update(game, 1 / 60, 0); top = Math.max(top, game.y); }
    return top - 300;
  };
  assert.ok(Math.abs(peak('still') - jumpHeight) < 8);
  assert.ok(peak('spring') > 500);
});

test('아래로 떨어지면 끝나고, 끝난 뒤에는 움직이지 않는다', () => {
  const game = newGame(seeded(2));
  for (const c of game.clouds) c.gone = true;
  for (let i = 0; i < 300; i++) update(game, 1 / 60, 0);
  assert.ok(game.over);
  const { y } = game;
  update(game, 0.1, 1);
  assert.equal(game.y, y);
  assert.ok(H > 0);
});

test('fps가 달라도 같은 자리', () => {
  const ends = [20, 60, 120].map((fps) => {
    const game = newGame(seeded(4));
    for (let i = 0; i < fps * 2; i++) update(game, 1 / fps, i < fps ? 0.4 : -0.3);
    update(game, 1 / 240, -0.3); // 나머지의 반올림 때문에 한 스텝이 어긋나지 않게
    return game;
  });
  for (const g of ends) assert.ok(Math.hypot(g.x - ends[0].x, g.y - ends[0].y) < 1e-6 && Math.abs(g.time - ends[0].time) < 1e-9);
});

test('화면: 두 엄지를 번갈아 눌러도 마지막에 누른 쪽으로 간다', async () => {
  const { getContext } = Element.prototype, drawn = []; // 새의 자리는 translate로만 드러난다 (한 화면에 셋, 가운데가 진짜)
  Element.prototype.getContext = function (kind) {
    return new Proxy(getContext.call(this, kind), {
      get: (o, k) => (k === 'translate' ? (x, y) => { drawn.push(x); o.translate(x, y); } : o[k]),
      set: (o, k, v) => { o[k] = v; return true; },
    });
  };
  const page = await openPage(new URL('../', import.meta.url));
  try {
    const stage = page.$('stage'), at = () => drawn.at(-2);
    // 방향이 바뀔 틈을 두고 잰다. 구름은 무작위라 첫 점프가 끝나는 1.07초 뒤에는 떨어질 수 있으니 한 판에 세 번까지만 부른다
    const moved = () => {
      page.run(0.25);
      const x = at();
      page.run(0.1);
      assert.ok(!page.menuOpen(), '재는 동안 판이 끝나지 않는다');
      return Math.round((at() - x + W * 1.5) % W - W / 2);
    };
    page.press('Enter');
    page.point(stage, 'pointerdown', 50, 200, 1);
    assert.ok(moved() < -20);
    page.point(stage, 'pointerdown', 350, 200, 2);
    assert.ok(moved() > 20, '나중에 누른 오른쪽');
    page.point(stage, 'pointermove', 60, 200, 1);
    page.point(stage, 'pointerup', 60, 200, 1);
    assert.ok(moved() > 20, '왼손을 떼도 오른쪽');
    page.press('Escape');
    page.tap(page.$('restart'));
    assert.equal(moved(), 0, '새 판은 누르지 않은 채 시작한다');
    page.point(stage, 'pointerdown', 350, 200, 2);
    page.press('Escape');
    page.press('Escape');
    assert.equal(moved(), 0, '멈추면 비운다');
    page.point(stage, 'pointerdown', 350, 200, 3);
    page.point(stage, 'pointercancel', 350, 200, 3);
    assert.equal(moved(), 0);
  } finally {
    page.close();
    Element.prototype.getContext = getContext;
  }
});
