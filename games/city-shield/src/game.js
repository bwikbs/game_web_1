// 유성 방어막의 규칙. 화면 480×600, y는 아래로 커진다
export const W = 480, H = 600, GROUND = 560;
export const CITY_X = [50, 115, 180, 300, 365, 430], BASE = { x: 240, y: GROUND - 14 };
const SHOT = 620;                       // 요격탄 속력
export const BLAST = 40, GROW = 0.35, FADE = 0.5; // 폭발의 최대 반지름, 커지고 줄어드는 시간
const CHAIN = 26;                       // 터진 유성이 내는 작은 폭발의 반지름
const STEP = 1 / 120, MAX_DT = 0.1;
export const waveOf = (n) => ({ count: 8 + n * 2, speed: Math.min(150, 40 + n * 8), ammo: 14 + n * 2, spread: Math.max(6, 12 - n * 0.6) });

export function newGame(random = Math.random) {
  const game = { random, wave: 0, score: 0, cities: CITY_X.map(() => true), meteors: [], shots: [], blasts: [], queue: [], ammo: 0, time: 0, pause: 0, bonus: null, rest: 0, over: false };
  startWave(game);
  return game;
}
function startWave(game) {
  const { random } = game, w = waveOf(++game.wave);
  game.ammo = w.ammo;
  game.time = 0;
  game.bonus = null;
  game.queue = Array.from({ length: w.count }, () => {
    const x = 20 + random() * (W - 40), to = CITY_X[Math.floor(random() * CITY_X.length)]; // 무너진 도시도 노린다
    const d = Math.hypot(to - x, GROUND), v = w.speed * (0.85 + 0.3 * random());
    return { at: random() * w.spread, x0: x, x, y: -10, vx: (to - x) / d * v, vy: GROUND / d * v };
  }).sort((a, b) => b.at - a.at); // 뒤에서부터 꺼낸다
}

export function fire(game, x, y) {
  if (game.over || !game.ammo || game.pause) return false;
  const to = { x: Math.max(0, Math.min(W, x)), y: Math.max(0, Math.min(GROUND - 40, y)) };
  const d = Math.hypot(to.x - BASE.x, to.y - BASE.y) || 1;
  game.ammo--;
  game.shots.push({ x: BASE.x, y: BASE.y, to, left: d, dx: (to.x - BASE.x) / d, dy: (to.y - BASE.y) / d });
  return true;
}
export const radius = (b) => (b.age < GROW ? b.size * b.age / GROW : Math.max(0, b.size * (1 - (b.age - GROW) / FADE)));

export function update(game, dt) {
  game.rest = Math.min(game.rest + dt, MAX_DT);
  for (; game.rest >= STEP && !game.over; game.rest -= STEP) step(game);
}

export function step(game) {
  if (game.pause) { // 물결 사이. bonus를 보여 준다
    game.pause = Math.max(0, game.pause - STEP);
    if (!game.pause) startWave(game);
    return;
  }
  game.time += STEP;
  while (game.queue.length && game.queue.at(-1).at <= game.time) game.meteors.push(game.queue.pop());
  game.shots = game.shots.filter((s) => {
    s.left -= SHOT * STEP;
    s.x += s.dx * SHOT * STEP;
    s.y += s.dy * SHOT * STEP;
    if (s.left > 0) return true;
    game.blasts.push({ x: s.to.x, y: s.to.y, size: BLAST, age: 0 }); // 목표를 지나치지 않는다
    return false;
  });
  for (const b of game.blasts) b.age += STEP;
  game.blasts = game.blasts.filter((b) => b.age < GROW + FADE);
  for (const m of game.meteors) { m.x += m.vx * STEP; m.y += m.vy * STEP; }
  // 같은 스텝이면 요격이 착탄보다 먼저다. 터진 유성은 곧바로 빠져 두 번 세지 않는다
  const chained = [];
  game.meteors = game.meteors.filter((m) => {
    if (game.blasts.some((b) => !b.harmless && Math.hypot(b.x - m.x, b.y - m.y) < radius(b) + 4)) {
      game.score += 25;
      chained.push({ x: m.x, y: m.y, size: CHAIN, age: 0 });
      return false;
    }
    if (m.y < GROUND) return true;
    const hit = CITY_X.findIndex((x) => Math.abs(x - m.x) < 24);
    if (hit >= 0) game.cities[hit] = false;
    game.blasts.push({ x: m.x, y: GROUND, size: 22, age: GROW, harmless: true });
    return false;
  });
  game.blasts.push(...chained);
  if (!game.cities.includes(true)) { game.over = true; return; }
  if (!game.queue.length && !game.meteors.length && !game.shots.length && !game.blasts.length) {
    const cities = game.cities.filter(Boolean).length;
    game.bonus = { cities: cities * 100, ammo: game.ammo * 5 };
    game.score += game.bonus.cities + game.bonus.ammo;
    game.pause = 2;
  }
}
