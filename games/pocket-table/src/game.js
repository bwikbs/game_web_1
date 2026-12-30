// 포켓 당구의 규칙. 위에서 본 2D이고 단위는 cm. 화면만 3D다
export const W = 200, D = 100;       // 공의 중심이 아니라 쿠션 안쪽의 크기 (x: 0~W, y: 0~D)
export const R = 3;
export const COLORS = 10, CHANCES = 5;
// [x, y, 빠지는 반지름]: 공의 중심이 이 안에 들어오면 빠진다
export const POCKETS = [[0, 0, 8.5], [W, 0, 8.5], [0, D, 8.5], [W, D, 8.5], [W / 2, -1.5, 8], [W / 2, D + 1.5, 8]];
export const HEAD = { x: 50, y: D / 2 }; // 흰 공의 자리
export const MAX_SPEED = 480;
const ROLL = 24, AIR = 0.3;         // 멈추는 힘 (cm/s²)과 속력에 비례하는 감쇠 (1/s)
const BALL_E = 0.95, RAIL_E = 0.78, STOP = 3;
const STEP = 1 / 240, MAX_DT = 0.1;  // 최고 속력에서도 한 스텝에 2cm로 공의 반지름보다 작다

export function newGame(random = Math.random) {
  const game = { random, balls: [], moving: false, chances: CHANCES, potted: 0, racks: 0, shots: 0, turn: null, rest: 0, over: false };
  rack(game);
  return game;
}
// 공 0은 흰 공, 1~10은 삼각형으로 놓은 색 공
function rack(game) {
  game.balls = [{ ...HEAD, vx: 0, vy: 0, in: false }];
  for (let line = 0; line < 4; line++) for (let i = 0; i <= line; i++) {
    game.balls.push({ // 조금 띄우고 흩어 깨질 때마다 다르게
      x: 140 + line * (R * 1.78) + game.random() * 0.1, y: D / 2 + (i - line / 2) * (R * 2 + 0.15) + (game.random() - 0.5) * 0.1, vx: 0, vy: 0, in: false,
    });
  }
  game.racks++;
  game.opening = true; // 깨는 첫 타는 못 넣어도 기회를 잃지 않는다
}

export function shoot(game, angle, power) { // power: 0~1
  if (game.moving || game.over) return false;
  const v = 60 + (MAX_SPEED - 60) * Math.max(0, Math.min(1, power));
  Object.assign(game.balls[0], { vx: Math.cos(angle) * v, vy: Math.sin(angle) * v });
  Object.assign(game, { moving: true, turn: { potted: [], scratch: false, opening: game.opening }, opening: false });
  game.shots++;
  return true;
}

export function update(game, dt) {
  game.rest = Math.min(game.rest + dt, MAX_DT);
  for (; game.rest >= STEP; game.rest -= STEP) if (game.moving) step(game);
}

export function step(game) {
  const balls = game.balls.filter((b) => !b.in);
  for (const b of balls) {
    const v = Math.hypot(b.vx, b.vy);
    if (!v) continue;
    b.x += b.vx * STEP;
    b.y += b.vy * STEP;
    const next = v - (ROLL + AIR * v) * STEP, k = next < STOP ? 0 : next / v; // 아주 느리면 멈춘다
    b.vx *= k;
    b.vy *= k;
  }
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) hit(balls[i], balls[j]);
  for (const b of balls) {
    if (POCKETS.some(([x, y, r]) => Math.hypot(b.x - x, b.y - y) < r)) {
      Object.assign(b, { in: true, vx: 0, vy: 0 });
      const i = game.balls.indexOf(b);
      if (i === 0) game.turn.scratch = true;
      else game.turn.potted.push(i);
      continue;
    }
    if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx) * RAIL_E; } else if (b.x > W - R) { b.x = W - R; b.vx = -Math.abs(b.vx) * RAIL_E; }
    if (b.y < R) { b.y = R; b.vy = Math.abs(b.vy) * RAIL_E; } else if (b.y > D - R) { b.y = D - R; b.vy = -Math.abs(b.vy) * RAIL_E; }
  }
  if (balls.every((b) => b.in || (!b.vx && !b.vy))) settle(game);
}

export function hit(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (d >= R * 2 || !d) return;
  const nx = dx / d, ny = dy / d, push = (R * 2 - d) / 2;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (closing <= 0) return; // 멀어지는 두 공에는 충격을 주지 않는다
  const j = closing * (1 + BALL_E) / 2;
  a.vx -= j * nx; a.vy -= j * ny;
  b.vx += j * nx; b.vy += j * ny;
}

function settle(game) { // 모두 멈춰 차례가 끝났다
  const { potted, scratch, opening } = game.turn;
  game.moving = false;
  game.potted += potted.length;
  if (scratch || (!potted.length && !opening)) game.chances--;
  if (game.balls.slice(1).every((b) => b.in)) rack(game);
  else if (scratch) place(game);
  if (game.chances <= 0) game.over = true;
}
// 흰 공을 제자리에. 다른 공이 있으면 가까운 빈자리로
function place(game) {
  const others = game.balls.slice(1).filter((b) => !b.in);
  const free = (x, y) => others.every((b) => Math.hypot(b.x - x, b.y - y) > R * 2 + 0.2);
  for (let r = 0; ; r += 2) for (let k = 0; k < 16; k++) {
    const x = HEAD.x + Math.cos(k * Math.PI / 8) * r, y = HEAD.y + Math.sin(k * Math.PI / 8) * r;
    if (x > R + 8 && x < W - R - 8 && y > R + 8 && y < D - R - 8 && free(x, y)) {
      game.balls[0] = { x, y, vx: 0, vy: 0, in: false };
      return;
    }
  }
}

// 겨눔선: 흰 공이 처음 닿거나 포켓에 빠지는 자리(x, y)와, 공에 닿으면 그 공의 번호와 나아갈 방향
export function aimLine(game, angle) {
  const { x, y } = game.balls[0], dx = Math.cos(angle), dy = Math.sin(angle);
  let t = Math.min(dx > 0 ? (W - R - x) / dx : dx < 0 ? (R - x) / dx : Infinity, dy > 0 ? (D - R - y) / dy : dy < 0 ? (R - y) / dy : Infinity), ball = 0;
  game.balls.forEach((b, i) => {
    if (!i || b.in) return;
    const along = (b.x - x) * dx + (b.y - y) * dy, off = (b.x - x) * dy - (b.y - y) * dx;
    if (along <= 0 || Math.abs(off) >= R * 2) return;
    const at = along - Math.sqrt(4 * R * R - off * off);
    if (at < t) { t = Math.max(0, at); ball = i; }
  });
  for (const [px, py, r] of POCKETS) {
    const along = (px - x) * dx + (py - y) * dy, off = (px - x) * dy - (py - y) * dx;
    if (along <= 0 || Math.abs(off) >= r) continue;
    const at = along - Math.sqrt(r * r - off * off);
    if (at < t) { t = Math.max(0, at); ball = 0; }
  }
  const end = { x: x + dx * t, y: y + dy * t, ball, nx: 0, ny: 0 };
  if (ball) { const b = game.balls[ball], d = Math.hypot(b.x - end.x, b.y - end.y) || 1; end.nx = (b.x - end.x) / d; end.ny = (b.y - end.y) / d; }
  return end;
}
