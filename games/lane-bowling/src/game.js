// 볼링의 규칙. 위에서 본 2D이고 단위는 m. x는 레인의 가로(가운데 0), z는 파울선에서 핀 쪽으로 커진다
export const HALF = 0.525;            // 레인의 반폭
export const BALL = 0.108, PIN = 0.06; // 반지름
export const HEAD_Z = 18.3, END_Z = 19.6;
const GAP = 0.305;
export const SPOTS = [];              // 핀 1~10의 자리
for (let line = 0; line < 4; line++) for (let i = 0; i <= line; i++) SPOTS.push({ x: (i - line / 2) * GAP, z: HEAD_Z + line * GAP * Math.sqrt(3) / 2 });

export const SPEED = { min: 6, max: 10 };
export const AIM = 0.045;             // 방향 눈금 끝의 기울기 (dx/dz)
const HOOK = 0.55;                    // 회전 1일 때의 가로 가속도 (m/s²). 레인 뒤쪽 2/3에서만 듣는다
const BALL_M = 6.4, PIN_M = 1.55;
const TIP = 0.35;                     // 이보다 빠르게 밀리면 쓰러진다 (m/s)
const FALLEN = 0.09;                  // 쓰러지며 휩쓰는 반지름
const DRAG = 2.2, SLIDE = 1.5;        // 핀이 느려지는 정도 (1/s, m/s²)
const SCATTER = 0.6;                  // 넘어지며 빗나가는 각의 폭 (라디안)
const STEP = 1 / 480, MAX_DT = 0.1, SETTLE = 2.2; // 한 스텝에 공이 2.1cm
export const MAX_ROLL = 6;

// aim, spin: -1~1, power: 0~1, x: 놓는 자리
export function newGame(random = Math.random) {
  const game = { random, rolls: [], ball: null, pins: [], rolling: false, time: 0, hitAt: 0, rest: 0, over: false };
  setPins(game);
  return game;
}
function setPins(game) { // 놓을 때마다 1~2mm 어긋나 같은 투구도 똑같이 끝나지 않는다
  game.pins = SPOTS.map((s) => ({ x: s.x + (game.random() - 0.5) * 0.004, z: s.z + (game.random() - 0.5) * 0.004, vx: 0, vz: 0, down: false, gone: false, at: 0, dir: 0 }));
}

export function roll(game, { x, aim, power, spin }) {
  if (game.rolling || game.over) return false;
  const v = SPEED.min + (SPEED.max - SPEED.min) * power;
  game.ball = { x, z: 0, vx: v * aim * AIM, vz: v, spin, gutter: false };
  Object.assign(game, { rolling: true, time: 0, hitAt: 0 });
  return true;
}

export function update(game, dt) {
  game.rest = Math.min(game.rest + dt, MAX_DT);
  for (; game.rest >= STEP; game.rest -= STEP) if (game.rolling) step(game);
}

function push(a, b, ma, mb, reach, e) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  if (d >= reach || !d) return false;
  const nx = dx / d, nz = dz / d, over = reach - d;
  a.x -= nx * over * mb / (ma + mb); a.z -= nz * over * mb / (ma + mb);
  b.x += nx * over * ma / (ma + mb); b.z += nz * over * ma / (ma + mb);
  const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (closing <= 0) return false;
  const j = closing * (1 + e) * ma * mb / (ma + mb);
  a.vx -= j / ma * nx; a.vz -= j / ma * nz;
  b.vx += j / mb * nx; b.vz += j / mb * nz;
  return true;
}

// 넘어지는 핀은 구르며 조금 빗나간다
function fall(game, p) {
  if (p.down) return;
  p.down = true;
  p.at = game.time;                     // 넘어지기 시작한 때와 방향. 화면이 눕히는 데 쓴다
  const a = (game.random() - 0.5) * SCATTER, { vx, vz } = p;
  p.vx = vx * Math.cos(a) - vz * Math.sin(a);
  p.vz = vx * Math.sin(a) + vz * Math.cos(a);
  p.dir = Math.atan2(p.vz, p.vx);
}

