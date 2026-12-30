// 하늘 탑의 규칙. 층의 가운데(x, z)와 크기(w, d). 짝수 층은 x축, 홀수 층은 z축으로 오간다
export const SIZE = 3, THICK = 0.5;
export const REACH = 4.2;              // 오가는 범위. 이보다 멀리 가면 돌아온다
const TOLERANCE = 0.1;                 // 이만큼 어긋나도 꼭 맞은 것으로 본다
const GROW_AFTER = 3, GROW = 0.2;      // 연속으로 세 번 맞힌 때부터 넓어진다
const MAX_DT = 0.05;
export const speedAt = (floor) => Math.min(7.5, 3 + floor * 0.06);

export function newGame() {
  const game = { layers: [{ x: 0, z: 0, w: SIZE, d: SIZE }], moving: null, streak: 0, over: false };
  spawn(game);
  return game;
}
export const score = (game) => game.layers.length - 1;
function spawn(game) {
  const { x, z, w, d } = game.layers.at(-1), axis = score(game) % 2 ? 'z' : 'x';
  game.moving = { axis, x, z, w, d, dir: 1 };
  game.moving[axis] = -REACH;
}

export function update(game, dt) {
  const m = game.moving;
  if (game.over) return;
  m[m.axis] += m.dir * speedAt(score(game)) * Math.min(dt, MAX_DT);
  if (Math.abs(m[m.axis]) > REACH) { // 넘친 만큼 되돌아온다
    m[m.axis] = Math.sign(m[m.axis]) * (2 * REACH - Math.abs(m[m.axis]));
    m.dir = -m.dir;
  }
}

// 멈춘다. { kind: 'perfect' | 'cut' | 'miss', piece }. piece는 떨어지는 조각 { x, z, w, d }
export function drop(game) {
  if (game.over) return null;
  const { axis, x, z, w, d } = game.moving, below = game.layers.at(-1), side = axis === 'x' ? 'w' : 'd';
  const at = game.moving[axis], off = at - below[axis], size = below[side];
  if (Math.abs(off) >= size) {
    game.over = true;
    return { kind: 'miss', piece: { x, z, w, d } };
  }
  const layer = { x, z, w, d };
  let result = { kind: 'perfect', piece: null };
  if (Math.abs(off) <= TOLERANCE) {
    layer[axis] = below[axis];
    if (++game.streak >= GROW_AFTER) { // 두 변 모두 처음 크기까지만
      layer.w = Math.min(SIZE, w + GROW);
      layer.d = Math.min(SIZE, d + GROW);
    }
  } else {
    game.streak = 0;
    const cut = Math.abs(off), piece = { x, z, w, d };
    layer[side] = size - cut;
    layer[axis] = below[axis] + off / 2;          // 겹친 구간의 가운데
    piece[side] = cut;
    piece[axis] = at + Math.sign(off) * (size - cut) / 2; // 넘친 쪽 끝
    result = { kind: 'cut', piece };
  }
  game.layers.push(layer);
  spawn(game);
  return result;
}
