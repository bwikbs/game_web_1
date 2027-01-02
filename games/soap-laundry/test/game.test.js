import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, update, jump, shoot, solid, W, H, CELL, HERO, R, TOP, HOLD, MAX_EMPTY } from '../src/game.js';
import { LEVELS } from '../src/levels.js';
import { explore, reach, play, empty, STEP } from './bot.js';
import { seeded } from '../../../common/random.js';
import { openPage, Element } from '../../../common/test/dom.js';

const run = (game, seconds, ...input) => { for (let i = 0; i < Math.round(seconds * 120); i++) update(game, STEP, ...input); };
const graphs = LEVELS.map(({ map }) => explore(map));
const FLOOR = ['#'.repeat(16)], AIR = '.'.repeat(16);
// 바닥뿐인 판에 적과 거품을 직접 놓는다
const room = () => empty([...Array(13).fill(AIR), ...FLOOR]);
const foe = (x, y, props) => ({ kind: 'sock', x, y, vy: 0, dir: 1, ground: false, wait: 9, phase: 0, held: false, safe: 0, ...props });
const bubble = (x, y, props) => ({ x, y, dir: 1, fly: 0, age: 0, enemy: null, ...props });
const caught = (x, y, props) => { const enemy = foe(x, y + 11, { held: true }); return bubble(x, y, { enemy, ...props }); };
const put = (game, ...bubbles) => { game.bubbles.push(...bubbles); game.enemies.push(...bubbles.map((b) => b.enemy).filter(Boolean)); };

test('지형의 모양: 14줄 × 16칸, 이어진 바닥, 시작 자리에서 떨어진 적', () => {
  assert.equal(LEVELS.length, 8);
  LEVELS.forEach(({ name, map }, i) => {
    assert.ok(name && map.length === 14 && map.every((line) => /^[.=~MSspl]{16}$/.test(line) || line === FLOOR[0]), name);
    assert.ok(map[13] === FLOOR[0] && map.join('').split('S').length === 2, name);
    map.forEach((line, row) => [...line].forEach((ch, col) => {
      if ('Ssp'.includes(ch)) assert.ok(solid(map, row + 1, (col + 0.5) * CELL), `${name}: ${row}줄 ${col}칸이 떠 있다`);
      if (ch === 'M') assert.equal(row, 11, '세탁기는 바닥에서 두 칸');
    }));
    const game = newGame(seeded(1), i + 1);
    assert.ok(game.enemies.length >= 2);
    for (const e of game.enemies) assert.ok(Math.hypot(e.x - game.start.x, e.y - game.start.y) >= 120, name);
  });
});

const split = (graph) => [...graph.nodes.keys()].filter((k) => reach(graph, k).size !== graph.nodes.size);
// 거품이 머무는 높이에서 몸이 닿지 않는 가장 긴 구간
function blind({ seen }, top) {
  let most = 0, now = 0;
  for (let x = R; x <= W - R; x += 5) {
    const hit = seen.some(([hx, hy]) => Math.hypot(Math.max(0, Math.abs(hx - x) - HERO.half), Math.max(0, hy - HERO.tall - top, top - hy)) < R - 2);
    now = hit ? 0 : now + 5;
    most = Math.max(most, now);
  }
  return most;
}
test('발판은 모두 서로 오갈 수 있고, 떠 있는 거품에 손이 닿는다', () => {
  graphs.forEach((graph, i) => {
    assert.deepEqual(split(graph), [], LEVELS[i].name);
    assert.ok(blind(graph, TOP) <= 60, `${LEVELS[i].name}: ${blind(graph, TOP)}`);
  });
});
test('거꾸로 확인: 닿지 않는 발판과 너무 높이 뜨는 거품은 걸러진다', () => {
  const map = [...LEVELS[0].map];
  map[1] = '............==..';
  assert.ok(split(explore(map)).length);
  assert.ok(blind(graphs[0], -20) > 60);
  assert.ok(blind(explore([...Array(13).fill(AIR), ...FLOOR]), TOP) > 60);
});

