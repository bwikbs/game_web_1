// 거품 세탁소의 규칙. 화면 480×420, y는 아래로 커진다. 주인공과 적의 y는 발, 거품의 y는 가운데다
import { LEVELS } from './levels.js';

export const W = 480, H = 420, CELL = 30;
export const R = 15;                          // 거품의 반지름
export const HERO = { half: 9, tall: 26 }, FOE = { half: 9, tall: 22 };
export const HOLD = 8, WARN = 2;              // 적이 거품에서 나오는 시간, 나오기 전에 떨리는 시간
export const MAX_EMPTY = 8, TOP = 90;         // 빈 거품의 수, 거품이 떠올라 머무는 높이
const GRAVITY = 1400, JUMP = 540, HOP = 320, FALL = 420, RUN = 150; // 뛰는 높이 102
const SHOT = 370, FLY = 0.35, COOL = 0.35, EMPTY_LIFE = 6, RISE = 45, DRIFT = 25;
const SAFE = 2, LATE = 60;                    // 다친 뒤 무적, 적이 빨라지는 때
const STEP = 1 / 120, MAX_DT = 0.1;
const KINDS = { s: 'sock', p: 'peg', l: 'lint' };
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

export function newGame(random = Math.random, level = 1) {
  const game = { random, level, lives: 3, score: 0, pause: 0, rest: 0, over: false, won: false };
  startLevel(game);
  return game;
}
function startLevel(game) {
  game.map = LEVELS[game.level - 1].map;
  game.time = 0;
  game.jump = 0;       // 점프 예약이 남은 시간
  game.shot = false;   // 발사 예약
  game.bubbles = [];
  game.folded = [];    // 개어진 빨래. 그림에만 쓴다
  game.enemies = [];
  game.map.forEach((line, row) => [...line].forEach((ch, col) => {
    const x = (col + 0.5) * CELL, y = (row + 1) * CELL;
    if (ch === 'S') game.start = { x, y };
    if (KINDS[ch]) game.enemies.push({ kind: KINDS[ch], x, y, vy: 0, dir: game.random() < 0.5 ? -1 : 1, ground: true, wait: 1 + game.random(), phase: game.random() * 6, held: false, safe: 0 });
  }));
  game.hero = { face: 1 };
  place(game);
}
function place(game) {
  Object.assign(game.hero, game.start, { vy: 0, run: 0, ground: true, edge: 0, cool: 0, safe: SAFE });
}

// 막는 것은 윗면뿐이다: 바닥 #, 선반 =, 빨랫줄 ~, 세탁기 M
export const solid = (map, row, x) => '#=~M'.includes(map[row]?.[Math.floor(x / CELL)] || ' ');
const stands = (map, row, x, half) => solid(map, row, x - half) || solid(map, row, x + half);

// 누른 순간에 부른다. 짧게 눌러도 놓치지 않는다
export function jump(game) { if (!game.pause && !game.over) game.jump = 0.1; }
export function shoot(game) { if (!game.pause && !game.over) game.shot = true; }

// run: -1, 0, 1. firing: 발사를 누르고 있는가
export function update(game, dt, run = 0, firing = false) {
  game.rest = Math.min(game.rest + dt, MAX_DT);
  for (; game.rest >= STEP && !game.over; game.rest -= STEP) step(game, run, firing);
}

function step(game, run, firing) {
  for (const f of game.folded) f.age += STEP;
  game.folded = game.folded.filter((f) => f.age < 1);
  if (game.pause) { // 단계 사이
    game.pause = Math.max(0, game.pause - STEP);
    if (!game.pause) { game.level++; startLevel(game); }
    return;
  }
  game.time += STEP;
  moveHero(game, run, firing);
  for (const e of game.enemies) if (!e.held) moveEnemy(game, e);
  moveBubbles(game);
  trap(game);
  pop(game);
  escape(game);
  if (!game.enemies.length) { // 마지막 적을 없앤 스텝에서는 다치지 않는다
    game.bubbles = [];
    game.jump = 0;
    game.shot = false;
    game.hero.safe = 0; // 깜박임이 꺼진 채로 멈추지 않게
    if (game.level < LEVELS.length) game.pause = 2;
    else game.over = game.won = true;
    return;
  }
  const { hero } = game;
  if (hero.safe || !game.enemies.some((e) => !e.held && !e.safe && touches(hero, e))) return;
  if (--game.lives) place(game);
  else game.over = true;
}
const touches = (hero, e) => Math.abs(hero.x - e.x) < HERO.half + FOE.half - 3 && hero.y - HERO.tall + 4 < e.y && e.y - FOE.tall + 4 < hero.y;

// 중력과 착지. 내려오면서 직전에는 위에 있던 발만 밟는다
function fall(game, body, half, tall) {
  const before = body.y;
  body.vy = Math.min(FALL, body.vy + GRAVITY * STEP);
  body.y += body.vy * STEP;
  body.ground = false;
  if (body.y < tall) { body.y = tall; body.vy = 0; } // 천장
  const row = Math.floor(body.y / CELL);
  if (body.vy < 0 || before > row * CELL || !stands(game.map, row, body.x, half)) return;
  body.y = row * CELL;
  body.vy = 0;
  body.ground = true;
}

