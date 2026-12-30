// 규칙 전부. Three.js와 DOM을 쓰지 않아 Node에서 그대로 검사한다.
// 배는 z=0에 있고 장애물 줄이 -z에서 다가온다. 한 줄은 3×3칸이다.
export const LANE = 4;      // 칸 간격. 배의 중심은 ±LANE까지 움직인다
export const HIT = 2.1;     // 배와 블록의 중심 거리가 이보다 가까우면 닿음. LANE/2보다 커야 칸 사이 틈에 숨을 수 없다
export const DEPTH = 2;     // 앞뒤로 닿는 거리
export const GAP = 40;      // 줄 간격
export const ROWS = 4;
export const SPEED_MIN = 22;
export const SPEED_MAX = 52;
const ACCEL = 0.3;          // 100초 뒤 최고 속도
const MOVE = 20;            // 상하좌우 최고 속도
const GRIP = 16;            // 클수록 입력에 빨리 반응
const STAR_SCORE = 50;
const PASSED = 6;           // 이만큼 지나간 줄을 맨 앞으로 되돌린다
const MAX_DT = 0.05;        // 멈췄다 돌아온 긴 프레임은 느려질 뿐 건너뛰지 않는다
const STEP = 1 / 120;

export const cellX = (i) => (i % 3 - 1) * LANE;
export const cellY = (i) => (Math.floor(i / 3) - 1) * LANE;
export const clamp = (v, max) => Math.max(-max, Math.min(max, v));

export function newGame(random = Math.random) {
  const game = { random, x: 0, y: 0, vx: 0, vy: 0, time: 0, distance: 0, stars: 0, over: false, rows: [] };
  for (let i = 0; i < ROWS; i++) game.rows.push(fillRow(game, { z: -GAP * (i + 1.5) }));
  return game;
}

// 별은 언제나 빈칸에 놓이므로 줄마다 지나갈 칸이 하나는 있다
function fillRow(game, row) {
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  for (let i = 8; i > 0; i--) {
    const j = Math.floor(game.random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  row.star = cells.pop();
  row.blocks = cells.slice(0, Math.min(7, 2 + Math.floor(game.time / 20 + game.random())));
  return row;
}

export const speed = (game) => Math.min(SPEED_MAX, SPEED_MIN + ACCEL * game.time);
export const score = (game) => Math.floor(game.distance) + game.stars * STAR_SCORE;

// 끌기: 목표 위치로 가는 입력값(-1~1)
export const follow = (target, pos) => clamp((target - pos) * 0.45, 1);

// input: { x, y } 각각 -1~1
export function update(game, dt, input) {
  for (let left = Math.min(dt, MAX_DT); left > 0 && !game.over; left -= STEP) {
    step(game, Math.min(left, STEP), input);
  }
}

function step(game, h, input) {
  // 지수 감속을 정확히 적분해 프레임률이 달라도 같은 자리에 온다
  const ease = 1 - Math.exp(-GRIP * h);
  const move = (pos, v, target) => clamp(pos + target * h + (v - target) * ease / GRIP, LANE);
  const tx = input.x * MOVE, ty = input.y * MOVE;
  game.x = move(game.x, game.vx, tx);
  game.y = move(game.y, game.vy, ty);
  game.vx += (tx - game.vx) * ease;
  game.vy += (ty - game.vy) * ease;
  if (Math.abs(game.x) === LANE) game.vx = 0; // 벽에 붙어 있다가도 바로 돌아 나온다
  if (Math.abs(game.y) === LANE) game.vy = 0;

  const from = speed(game);
  game.time += h;
  const ds = (from + speed(game)) / 2 * h;
  game.distance += ds;

  const touches = (i) => Math.abs(cellX(i) - game.x) < HIT && Math.abs(cellY(i) - game.y) < HIT;
  for (const row of game.rows) {
    row.z += ds;
    if (Math.abs(row.z) < DEPTH) {
      if (row.blocks.some(touches)) {
        game.over = true; // 같은 순간에 닿은 별은 세지 않는다
      } else if (row.star >= 0 && touches(row.star)) {
        game.stars++;
        row.star = -1;
      }
    } else if (row.z > PASSED) {
      row.z -= GAP * ROWS;
      fillRow(game, row);
    }
  }
}

// 세로 화면에서도 좌우 이동 범위(배의 폭까지 ±5)가 보이도록 넓힌 세로 시야각
export const CAMERA_Z = 12;
export const viewFov = (aspect) => Math.max(60, Math.atan(5 / CAMERA_Z / aspect) * 360 / Math.PI);
