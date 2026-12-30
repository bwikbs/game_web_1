// 행성 골프의 규칙. 화면 480×600, y는 아래로 커진다
export const W = 480, H = 600;
export const BALL = 6, CUP = 15, LIMIT = 8;
const PULL = 300;             // 행성 표면에서 당기는 가속도 (px/s², 행성마다 배수가 있다)
const CUP_PULL = 1.6;         // 홀도 반지름 CUP인 작은 행성처럼 당긴다
const DRAG = 0.12;            // 우주 먼지. 조금씩 느려져 언젠가는 행성에 내린다 (1/s)
const BOUNCE = 0.45, SLIDE = 0.8, REST = 26; // 튕김, 표면을 따라 남는 속도, 이보다 느리면 붙는다
const MARGIN = 110, MAX_FLIGHT = 12;
const STEP = 1 / 120, MAX_DT = 0.1; // 최고 속력 약 450px/s에서도 한 스텝에 4px로 공의 지름보다 작다
export const POWER = { min: 5, max: 100 };
const speedOf = (power) => 40 + power * 2.8;

// planets: [x, y, 반지름, 당기는 힘의 배수]
export const HOLES = [
  { par: 2, tee: [240, 520], cup: [240, 90], planets: [[130, 300, 42, 1]] },
  { par: 2, tee: [90, 520], cup: [390, 90], planets: [[240, 300, 62, 1]] },
  { par: 3, tee: [240, 540], cup: [240, 80], planets: [[240, 300, 70, 1.1]] },
  { par: 3, tee: [80, 90], cup: [80, 510], planets: [[90, 300, 58, 1], [350, 300, 46, 1.2]] },
  { par: 3, tee: [420, 530], cup: [70, 90], planets: [[320, 380, 45, 1.1], [170, 220, 50, 1.1]] },
  { par: 3, tee: [60, 300], cup: [420, 300], planets: [[180, 200, 40, 1.2], [240, 320, 44, 1.2], [310, 430, 40, 1.2]] },
  { par: 3, tee: [240, 550], cup: [240, 300], planets: [[240, 420, 44, 1], [130, 250, 40, 1], [350, 250, 40, 1]] },
  { par: 4, tee: [60, 540], cup: [420, 60], planets: [[150, 420, 46, 1.2], [330, 420, 38, 1], [150, 180, 38, 1], [330, 180, 50, 1.2]] },
  { par: 4, tee: [60, 60], cup: [240, 330], planets: [[240, 200, 48, 1.2], [110, 330, 40, 1.1], [370, 330, 40, 1.1], [240, 460, 48, 1.2]] },
];

export function newGame() {
  const game = { hole: 0, scores: [], over: false, rest: 0 };
  tee(game);
  return game;
}
function tee(game) {
  const [x, y] = HOLES[game.hole].tee;
  Object.assign(game, { ball: { x, y, vx: 0, vy: 0 }, from: { x, y }, strokes: 0, flying: false, flight: 0, event: '' });
}

// 공을 한 스텝 옮긴다. '' 날아감, 'cup' 들어감, 'rest' 멈춤, 'out' 밖으로 나감. 예상 경로도 이 함수로 그린다
export function step(ball, hole) {
  let ax = 0, ay = 0;
  for (const [x, y, r, k] of [...hole.planets, [...hole.cup, CUP, CUP_PULL]]) {
    const dx = x - ball.x, dy = y - ball.y, d = Math.max(r, Math.hypot(dx, dy));
    const a = PULL * k * r * r / (d * d * d);
    ax += dx * a;
    ay += dy * a;
  }
  ball.vx += (ax - ball.vx * DRAG) * STEP;
  ball.vy += (ay - ball.vy * DRAG) * STEP;
  ball.x += ball.vx * STEP;
  ball.y += ball.vy * STEP;
  if (Math.hypot(ball.x - hole.cup[0], ball.y - hole.cup[1]) < CUP) return 'cup';
  for (const [x, y, r] of hole.planets) {
    const dx = ball.x - x, dy = ball.y - y, d = Math.hypot(dx, dy) || 1;
    if (d >= r + BALL) continue;
    const nx = dx / d, ny = dy / d, vn = ball.vx * nx + ball.vy * ny;
    ball.x = x + nx * (r + BALL);
    ball.y = y + ny * (r + BALL);
    if (vn >= 0) continue;
    const tx = (ball.vx - vn * nx) * SLIDE, ty = (ball.vy - vn * ny) * SLIDE;
    ball.vx = tx - vn * BOUNCE * nx;
    ball.vy = ty - vn * BOUNCE * ny;
    if (Math.hypot(ball.vx, ball.vy) < REST) { ball.vx = ball.vy = 0; return 'rest'; }
  }
  return ball.x < -MARGIN || ball.x > W + MARGIN || ball.y < -MARGIN || ball.y > H + MARGIN ? 'out' : '';
}

const launch = (from, angle, power) => ({ x: from.x, y: from.y, vx: Math.cos(angle) * speedOf(power), vy: Math.sin(angle) * speedOf(power) });

// 예상 경로의 점들 (앞의 seconds초만)
export function preview(game, angle, power, seconds = 0.7) {
  const ball = launch(game.ball, angle, power), points = [];
  for (let i = 1; i <= seconds / STEP; i++) {
    if (step(ball, HOLES[game.hole])) break;
    if (i % 6 === 0) points.push([ball.x, ball.y]);
  }
  return points;
}

export function shoot(game, angle, power) {
  if (game.flying || game.over || game.event === 'cup' || game.event === 'limit') return false;
  game.from = { x: game.ball.x, y: game.ball.y };
  game.ball = launch(game.ball, angle, power);
  Object.assign(game, { flying: true, flight: 0, event: '' });
  game.strokes++;
  return true;
}

// game.event: 'cup'과 'limit'(8타)이면 홀이 끝난 것이다. 화면이 결과를 보인 뒤 nextHole을 부른다
export function update(game, dt) {
  game.rest = Math.min(game.rest + dt, MAX_DT);
  for (; game.rest >= STEP; game.rest -= STEP) {
    if (!game.flying) continue;
    game.flight += STEP;
    let result = step(game.ball, HOLES[game.hole]);
    if (!result && game.flight > MAX_FLIGHT) result = 'out'; // 끝없이 도는 공
    if (!result) continue;
    game.flying = false;
    game.event = result;
    if (result === 'cup') continue;
    if (result === 'out') {
      game.strokes++;
      game.ball = { ...game.from, vx: 0, vy: 0 };
    }
    if (game.strokes >= LIMIT) { game.strokes = LIMIT; game.event = 'limit'; }
  }
}

export function nextHole(game) {
  if (game.over || (game.event !== 'cup' && game.event !== 'limit')) return;
  game.scores.push(game.strokes);
  if (++game.hole === HOLES.length) { game.hole--; game.over = true; } else tee(game);
}
export const total = (game) => game.scores.reduce((a, b) => a + b, 0);