test('다치지 않는 봇이 모든 단계를 끝낸다. 매 스텝의 상태가 올바르다', () => {
  LEVELS.forEach(({ name }, i) => {
    for (let seed = 1; seed <= 10; seed++) {
      const game = newGame(seeded(seed), i + 1);
      let before = [...game.enemies], free = new Set();
      const { won, time } = play(game, graphs[i], {
        brave: true,
        check({ hero, enemies, bubbles }) {
          for (const o of [hero, ...enemies, ...bubbles]) assert.ok(o.x >= 9 && o.x <= W - 9 && o.y >= 20 && o.y <= H - CELL, `${name} ${JSON.stringify(o)}`);
          assert.ok(bubbles.filter((b) => !b.enemy).length <= MAX_EMPTY);
          const held = bubbles.map((b) => b.enemy).filter(Boolean);
          assert.ok(new Set(held).size === held.length && held.every((e) => e.held && enemies.includes(e)));
          assert.equal(enemies.filter((e) => e.held).length, held.length);
          for (const e of before) assert.ok(enemies.includes(e) || !free.has(e), '갇히지 않은 적은 사라지지 않는다');
          before = [...enemies];
          free = new Set(enemies.filter((e) => !e.held));
        },
      });
      assert.ok(won, `${name}, 시드 ${seed}, ${time.toFixed(0)}초`);
    }
  });
});
test('목숨 셋인 봇도 단계마다 열 번에 일곱 번은 넘긴다', () => {
  LEVELS.forEach(({ name }, i) => {
    let won = 0;
    for (let seed = 1; seed <= 10; seed++) won += play(newGame(seeded(seed), i + 1), graphs[i]).won;
    assert.ok(won >= 7, `${name}: ${won}`);
  });
});
test('1단계부터 목숨 셋으로 여덟 단계를 이어서 깬다', () => {
  const wins = Array.from({ length: 20 }, (_, seed) => {
    const game = newGame(seeded(seed + 1));
    while (!game.over && play(game, graphs[game.level - 1]).won && !game.over) while (game.pause) update(game, STEP);
    return game.won;
  }).filter(Boolean).length;
  assert.ok(wins >= 1);
});

test('발판은 아래에서 지나고 위에서 밟는다. 0.1초 프레임에도 빠지지 않는다', () => {
  const map = [...Array(10).fill(AIR), '=====...........', AIR, AIR, ...FLOOR];
  const game = empty(map), { hero } = game;
  Object.assign(hero, { x: 60, y: 390, safe: 1e9 });
  jump(game);
  let high = 390;
  for (let i = 0; i < 12; i++) { update(game, 0.1); high = Math.min(high, hero.y); }
  assert.ok(high < 300 && hero.y === 300 && hero.ground);
  run(game, 5);
  assert.equal(hero.y, 300, '서 있는 동안 밀리지 않는다');
  run(game, 1.5, 1);
  assert.equal(hero.y, 390, '끝에서 떨어진다');

  const low = empty([...Array(9).fill(AIR), '================', AIR, AIR, AIR, ...FLOOR]); // 가장 높이 뛴 발이 윗면에 못 미친다
  Object.assign(low.hero, { x: 60, y: 390, safe: 1e9 });
  jump(low);
  run(low, 1.5);
  assert.equal(low.hero.y, 390, '아래에서 걸쳐도 끌려 올라가지 않는다');
});
test('발판 끝을 막 벗어나도 뛰고, 늦으면 못 뛴다. 예약한 점프는 착지하자마자 나간다', () => {
  const late = (seconds) => {
    const game = empty([...Array(10).fill(AIR), '=====...........', AIR, AIR, ...FLOOR]), { hero } = game;
    Object.assign(hero, { x: 150, y: 300 });
    while (hero.ground) update(game, STEP, 1);
    run(game, seconds, 1);
    jump(game);
    update(game, STEP, 1);
    return hero.vy < 0;
  };
  assert.ok(late(0.04) && !late(0.12));
  const game = room(), { hero } = game;
  Object.assign(hero, { x: 200, y: 385, vy: 200, ground: false });
  jump(game);
  run(game, 0.05);
  assert.ok(hero.vy < 0);
});
test('fps가 달라도 같은 자리', () => {
  const ends = [20, 60, 120].map((fps) => {
    const game = newGame(seeded(4), 8);
    for (let i = 0; i < fps * 3; i++) {
      if (i % fps === 0) jump(game);
      update(game, 1 / fps, i < fps * 1.5 ? 1 : -1, true);
    }
    update(game, 1 / 240, -1, true); // 나머지의 반올림 때문에 한 스텝이 어긋나지 않게
    return JSON.stringify([game.hero, game.enemies, game.bubbles.map((b) => [b.x, b.y]), game.score, game.lives]);
  });
  assert.equal(ends[1], ends[0]);
  assert.equal(ends[2], ends[0]);
});

