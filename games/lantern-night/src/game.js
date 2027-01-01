// 등불 끄기의 규칙
export const PRESSES = { 4: 5, 5: 8, 6: 12 }; // 판의 크기: 가장 적게 눌러 끄는 횟수

// 함께 바뀌는 칸들. 줄 끝에서 다음 줄로 넘어가지 않는다
export function around(size, i) {
  const x = i % size, list = [i];
  if (x > 0) list.push(i - 1);
  if (x < size - 1) list.push(i + 1);
  if (i >= size) list.push(i - size);
  if (i < size * (size - 1)) list.push(i + size);
  return list;
}
function toggle(size, lit, i) { for (const k of around(size, i)) lit[k] = !lit[k]; }

// 가장 적게 눌러 모두 끄는 횟수. 끌 수 없으면 Infinity
// 첫 줄을 어떻게 누를지 정하면, 그다음 줄은 바로 윗줄에 남은 등불 밑을 누를 수밖에 없다
export function fewest(size, lit) {
  let best = Infinity;
  for (let top = 0; top < 1 << size; top++) {
    const left = lit.slice();
    let count = 0;
    for (let i = 0; i < left.length; i++) {
      if (i < size ? top >> i & 1 : left[i - size]) { toggle(size, left, i); count++; }
    }
    if (!left.includes(true)) best = Math.min(best, count);
  }
  return best;
}

// 모두 꺼진 판에서 서로 다른 칸을 누른 모양이라 늘 풀린다. 더 적게 눌러 풀리는 판은 버린다
export function makeLights(size, random = Math.random) {
  for (let tries = 1; ; tries++) {
    const lit = Array(size * size).fill(false), cells = lit.map((_, i) => i);
    for (let k = 0; k < PRESSES[size]; k++) {
      const j = k + Math.floor(random() * (cells.length - k));
      [cells[k], cells[j]] = [cells[j], cells[k]];
      toggle(size, lit, cells[k]);
    }
    if (fewest(size, lit) === PRESSES[size]) return { lit, tries };
  }
}

export function newGame(size, random = Math.random) {
  return { size, lit: makeLights(size, random).lit, presses: 0, time: 0, over: false };
}
export function press(game, i) {
  if (game.over) return false;
  toggle(game.size, game.lit, i);
  game.presses++;
  game.over = !game.lit.includes(true);
  return true;
}
export const remaining = (game) => game.lit.filter(Boolean).length;
export function update(game, dt) { if (!game.over) game.time += dt; }
export const record = (game) => Math.max(1, Math.round(game.time * 10)); // 저장하는 값 (0.1초)
