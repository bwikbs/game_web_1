// 구름 계단의 규칙. 좌표는 400×640 화면, y는 위로 갈수록 커지는 높이이고 발의 자리다
export const W = 400, H = 640;
export const HALF = 14;        // 발의 반폭
export const CLOUD = 34;       // 구름의 반폭
const GRAVITY = 1500, JUMP = 800, SPRING = 1250; // 뛰는 높이 213, 스프링 구름 521
const RUN = 330, GRIP = 12;
const STEP = 1 / 120, MAX_DT = 0.1;
export const jumpHeight = JUMP * JUMP / 2 / GRAVITY;

export function newGame(random = Math.random) {
  const game = { random, x: W / 2, y: 60, vx: 0, vy: JUMP, face: 1, bottom: 0, top: 0, time: 0, rest: 0, over: false, landed: 0, stand: 0, clouds: [], next: 1 };
  game.clouds.push({ id: 0, kind: 'still', x: W / 2, y: 40, home: W / 2, sway: 0, phase: 0, gone: false });
  while (game.clouds.at(-1).y < H + 100) addCloud(game);
  return game;
}

// 높이 오를수록 간격이 넓어지고 특별한 구름이 늘지만, 간격은 언제나 뛰는 높이보다 넉넉히 낮다
export const gapAt = (y) => Math.min(150, 70 + y / 150);
function addCloud(game) {
  const { random } = game, last = game.clouds.at(-1), hard = Math.min(1, last.y / 8000);
  const y = last.y + gapAt(last.y) * (0.8 + 0.2 * random());
  let roll = random(), kind = 'still';
  if (roll < 0.05) kind = 'spring';
  else if (roll < 0.1 + 0.3 * hard) kind = 'sway';
  else if (roll < 0.15 + 0.55 * hard) kind = last.kind === 'once' ? 'still' : 'once'; // 사라지는 구름은 이어지지 않는다
  const sway = kind === 'sway' ? 40 + 40 * random() : 0;
  const home = CLOUD + sway + random() * (W - 2 * (CLOUD + sway));
  game.clouds.push({ id: game.next++, kind, x: home, y, home, sway, phase: random() * Math.PI * 2, gone: false });
}

export const score = (game) => Math.floor(game.top / 10); // m

// 화면의 양옆이 이어져 있을 때의 가로 거리
export const across = (a, b) => { const d = Math.abs(a - b) % W; return Math.min(d, W - d); };

// input: -1~1
export function update(game, dt, input) {
  game.rest = Math.min(game.rest + dt, MAX_DT);
  for (; game.rest >= STEP && !game.over; game.rest -= STEP) step(game, input);
}

function step(game, input) {
  game.time += STEP;
  game.vx += (input * RUN - game.vx) * (1 - Math.exp(-GRIP * STEP));
  if (input) game.face = Math.sign(input);
  game.x = (game.x + game.vx * STEP + W) % W;
  const before = game.y;
  game.y += game.vy * STEP - GRAVITY * STEP * STEP / 2;
  game.vy -= GRAVITY * STEP;
  for (const c of game.clouds) {
    c.x = c.home + c.sway * Math.sin(game.time * 1.3 + c.phase);
    // 내려오면서 직전에는 위에 있던 발만 밟는다
    if (game.vy < 0 && !c.gone && before >= c.y && game.y < c.y && across(game.x, c.x) < CLOUD + HALF) {
      game.y = c.y;
      game.vy = c.kind === 'spring' ? SPRING : JUMP;
      game.landed = game.time;
      game.stand = c.id;
      if (c.kind === 'once') c.gone = true;
      break;
    }
  }
  game.top = Math.max(game.top, game.y - 60);
  game.bottom = Math.max(game.bottom, game.y - H * 0.45); // 화면은 위로만 올라간다
  while (game.clouds[0].y < game.bottom - 40) game.clouds.shift();
  while (game.clouds.at(-1).y < game.bottom + H + 60) addCloud(game);
  if (game.y < game.bottom - 50) game.over = true;
}