test('날아가는 거품은 가까운 적 하나만 가두고, 날아가는 동안은 몸에 닿아도 터지지 않는다', () => {
  const game = room(), { hero } = game;
  Object.assign(hero, { x: 100, y: 390, face: 1, safe: 1e9 });
  game.enemies.push(foe(110, 390), foe(114, 390));
  shoot(game);
  update(game, STEP);
  assert.equal(game.enemies.filter((e) => e.held).length, 2, '빈 판의 갇힌 적과 새로 갇힌 적');
  assert.ok(game.enemies[1].held && !game.enemies[2].held);
  run(game, 0.1);
  assert.equal(game.enemies.length, 3);
  run(game, 0.15);
  assert.equal(game.enemies.length, 2, '잠깐 뒤에는 터진다');
  assert.equal(game.score, 50);
});
test('벽에 붙어 쏴도 거품은 판 안에 있고, 누르고 있으면 이어서 나간다', () => {
  const game = room(), { hero } = game;
  Object.assign(hero, { x: 9, y: 390, face: -1 });
  for (let i = 0; i < 360; i++) {
    update(game, STEP, 0, true);
    for (const b of game.bubbles) assert.ok(b.x >= R);
    hero.y = 200; // 쏜 거품이 닿아 터지지 않게 비킨다
    hero.vy = 0;
    hero.x = i % 2 ? 200 : 300;
    assert.ok(game.bubbles.length <= MAX_EMPTY);
  }
  assert.ok(game.bubbles.length >= 5);
});
test('빈 거품은 여덟 개까지다. 적이 든 거품은 밀려나지 않는다', () => {
  const game = room();
  Object.assign(game.hero, { x: 440, y: 390, face: -1 });
  put(game, caught(30, 100), ...Array.from({ length: MAX_EMPTY }, (_, i) => bubble(30 + i * 40, 200, { age: 1 - i / 100 })));
  const oldest = game.bubbles[1];
  shoot(game);
  update(game, STEP);
  assert.equal(game.bubbles.length, MAX_EMPTY + 1);
  assert.ok(game.bubbles[0].enemy && !game.bubbles.includes(oldest));
  run(game, 6.1);
  assert.equal(game.bubbles.length, 1, '빈 거품은 6초 뒤 사라진다');
});
test('맞닿은 거품은 한꺼번에 터지고 n마리에 50 × n × n점. 떨어진 거품은 남는다', () => {
  const game = room();
  Object.assign(game.hero, { x: 100, y: 390 });
  put(game, caught(110, 380), caught(140, 380), bubble(170, 380), caught(200, 380), caught(260, 380));
  update(game, STEP);
  assert.equal(game.score, 450, '빈 거품도 이어 준다');
  assert.equal(game.enemies.filter((e) => e.held).length, 2, '빈 판의 적과 떨어진 적');
  assert.equal(game.folded.filter((f) => f.kind).length, 3);
  assert.equal(game.folded.reduce((sum, f) => sum + f.points, 0), 450);
});
test('8초 뒤 탈출하고 0.5초는 해치지 않는다. 같은 스텝이면 터뜨리기가 먼저다', () => {
  const game = room(), { hero } = game;
  Object.assign(hero, { x: 400, y: 390, safe: 0 });
  put(game, caught(100, 90, { age: HOLD - STEP * 1.5 }));
  const e = game.enemies[1];
  update(game, STEP);
  assert.ok(e.held);
  update(game, STEP);
  assert.ok(!e.held && !game.bubbles.length);
  Object.assign(e, { x: 400, y: 390, ground: true, dir: 1 });
  run(game, 0.4);
  assert.equal(game.lives, 3);
  Object.assign(e, { x: hero.x });
  run(game, 0.15);
  assert.equal(game.lives, 2);

  const both = room();
  Object.assign(both.hero, { x: 100, y: 390 });
  put(both, caught(110, 380, { age: HOLD }));
  update(both, STEP);
  assert.equal(both.score, 50);
});
test('다치면 시작 자리에서 2초 무적, 셋을 잃으면 끝난다', () => {
  const game = room(), { hero } = game, e = foe(200, 390, { kind: 'peg', wait: 1e9, ground: true });
  game.enemies.push(e);
  const hit = () => { Object.assign(hero, { x: 200, y: 390 }); update(game, STEP); };
  hero.safe = 0;
  hit();
  assert.equal(game.lives, 2);
  assert.deepEqual([hero.x, hero.y], [game.start.x, game.start.y]);
  run(game, 1.9);
  hit();
  assert.equal(game.lives, 2);
  run(game, 0.2);
  hit();
  hero.safe = 0;
  hit();
  assert.ok(game.lives === 0 && game.over && !game.won);
  const at = JSON.stringify(game);
  update(game, 0.1, 1, true);
  assert.equal(JSON.stringify({ ...game, rest: 0 }), JSON.stringify({ ...JSON.parse(at), rest: 0 }), '끝난 뒤에는 그대로다');
});
test('마지막 적을 없애면 2초 쉬고 다음 단계. 여덟째면 이긴다', () => {
  const finish = (level) => {
    const game = newGame(seeded(1), level);
    game.enemies = [];
    put(game, caught(game.hero.x, game.hero.y - 10), bubble(300, 90));
    game.score = 70;
    update(game, STEP);
    return game;
  };
  const game = finish(1);
  assert.ok(game.pause === 2 && !game.bubbles.length && game.score === 120);
  jump(game);
  shoot(game);
  run(game, 1.9, 1, true);
  assert.ok(game.level === 1 && !game.jump && !game.shot);
  run(game, 0.15);
  assert.ok(game.level === 2 && game.enemies.length === 4 && game.lives === 3 && game.score === 120);
  const end = finish(8);
  assert.ok(end.over && end.won);
});
test('무적인 동안 단계를 깨면 무적을 끝낸다. 쉬는 동안 깜박임이 꺼진 채 멈추지 않는다', () => {
  for (const level of [1, 8]) {
    const game = newGame(seeded(1), level);
    game.enemies = [];
    put(game, caught(game.hero.x, game.hero.y - 10));
    assert.ok(game.hero.safe > 0);
    update(game, STEP);
    assert.ok(game.pause || game.won);
    assert.equal(game.hero.safe, 0);
  }
});
test('적의 버릇: 양말은 끝에서 돌거나 떨어지고, 집게는 뛰어 오르고, 보풀은 주인공의 높이로 온다', () => {
  const ledge = [...Array(10).fill(AIR), '....======......', AIR, AIR, ...FLOOR];
  let turned = 0, dropped = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const game = empty(ledge), e = foe(285, 300, { ground: true });
    game.random = seeded(seed);
    game.enemies.push(e);
    Object.assign(game.hero, { safe: 1e9 });
    run(game, 1.5);
    if (e.y === 300) turned++; else dropped++;
  }
  assert.ok(turned && dropped);
  const game = empty(ledge), peg = foe(200, 390, { kind: 'peg', ground: true, wait: 0 });
  Object.assign(game.hero, { x: 210, y: 300, safe: 1e9 });
  game.enemies.push(peg);
  let climbed = false;
  for (let i = 0; i < 3600 && !climbed; i++) { update(game, STEP); climbed = peg.ground && peg.y === 300; }
  assert.ok(climbed);
  const sky = room(), lint = foe(100, 120, { kind: 'lint' });
  sky.enemies.push(lint);
  Object.assign(sky.hero, { x: 400, y: 390, safe: 1e9 });
  run(sky, 15);
  assert.ok(lint.y > 330);
});

