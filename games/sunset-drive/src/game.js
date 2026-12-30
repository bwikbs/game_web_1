// 노을 질주의 규칙. 위에서 본 2D이고 단위는 m. 진행 방향 heading은 +x에서 +z로 도는 각이다
const POINTS = [ // 닫힌 곡선이 지나는 점 [x, z]
  [0, 0], [120, -8], [230, 10], [300, 80], [285, 170], [200, 195], [150, 250], [185, 330], [150, 410],
  [50, 420], [-20, 360], [-30, 270], [-110, 230], [-190, 180], [-200, 80], [-120, 10],
];
export const HALF = 6;                // 도로의 반폭
export const LAPS = 3, GATES = 6;     // 바퀴 수, 한 바퀴의 통과 지점 수 (0번이 출발선)
export const MAX_SPEED = 58;
const SPACING = 2;                    // 표본 간격
const POWER = 15, BRAKE = 34, COAST = 5; // 가속·감속·놓았을 때 (m/s²)
const GRASS = 1.6, GRASS_SPEED = 14;  // 길 밖에서 GRASS_SPEED로 느려지는 빠르기 (1/s)
const LOST = 45;                      // 길에서 이만큼 벗어나면 도로 가운데로 되돌린다
const GRIP = 28;                      // 옆으로 버티는 가속도. 빠를수록 크게 돈다
const TURN = 1.9, WHEEL = 7;          // 느릴 때의 최대 회전 (rad/s), 핸들이 따라오는 빠르기 (1/s)
export const START_TIME = 25, BONUS = 7; // 처음 시간과 통과 지점마다 더하는 시간 (초)
const STEP = 1 / 120, MAX_DT = 0.1;

// 도로를 SPACING마다 하나씩: { x, z, dx, dz(진행 방향), bend(곡률, 오른쪽이 +) }
export const ROAD = build();
function build() {
  const n = POINTS.length, fine = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => POINTS[(i + k + n) % n]);
    for (let k = 0; k < 200; k++) { // Catmull-Rom
      const t = k / 200, at = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      fine.push([at(0), at(1)]);
    }
  }
  let length = 0;
  const upto = fine.map((p, i) => { const q = fine[(i + 1) % fine.length], before = length; length += Math.hypot(q[0] - p[0], q[1] - p[1]); return before; });
  const count = Math.round(length / SPACING), road = [];
  for (let i = 0, k = 0; i < count; i++) {
    const at = i * length / count;
    while (k + 1 < fine.length && upto[k + 1] <= at) k++;
    const p = fine[k], q = fine[(k + 1) % fine.length], t = (at - upto[k]) / ((upto[k + 1] ?? length) - upto[k]);
    road.push({ x: p[0] + (q[0] - p[0]) * t, z: p[1] + (q[1] - p[1]) * t });
  }
  road.forEach((r, i) => {
    const a = road.at(i - 1), b = road[(i + 1) % count], d = Math.hypot(b.x - a.x, b.z - a.z);
    r.dx = (b.x - a.x) / d;
    r.dz = (b.z - a.z) / d;
  });
  road.forEach((r, i) => { const a = road.at(i - 1), b = road[(i + 1) % count]; r.bend = (a.dx * b.dz - a.dz * b.dx) / (2 * SPACING); });
  return road;
}
export const GATE_AT = Array.from({ length: GATES }, (_, i) => Math.round(i * ROAD.length / GATES));

export function newGame() {
  const { x, z, dx, dz } = ROAD.at(-4); // 출발선 바로 뒤
  return {
    x, z, heading: Math.atan2(dz, dx), speed: 0, wheel: 0, near: ROAD.length - 4, side: 0,
    time: 0, left: START_TIME, lap: 0, gate: 0, rest: 0, over: false, won: false, event: '',
  };
}

// input: { steer: -1~1 (오른쪽이 +), gas: 0~1, brake: 0~1 }. event: '' | 'gate' | 'lap'
export function update(game, dt, input) {
  game.event = '';
  game.rest = Math.min(game.rest + dt, MAX_DT);
  for (; game.rest >= STEP && !game.over; game.rest -= STEP) step(game, input);
}

export function step(game, { steer, gas, brake }) {
  game.time += STEP;
  game.left -= STEP;
  game.wheel += (steer - game.wheel) * (1 - Math.exp(-WHEEL * STEP));
  const v = game.speed;
  // 최고 속력에서 공기 저항이 엔진과 같아진다
  let a = POWER * gas - POWER * (v / MAX_SPEED) ** 2 - (gas ? 0 : COAST) - BRAKE * brake;
  if (Math.abs(game.side) > HALF && v > GRASS_SPEED) a -= GRASS * (v - GRASS_SPEED);
  game.speed = Math.max(0, v + a * STEP);
  // 느리면 TURN까지, 빠르면 옆으로 버티는 힘만큼만 돈다. 멈춰 있으면 돌지 않는다
  game.heading += game.wheel * Math.min(TURN * Math.min(1, game.speed / 8), GRIP / Math.max(1, game.speed)) * STEP;
  game.x += Math.cos(game.heading) * game.speed * STEP;
  game.z += Math.sin(game.heading) * game.speed * STEP;
  locate(game);
  if (Math.abs(game.side) > LOST) recover(game);
  const from = GATE_AT[game.gate], passed = (game.near - from + ROAD.length) % ROAD.length;
  if (passed < 10 && Math.abs(game.side) < HALF * 3) { // 다음 통과 지점만 인정한다
    game.gate = (game.gate + 1) % GATES;
    if (from === 0) game.lap++;               // 처음 출발선을 넘으면 1바퀴째가 된다
    if (game.lap > LAPS) game.over = game.won = true;
    else if (game.lap > 1 || from !== 0) game.left += BONUS;
    game.event = from === 0 ? 'lap' : 'gate';
  }
  if (!game.won && game.left <= 0) { game.left = 0; game.over = true; }
}

// 직전 자리의 이웃에서만 찾아, 길이 가까이 지나는 곳에서 건너뛰지 않는다
function locate(game) {
  const n = ROAD.length;
  let best = Infinity, at = game.near;
  for (let k = -6; k <= 6; k++) {
    const i = (game.near + k + n) % n, d = (ROAD[i].x - game.x) ** 2 + (ROAD[i].z - game.z) ** 2;
    if (d < best) { best = d; at = i; }
  }
  const r = ROAD[at];
  game.near = at;
  game.side = (game.z - r.z) * r.dx - (game.x - r.x) * r.dz; // 도로 가운데에서의 거리, 오른쪽이 +
}

function recover(game) {
  const { x, z, dx, dz } = ROAD[game.near];
  Object.assign(game, { x, z, heading: Math.atan2(dz, dx), speed: 0, wheel: 0, side: 0 });
}
