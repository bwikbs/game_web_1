// 벽돌 부수기의 규칙. 화면 480×640, y는 아래로 커진다
export const W = 480, H = 640;
export const BALL = 7, PADDLE = { w: 92, h: 14, y: 590 };
export const LIVES = 3;
export const COLS = 10, BW = 46, BH = 22, LEFT = 10, TOP = 70; // 벽돌 한 칸. 그릴 때는 1px씩 안으로
const PADDLE_SPEED = 620, SPREAD = Math.PI / 3; // 받침대 끝에 맞으면 수직에서 60°로 튄다. 그래서 언제나 세로 속도가 속력의 반 이상이다
const STEP = 1 / 240, MAX_DT = 0.1;   // 최고 속력에서도 한 스텝에 2.7px로 공의 반지름보다 작다
// 1, 2는 깨는 데 필요한 횟수
export const LEVELS = [
  ['1111111111', '1111111111', '1111111111', '1111111111'],
  ['2.2.22.2.2', '1111111111', '.11111111.', '..111111..', '...1111...'],
  ['2222222222', '1........1', '1.111111.1', '1.1....1.1', '1.111111.1', '1........1', '1111111111'],
  ['1...22...1', '.1.2222.1.', '..122221..', '.1.2222.1.', '1...22...1', '1111111111'],
  ['2121212121', '1212121212', '2121212121', '1212121212', '2121212121', '1212121212'],
];
export const speedAt = (level, hits) => Math.min(640, 400 + level * 30 + hits * 2);

export function newGame() {
  const game = { level: 0, score: 0, lives: LIVES, paddle: W / 2, rest: 0, over: false, won: false, event: '' };
  load(game);
  return game;
}
function load(game) {
  game.bricks = LEVELS[game.level].flatMap((row, j) => [...row].flatMap((c, i) => (c === '.' ? [] : [{ x: LEFT + i * BW, y: TOP + j * BH, hits: Number(c), full: Number(c), row: j }])));
  serve(game);
}
function serve(game) {
  game.ball = { x: game.paddle, y: PADDLE.y - BALL, vx: 0, vy: 0 };
  game.held = true; // 받침대에 붙어 있다
  game.hits = 0;
}
export function launch(game) {
  if (!game.held || game.over) return;
  const v = speedAt(game.level, 0);
  game.held = false;
  Object.assign(game.ball, { vx: v * Math.sin(0.35), vy: -v * Math.cos(0.35) });
}

// input: { x: -1~1 } 또는 { to: 받침대를 보낼 자리 }. event는 이번 update의 마지막 일: '' | 'brick' | 'paddle' | 'lost' | 'level'
export function update(game, dt, input) {
  game.event = '';
  game.rest = Math.min(game.rest + dt, MAX_DT);
  for (; game.rest >= STEP && !game.over; game.rest -= STEP) step(game, input);
}

const touches = (ball, x, y, w, h) => Math.hypot(ball.x - Math.max(x, Math.min(x + w, ball.x)), ball.y - Math.max(y, Math.min(y + h, ball.y))) < BALL;

export function step(game, input) {
  const { ball } = game, half = PADDLE.w / 2, reach = PADDLE_SPEED * STEP;
  const move = input.to === undefined ? (input.x ?? 0) * reach : Math.max(-reach * 3, Math.min(reach * 3, input.to - game.paddle));
  game.paddle = Math.max(half, Math.min(W - half, game.paddle + move));
  if (game.held) { ball.x = game.paddle; return; }
  // 가로와 세로를 따로 움직인다. 닿으면 그 축만 되돌리고 한 번 뒤집어, 두 벽돌에 함께 닿아도 두 번 뒤집히지 않는다
  for (const [at, v, low, high] of [['x', 'vx', BALL, W - BALL], ['y', 'vy', BALL, Infinity]]) {
    ball[at] += ball[v] * STEP;
    if (ball[at] < low) { ball[at] = low; ball[v] = Math.abs(ball[v]); }
    if (ball[at] > high) { ball[at] = high; ball[v] = -Math.abs(ball[v]); }
    const struck = game.bricks.filter((b) => touches(ball, b.x, b.y, BW, BH));
    if (!struck.length) continue;
    ball[at] -= ball[v] * STEP;
    ball[v] = -ball[v];
    for (const b of struck) {
      b.hits--;
      game.score += 10 * (game.level + 1);
    }
    game.bricks = game.bricks.filter((b) => b.hits > 0);
    game.hits++;
    game.event = 'brick';
    const k = speedAt(game.level, game.hits) / Math.hypot(ball.vx, ball.vy);
    ball.vx *= k;
    ball.vy *= k;
  }
  if (!game.bricks.length) {
    game.event = 'level';
    if (game.level === LEVELS.length - 1) { game.score += game.lives * 500; game.over = game.won = true; } else { game.level++; load(game); }
    return;
  }
  // 내려올 때만 받침대에 맞는다. 옆면에 끼지 않는다
  if (ball.vy > 0 && touches(ball, game.paddle - half, PADDLE.y, PADDLE.w, PADDLE.h)) {
    const a = Math.max(-1, Math.min(1, (ball.x - game.paddle) / half)) * SPREAD, v = Math.hypot(ball.vx, ball.vy);
    ball.y = Math.min(ball.y, PADDLE.y - BALL);
    ball.vx = v * Math.sin(a);
    ball.vy = -v * Math.cos(a);
    game.event = 'paddle';
  }
  if (ball.y > H + BALL) {
    game.event = 'lost';
    if (--game.lives === 0) game.over = true;
    else serve(game);
  }
}