export function step(game) {
  const { ball, pins } = game;
  game.time += STEP;
  if (!ball.gutter && ball.z > HEAD_Z / 3 && ball.z < END_Z) ball.vx += ball.spin * HOOK * STEP * ball.vz / 8;
  ball.x += ball.vx * STEP;
  ball.z += ball.vz * STEP;
  if (!ball.gutter && Math.abs(ball.x) > HALF && ball.z < HEAD_Z + 1) { // 도랑에 빠진 공은 핀에 닿지 않는다
    ball.gutter = true;
    ball.x = Math.sign(ball.x) * (HALF + 0.12);
    ball.vx = 0;
  }
  const live = pins.filter((p) => !p.gone);
  for (const p of live) {
    const v = Math.hypot(p.vx, p.vz);
    if (!v) continue;
    p.x += p.vx * STEP;
    p.z += p.vz * STEP;
    const k = Math.max(0, v - (SLIDE + DRAG * v) * STEP) / v;
    p.vx *= k;
    p.vz *= k;
    if (p.z > END_Z + 0.3 || Math.abs(p.x) > HALF + 0.25) p.gone = p.down = true; // 뒤나 옆 도랑으로 떨어졌다
  }
  if (!ball.gutter && ball.z > HEAD_Z - 0.5) for (const p of live) {
    if (!p.gone && push(ball, p, BALL_M, PIN_M, BALL + PIN, 0.65)) { fall(game, p); game.hitAt ||= game.time; }
  }
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j];
    if (a.gone || b.gone) continue;
    if (!a.down && !b.down) continue;
    if (a.down && b.down) { push(a, b, 1, 1, PIN * 2, 0.5); continue; }
    if (Math.hypot(a.down ? a.vx : b.vx, a.down ? a.vz : b.vz) < 0.2) continue; // 멎은 핀은 옆 핀을 밀지 않는다
    if (push(a, b, 1, 1, PIN + FALLEN, 0.6)) for (const p of [a, b]) if (Math.hypot(p.vx, p.vz) > TIP) fall(game, p);
  }
  for (const p of live) if (!p.down && !p.gone && (p.vx || p.vz) && Math.hypot(p.vx, p.vz) <= TIP) p.vx = p.vz = 0; // 흔들렸다가 선다
  if ((ball.z > END_Z && (!game.hitAt || game.time > game.hitAt + SETTLE)) || game.time > MAX_ROLL) finish(game);
}

function finish(game) {
  const before = standing(game.rolls);
  const down = game.pins.filter((p) => p.down).length;
  game.rolling = false;
  game.rolls.push(down - (10 - before)); // 앞 투구에 쓰러진 핀을 뺀다
  game.over = score(game.rolls).over;
  if (standing(game.rolls) === 10) setPins(game);
  else for (const p of game.pins) { if (p.down) p.gone = true; p.vx = p.vz = 0; }
}

// 다음 투구 앞에 서 있는 핀의 수
export function standing(rolls) {
  const { frames } = score(rolls), last = frames.at(-1);
  if (!last || last.done) return 10;
  const sum = last.rolls.reduce((a, b) => a + b, 0);
  return sum % 10 === 0 && last.rolls.at(-1) ? 10 : 10 - sum % 10;
}

// { frames: [{ rolls, total, done }], total, over }. total은 아직 정해지지 않았으면 null
export function score(rolls) {
  const frames = [];
  let at = 0, total = 0;
  for (let f = 0; f < 10 && at < rolls.length; f++) {
    const [a, b, c] = rolls.slice(at, at + 3), strike = a === 10, spare = !strike && a + b === 10;
    const need = strike || spare ? 3 : 2; // 점수가 정해지는 데 쓰이는 투구 수
    const own = f === 9 ? need : strike ? 1 : 2;
    const known = rolls.length >= at + need;
    if (known && total !== null) total += a + b + (need === 3 ? c : 0);
    else total = null;
    const mine = rolls.slice(at, at + own);
    frames.push({ rolls: mine, total, done: mine.length === own });
    at += own;
  }
  return { frames, total: frames.reduce((s, f) => f.total ?? s, 0), over: frames.length === 10 && frames[9].done };
}

// 한 프레임의 투구를 기호로: X 스트라이크, / 스페어, – 0
export function marks(rolls) {
  let left = 10, fresh = true;
  return rolls.map((n) => {
    const all = n === left, mark = all ? (fresh ? 'X' : '/') : n ? String(n) : '–';
    left = all ? 10 : left - n;
    fresh = all;
    return mark;
  });
}
