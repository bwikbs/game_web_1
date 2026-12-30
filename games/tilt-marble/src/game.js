// 기울기 구슬의 규칙. 한 칸이 1이고 벽은 칸 사이의 선이다. x는 오른쪽, y는 화면 아래쪽(3D에서는 +z)
import { BOARDS } from './boards.js';

export const BALL = 0.22, WALL = 0.06;     // 구슬 반지름, 벽 두께의 반
export const HOLE = 0.27, GOAL = 0.3;      // 구멍과 도착점의 반지름. 구슬의 중심이 들어오면 빠진다
export const LIVES = 5;
export const TILT = 0.2;                   // 화면에서 기우는 최대 각 (라디안)
const PULL = 7, DRAG = 0.55, EASE = 9;     // 가장 기울었을 때의 가속도, 구르는 저항 (1/s), 판이 따라 기우는 빠르기 (1/s)
const BOUNCE = 0.35;
const STEP = 1 / 240, MAX_DT = 0.1;        // 최고 속력(PULL / DRAG = 12.7)에서도 한 스텝에 0.053으로 벽(0.12)보다 얇다

// BOARDS의 글을 { w, h, walls: [[x1, y1, x2, y2]], holes: [[x, y]], start, goal }로
export function parse(rows) {
  const h = (rows.length - 1) / 2, w = (rows[0].length - 1) / 2, board = { w, h, walls: [], holes: [], start: null, goal: null };
  for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) {
    const c = rows[j][i], x = i / 2, y = j / 2;
    if (c === '-') board.walls.push([x - 0.5, y, x + 0.5, y]);
    if (c === '|') board.walls.push([x, y - 0.5, x, y + 0.5]);
    if (c === 'S') board.start = [x, y];
    if (c === 'G') board.goal = [x, y];
    if (c === 'O') board.holes.push([x, y]);
    const corner = '1234'.indexOf(c); // 칸의 구석에 치우친 구멍: 1 왼위 2 오른위 3 왼아래 4 오른아래
    if (corner >= 0) board.holes.push([x + (corner % 2 ? 0.22 : -0.22), y + (corner > 1 ? 0.22 : -0.22)]);
  }
  return board;
}

export function newGame() {
  const game = { level: 0, lives: LIVES, time: 0, rest: 0, over: false, won: false, event: '' };
  load(game);
  return game;
}
function load(game) {
  game.board = parse(BOARDS[game.level]);
  spawn(game);
}
function spawn(game) {
  const [x, y] = game.board.start;
  Object.assign(game, { x, y, vx: 0, vy: 0, tiltX: 0, tiltY: 0 });
}

// input: { x, y } 각각 -1~1. event는 이번 update에서 일어난 마지막 일: '' | 'fall' | 'goal'
export function update(game, dt, input) {
  game.event = '';
  game.rest = Math.min(game.rest + dt, MAX_DT);
  for (; game.rest >= STEP && !game.over; game.rest -= STEP) step(game, input);
}

export function step(game, input) {
  const { board } = game, ease = 1 - Math.exp(-EASE * STEP), drag = Math.exp(-DRAG * STEP);
  game.time += STEP;
  game.tiltX += (input.x - game.tiltX) * ease;
  game.tiltY += (input.y - game.tiltY) * ease;
  game.vx = (game.vx + game.tiltX * PULL * STEP) * drag;
  game.vy = (game.vy + game.tiltY * PULL * STEP) * drag;
  game.x += game.vx * STEP;
  game.y += game.vy * STEP;
  for (const [x1, y1, x2, y2] of board.walls) { // 벽에서 가장 가까운 점으로부터 밀어낸다. 모서리도 저절로 둥글게 닿는다
    const px = Math.max(x1, Math.min(x2, game.x)), py = Math.max(y1, Math.min(y2, game.y));
    const dx = game.x - px, dy = game.y - py, d = Math.hypot(dx, dy);
    if (d >= BALL + WALL || !d) continue;
    const nx = dx / d, ny = dy / d, vn = game.vx * nx + game.vy * ny;
    game.x = px + nx * (BALL + WALL);
    game.y = py + ny * (BALL + WALL);
    if (vn < 0) { // 벽을 따라가는 속도는 그대로 둔다
      const j = vn * (1 + (vn < -0.5 ? BOUNCE : 0));
      game.vx -= j * nx;
      game.vy -= j * ny;
    }
  }
  if (Math.hypot(game.x - board.goal[0], game.y - board.goal[1]) < GOAL) {
    game.event = 'goal';
    if (game.level === BOARDS.length - 1) game.over = game.won = true;
    else { game.level++; load(game); }
  } else if (board.holes.some(([x, y]) => Math.hypot(game.x - x, game.y - y) < HOLE)) {
    game.event = 'fall';
    if (--game.lives === 0) game.over = true;
    else spawn(game);
  }
}