function moveHero(game, run, firing) {
  const { hero } = game;
  hero.safe = Math.max(0, hero.safe - STEP);
  hero.cool = Math.max(0, hero.cool - STEP);
  hero.edge = hero.ground ? 0.08 : Math.max(0, hero.edge - STEP); // 발판 끝을 막 벗어나도 뛸 수 있다
  hero.run = run;
  if (run) hero.face = run;
  hero.x = clamp(hero.x + run * RUN * STEP, HERO.half, W - HERO.half);
  if (game.jump && hero.edge) {
    hero.vy = -JUMP;
    hero.edge = game.jump = 0;
  }
  game.jump = Math.max(0, game.jump - STEP);
  fall(game, hero, HERO.half, HERO.tall);
  if ((!firing && !game.shot) || hero.cool) return;
  game.shot = false;
  hero.cool = COOL;
  const empty = game.bubbles.filter((b) => !b.enemy);
  if (empty.length >= MAX_EMPTY) game.bubbles.splice(game.bubbles.indexOf(empty[0]), 1); // 가장 오래된 빈 거품
  game.bubbles.push({ x: clamp(hero.x, R, W - R), y: hero.y - HERO.tall / 2, dir: hero.face, fly: FLY, age: 0, enemy: null });
}

function moveEnemy(game, e) {
  const fast = game.time > LATE ? 1.3 : 1, { hero, random } = game;
  e.safe = Math.max(0, e.safe - STEP);
  if (e.kind === 'lint') { // 보풀: 발판을 지나 날며 주인공의 높이로 천천히 다가간다
    e.x += e.dir * 50 * fast * STEP;
    e.y += (Math.sign(hero.y - e.y) * 18 + 45 * Math.cos(game.time * 2.4 + e.phase)) * fast * STEP;
    e.y = clamp(e.y, TOP + FOE.tall / 2, H - CELL);
  } else if (e.kind === 'sock') { // 양말: 걷다가 끝에서 돌거나 떨어진다
    const to = e.x + e.dir * 45 * fast * STEP, row = e.y / CELL;
    if (e.ground && solid(game.map, row, e.x) && !solid(game.map, row, to) && random() < 0.6) e.dir *= -1;
    else if (e.ground) e.x = to;
    else e.x += e.dir * 20 * STEP;
    fall(game, e, FOE.half, FOE.tall);
  } else { // 집게: 움츠렸다가 뛴다
    if (e.ground) {
      e.wait = Math.max(0, e.wait - STEP * fast);
      if (!e.wait) {
        e.dir = random() < 0.65 ? Math.sign(hero.x - e.x) || 1 : random() < 0.5 ? -1 : 1;
        e.vy = hero.y < e.y - CELL && random() < 0.7 ? -JUMP : -HOP;
        e.wait = 0.5 + 0.6 * random();
        e.ground = false;
      }
    }
    if (!e.ground) e.x += e.dir * 85 * STEP;
    fall(game, e, FOE.half, FOE.tall);
  }
  const x = clamp(e.x, FOE.half, W - FOE.half);
  if (x !== e.x) { e.x = x; e.dir *= -1; }
}

function moveBubbles(game) {
  for (const b of game.bubbles) {
    b.age += STEP;
    if (b.fly) {
      b.fly = Math.max(0, b.fly - STEP);
      if (!b.enemy) b.x = clamp(b.x + b.dir * SHOT * STEP, R, W - R);
    } else if (b.y > TOP) b.y = Math.max(TOP, b.y - RISE * STEP);
    else {
      b.x += b.dir * DRIFT * STEP;
      if (b.x < R || b.x > W - R) { b.x = clamp(b.x, R, W - R); b.dir *= -1; }
    }
    if (b.enemy) { b.enemy.x = b.x; b.enemy.y = b.y + FOE.tall / 2; }
  }
  game.bubbles = game.bubbles.filter((b) => b.enemy || b.age < EMPTY_LIFE);
}

// 날아가는 거품은 가장 가까운 적 하나만 가둔다
function trap(game) {
  for (const b of game.bubbles) {
    if (!b.fly || b.enemy) continue;
    let near = R + FOE.half, found = null;
    for (const e of game.enemies) {
      const d = Math.hypot(e.x - b.x, e.y - FOE.tall / 2 - b.y);
      if (!e.held && d < near) { near = d; found = e; }
    }
    if (!found) continue;
    found.held = true;
    b.enemy = found;
    b.age = 0;
    b.dir = found.x < W / 2 ? 1 : -1; // 구석에서 가둔 적도 가운데를 지나가 손이 닿는다
    b.fly = 0.2; // 코앞에서 가둬도 잠깐 보인 뒤에 터진다
    b.x = clamp(found.x, R, W - R);
    b.y = Math.max(TOP, found.y - FOE.tall / 2);
  }
}

// 몸에 닿은 거품과, 거기에 맞닿아 이어진 거품을 한꺼번에 터뜨린다
function pop(game) {
  const { hero } = game, ready = game.bubbles.filter((b) => !b.fly);
  const chain = new Set(ready.filter((b) => Math.hypot(b.x - clamp(b.x, hero.x - HERO.half, hero.x + HERO.half), b.y - clamp(b.y, hero.y - HERO.tall, hero.y)) < R));
  if (!chain.size) return;
  for (const a of chain) for (const b of ready) if (Math.hypot(a.x - b.x, a.y - b.y) < R * 2 + 6) chain.add(b); // 도는 중에 더한 것도 돈다
  const caught = [...chain].filter((b) => b.enemy), n = caught.length;
  game.bubbles = game.bubbles.filter((b) => !chain.has(b));
  game.enemies = game.enemies.filter((e) => !caught.some((b) => b.enemy === e));
  game.score += 50 * n * n;
  for (const b of chain) game.folded.push({ x: b.x, y: b.y, kind: b.enemy?.kind ?? null, age: 0, points: b === caught[0] ? 50 * n * n : 0 });
}

function escape(game) {
  game.bubbles = game.bubbles.filter((b) => {
    if (!b.enemy || b.age < HOLD) return true;
    Object.assign(b.enemy, { held: false, safe: 0.5, vy: 0, ground: false });
    return false;
  });
}
