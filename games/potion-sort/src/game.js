// 물약 나누기의 규칙. 병은 색 글자의 배열이고 끝이 병의 위쪽이다
import { LEVELS } from './levels.js';

export const CAP = 4; // 한 병의 칸 수

export function newGame(level) {
  return { level, tubes: [...LEVELS[level].split(' ').map((t) => [...t]), [], []], picked: -1, history: [], over: false };
}

// 맨 위에 이어진 같은 색의 칸 수
export function topRun(tube) {
  let n = 0;
  while (n < tube.length && tube.at(-1 - n) === tube.at(-1)) n++;
  return n;
}
export const sealed = (tube) => tube.length === CAP && topRun(tube) === CAP; // 한 색으로 가득 찬 병은 닫힌다

// a에서 b로 부을 수 있는 칸 수
export function room(game, a, b) {
  const from = game.tubes[a], to = game.tubes[b];
  if (a === b || !from.length || sealed(from) || (to.length && to.at(-1) !== from.at(-1))) return 0;
  return Math.min(topRun(from), CAP - to.length);
}

// 병을 누른다. 'pick' 골랐다, 'drop' 내려놓았다, 'pour' 부었다, '' 아무 일도 없다
export function tap(game, i) {
  if (game.over) return '';
  const a = game.picked, n = a < 0 ? 0 : room(game, a, i);
  if (n) {
    game.tubes[i].push(...game.tubes[a].splice(-n));
    game.history.push([a, i, n]);
    game.picked = -1;
    game.over = game.tubes.every((t) => !t.length || sealed(t));
    return 'pour';
  }
  if (a === i) {
    game.picked = -1;
    return 'drop';
  }
  if (!game.tubes[i].length || sealed(game.tubes[i])) return '';
  game.picked = i; // 부을 수 없는 병을 누르면 그 병을 고른 것으로 본다
  return 'pick';
}

export function undo(game) {
  if (game.over || !game.history.length) return false;
  const [a, b, n] = game.history.pop();
  game.tubes[a].push(...game.tubes[b].splice(-n));
  game.picked = -1;
  return true;
}

// 부을 곳이 없다. 한 색뿐인 병을 빈 병에 옮기는 것은 나아지지 않으므로 세지 않는다
export function stuck(game) {
  const { tubes } = game;
  return !game.over && !tubes.some((from, a) => tubes.some((to, b) => room(game, a, b) && (to.length || topRun(from) < from.length)));
}
