// 빼곡한 주차장의 규칙. 차는 { id, v 세로인가, line 놓인 줄, len 길이, at 줄에서의 자리 }. 0번이 내 차다
import { LEVELS } from './levels.js';

export const N = 6;

export function parse(text) {
  const all = text.replaceAll('/', '');
  return [...new Set('X' + all.replaceAll('.', ''))].map((id) => {
    const first = all.indexOf(id), last = all.lastIndexOf(id), x = first % N, y = Math.floor(first / N), v = last - first >= N;
    return { id, v, line: v ? x : y, len: v ? (last - first) / N + 1 : last - first + 1, at: v ? y : x };
  });
}
export const newGame = (level) => ({ level, cars: parse(LEVELS[level]), history: [], over: false });

const cell = (car, p) => (car.v ? p * N + car.line : car.line * N + p);
export const carAt = (game, i) => game.cars.findIndex((c) => Array.from({ length: c.len }, (_, k) => cell(c, c.at + k)).includes(i));

// 다른 차에 막히지 않고 갈 수 있는 자리 [가장 작은, 가장 큰]
export function span(game, k) {
  const car = game.cars[k];
  let low = car.at, high = car.at;
  while (low > 0 && carAt(game, cell(car, low - 1)) < 0) low--;
  while (high + car.len < N && carAt(game, cell(car, high + car.len)) < 0) high++;
  return [low, high];
}

// 옮겼으면 true. 같은 차를 이어서 밀면 한 번으로 세고, 제자리로 돌아오면 없던 일이 된다
export function slide(game, k, to) {
  const car = game.cars[k], [low, high] = span(game, k), last = game.history.at(-1);
  if (game.over || to === car.at || to < low || to > high) return false;
  if (last?.k !== k) game.history.push({ k, from: car.at });
  else if (last.from === to) game.history.pop();
  car.at = to;
  game.over = game.cars[0].at === N - game.cars[0].len;
  return true;
}
export function undo(game) {
  if (game.over || !game.history.length) return false;
  const { k, from } = game.history.pop();
  game.cars[k].at = from;
  return true;
}
