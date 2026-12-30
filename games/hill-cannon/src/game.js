// 언덕 포격전의 규칙. 화면 640×400, y는 아래로 커진다. ground[x]는 x번째 세로줄의 땅 높이(y)
export const W = 640, H = 400;
export const R = 11;                  // 대포의 반지름
export const BLAST = 30, REACH = 48;  // 땅을 파는 반지름, 다치는 거리
export const ANGLE = { min: 10, max: 85 }, POWER = { min: 20, max: 100 };
const GRAVITY = 200, WIND = 45;       // 바람은 -1~1에 WIND를 곱한 가로 가속도
const FLOOR = H - 12;                 // 여기보다 깊이는 파이지 않는다
const STEP = 1 / 120, MAX_DT = 0.1;
const speedOf = (power) => power * 4;

// 대포 [0]은 사람(왼쪽, 오른쪽으로 쏨), [1]은 상대
export function newGame(random = Math.random) {
  const game = { random, wins: 0, hp: [100, 100], over: false, rest: 0 };
  setup(game);
  return game;
}
// 이긴 뒤 다음 상대. 체력을 30 되찾는다
export function nextFoe(game) {
  game.hp = [Math.min(100, game.hp[0] + 30), 100];
  setup(game);
}
function setup(game) {
  const { random } = game;
  const waves = [0, 1, 2].map((i) => [(8 + 14 * random()) / (i + 1), (i + 1) * (0.7 + 0.6 * random()), random() * 7]);
  const hill = 30 + 90 * random(), at = W * (0.4 + 0.2 * random());
  game.ground = Array.from({ length: W }, (_, x) => {
    const y = 320 - hill * Math.exp(-(((x - at) / 85) ** 2)) + waves.reduce((s, [a, f, p]) => s + a * Math.sin(x / W * f * 2 * Math.PI + p), 0);
    return Math.min(FLOOR, y);
  });
  game.x = [50 + 50 * random(), W - 50 - 50 * random()].map(Math.round);
  Object.assign(game, { turn: 0, wind: random() * 2 - 1, shell: null, blast: null, won: false });
}

export const height = (game, x) => game.ground[Math.max(0, Math.min(W - 1, Math.round(x)))];
export const cannon = (game, who) => ({ x: game.x[who], y: height(game, game.x[who]) - R });

// 포탄은 포신 끝에서 나와 자기 대포에 곧바로 맞지 않는다. angle은 땅에서 잰 각도(도)
function launch(game, who, angle, power) {
  const a = angle * Math.PI / 180, dir = who ? -1 : 1, c = cannon(game, who), v = speedOf(power);
  return { x: c.x + Math.cos(a) * dir * (R + 12), y: c.y - Math.sin(a) * (R + 12), vx: Math.cos(a) * dir * v, vy: -Math.sin(a) * v, safe: 0.25, who };
}
// 한 스텝. '' 날아감, 'hit' 땅이나 대포에 닿음, 'out' 옆이나 아래로 나감
function fly(game, s) {
  s.vx += game.wind * WIND * STEP;
  s.vy += GRAVITY * STEP;
  s.safe -= STEP;
  const x0 = s.x, y0 = s.y, dx = s.vx * STEP, dy = s.vy * STEP;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2)); // 2px마다 보아 얇은 능선도 놓치지 않는다
  for (let i = 1; i <= n; i++) {
    s.x = x0 + dx * i / n;
    s.y = y0 + dy * i / n;
    if (s.x < 0 || s.x >= W) return 'out';
    if (s.y >= height(game, s.x)) return 'hit';
    for (const who of [0, 1]) {
      const c = cannon(game, who);
      if (!(who === s.who && s.safe > 0) && Math.hypot(s.x - c.x, s.y - c.y) < R + 3) return 'hit';
    }
  }
  return '';
}
// 떨어질 자리. 옆으로 나가면 null. 컴퓨터가 겨눌 때 쓴다
export function landing(game, who, angle, power) {
  const s = launch(game, who, angle, power);
  for (let i = 0; i < 20 / STEP; i++) {
    const r = fly(game, s);
    if (r) return r === 'hit' ? { x: s.x, y: s.y } : null;
  }
  return null;
}

export function fire(game, angle, power) {
  if (game.shell || game.blast || game.over || game.won) return false;
  game.shell = launch(game, game.turn, angle, power);
  return true;
}

export const damage = (d) => (d >= REACH ? 0 : Math.round(55 * (1 - Math.max(0, d - R) / (REACH - R))));
function explode(game, x, y) {
  const hurt = [0, 1].map((who) => { const c = cannon(game, who); return damage(Math.hypot(x - c.x, y - c.y)); });
  for (let i = Math.max(0, Math.ceil(x - BLAST)); i < Math.min(W, x + BLAST); i++) {
    const bottom = y + Math.sqrt(BLAST ** 2 - (i - x) ** 2);
    game.ground[i] = Math.max(game.ground[i], Math.min(FLOOR, bottom));
  }
  game.hp = game.hp.map((v, who) => Math.max(0, v - hurt[who]));
  game.blast = { x, y, hurt, age: 0 };
}

// 포탄이 터지면 blast.age가 0.9초까지 흐른 뒤 차례가 넘어간다
export function update(game, dt) {
  game.rest = Math.min(game.rest + dt, MAX_DT);
  for (; game.rest >= STEP; game.rest -= STEP) {
    if (game.shell) {
      const r = fly(game, game.shell);
      if (!r) continue;
      const { x, y } = game.shell;
      game.shell = null;
      if (r === 'hit') explode(game, x, y);
      else endTurn(game);
    } else if (game.blast && (game.blast.age += STEP) > 0.9) {
      game.blast = null;
      endTurn(game);
    }
  }
}
function endTurn(game) {
  if (game.hp[0] === 0) game.over = true;  // 함께 쓰러지면 진 것이다
  else if (game.hp[1] === 0) { game.won = true; game.wins++; }
  else {
    game.turn = 1 - game.turn;
    game.wind = Math.max(-1, Math.min(1, game.wind + (game.random() - 0.5) * 1.2));
  }
}

// 컴퓨터의 겨냥. 훑어서 찾은 가장 가까운 값에 오차를 더한다. 오차는 이긴 수가 늘수록 준다
export function aim(game) {
  const target = cannon(game, 0);
  let best = { d: Infinity, angle: 45, power: 60 };
  for (let angle = 30; angle <= 80; angle += 5) for (let power = 40; power <= 100; power += 3) {
    const p = landing(game, 1, angle, power), d = p ? Math.hypot(p.x - target.x, p.y - target.y) : Infinity;
    if (d < best.d) best = { d, angle, power };
  }
  const error = Math.max(2.5, 16 - game.wins * 1.8) * (game.random() + game.random() - 1);
  return { angle: best.angle, power: Math.max(POWER.min, Math.min(POWER.max, best.power + error)) };
}