// 화면. hero()는 점원을 그리기 전에 translate를 마지막으로 부르므로, 그 값이 점원의 자리다
// 거품의 테두리는 0에서 시작하는 큰 arc다. 점원의 비눗물 고리(4.5)는 뺀다
async function open(body) {
  const { getContext } = Element.prototype, spots = [], arcs = [];
  Element.prototype.getContext = function (kind) {
    return new Proxy(getContext.call(this, kind), {
      get: (o, k) => {
        if (k === 'translate') return (...at) => { spots.push(at); o.translate(...at); };
        if (k === 'arc') return (...arc) => { if (arc[2] > 5 && arc[3] === 0) arcs.push(arc); o.arc(...arc); };
        return o[k];
      },
      set: (o, k, v) => { o[k] = v; return true; },
    });
  };
  const view = await openPage(new URL('../', import.meta.url), { calm: true }); // 깜박이지 않아 늘 그려진다
  try {
    await body(view, () => { view.run(1 / 60); return spots.at(-1); }, () => { arcs.length = 0; view.run(1 / 60); return arcs.length; });
  } finally {
    view.close();
    Element.prototype.getContext = getContext;
  }
}
test('화면: 이동·점프·거품을 함께 누르고, 떼지 않고 반대쪽으로 미끄러진다', () => open((view, at, bubbles) => {
  const [left, right, up, soap] = view.$('game').querySelectorAll('[data-key]');
  view.press('Enter');
  const home = at();
  view.point(right, 'pointerdown', 300, 200, 1);
  assert.equal(bubbles(), 0);
  view.point(soap, 'pointerdown', 200, 200, 2);
  assert.ok(bubbles() > 0, '거품 버튼');
  view.point(up, 'pointerdown', 200, 200, 3);
  view.run(0.3);
  const far = at();
  assert.ok(far[0] > home[0] + 30 && far[1] < home[1] - 60);
  view.point(right, 'pointermove', 100, 200, 1);
  view.run(0.1);
  assert.ok(at()[0] < far[0], '미끄러지면 왼쪽으로');
  view.point(right, 'pointerup', 100, 200, 1);
  right.releasePointerCapture(1);
  const stop = at();
  view.run(0.1);
  assert.equal(at()[0], stop[0]);
  view.point(right, 'pointerdown', 300, 200, 4);
  view.press('Escape');
  view.press('Escape');
  const paused = at();
  view.run(0.1);
  assert.equal(at()[0], paused[0], '멈추면 비운다');
  view.point(left, 'pointerdown', 100, 200, 5);
  view.point(left, 'pointercancel', 100, 200, 5);
  left.releasePointerCapture(5);
  view.run(0.1);
  assert.equal(at()[0], paused[0]);
}));
test('화면: 한 프레임보다 짧게 눌러도 점프하고, 누르고 있어도 한 번만 뛴다. 거품도 짧게 눌러 나간다', () => open((view, at, bubbles) => {
  view.press('Enter');
  assert.equal(bubbles(), 0);
  view.press('Space');
  assert.ok(bubbles() > 0, '짧게 누른 Space');
  const floor = at()[1];
  view.press('ArrowUp');
  view.run(0.2);
  assert.ok(at()[1] < floor - 50);
  view.run(1);
  view.down('KeyX');
  view.run(1);
  view.down('KeyX', { repeat: true });
  view.run(0.1);
  assert.equal(at()[1], floor);
}));
test('화면: 모든 단계와 적이 그려지고, 지면 그 단계부터 점수 0으로 다시 한다', async () => {
  const saved = [...LEVELS];
  try {
    for (const level of saved) {
      LEVELS[0] = level; // 화면 코드도 같은 배열을 본다
      await open((view) => {
        view.press('Enter');
        view.down('Space');
        for (let i = 0; i < 20 && !view.menuOpen(); i++) { view.press('ArrowUp'); view.run(0.5); }
      });
    }
    LEVELS[0] = { name: '연습', map: [...Array(12).fill(AIR), 'S.....s.........', ...FLOOR] };
    LEVELS[1] = saved[7];
    await open((view) => {
      const hud = () => view.$('hud').textContent;
      view.press('Enter');
      view.run(0.05);
      view.down('Space');
      for (let i = 0; i < 100 && hud().startsWith('1단계'); i++) { const code = i % 2 ? 'ArrowLeft' : 'ArrowRight'; view.down(code); view.run(1); view.up(code); }
      assert.match(hud(), /^2단계/);
      view.up('Space');
      for (let i = 0; i < 200 && !view.menuOpen(); i++) view.run(1);
      assert.match(view.$('start').textContent, /^2단계부터$/);
      view.run(1);
      view.press('Enter');
      view.run(0.05);
      assert.match(hud(), /^2단계 · 목숨 3 · 0점/);
      view.press('Escape');
      view.tap(view.$('restart'));
      view.run(0.05);
      assert.match(hud(), /^1단계 · 목숨 3 · 0점/);
    });
  } finally {
    LEVELS.splice(0, LEVELS.length, ...saved);
  }
});
