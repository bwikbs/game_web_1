// 거울과 등대의 규칙. 아래가 +y다. Z는 / 거울, N은 \ 거울 (글자의 빗금과 같은 모양)
import { LEVELS } from './levels.js';

const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]; // 오른쪽, 아래, 왼쪽, 위
const TURN = { Z: [3, 2, 1, 0], N: [1, 0, 3, 2] }; // 들어온 방향 → 나가는 방향

export function parse(text) {
  const rows = text.split('/'), cells = rows.flatMap((r) => [...r.slice(1)]);
  return { n: rows.length, row: rows.findIndex((r) => r[0] === '>'), cells, gems: cells.flatMap((c, i) => (c === '*' ? [i] : [])) };
}
export const newGame = (level) => ({ level, ...parse(LEVELS[level]), history: [], over: false });

export const isMirror = (game, i) => game.cells[i] in TURN;

// 빛의 길. points는 칸 단위의 꺾이는 점(칸 가운데가 정수, 등대는 x = -1), lit은 빛이 지난 칸
export function shine({ n, row, cells }) {
  const points = [[-1, row]], lit = new Set();
  for (let x = -1, y = row, d = 0; ;) { // 판 밖에서 들어온 빛은 같은 길을 돌 수 없어 반드시 끝난다
    const a = x + DX[d], b = y + DY[d], i = b * n + a;
    if (a < 0 || b < 0 || a >= n || b >= n || cells[i] === '#') {
      points.push([x + DX[d] / 2, y + DY[d] / 2]); // 바위 앞이나 판의 가장자리까지
      return { points, lit };
    }
    x = a;
    y = b;
    lit.add(i);
    if (TURN[cells[i]]) {
      d = TURN[cells[i]][d];
      points.push([x, y]);
    }
  }
}

const turn = (game, i) => { game.cells[i] = game.cells[i] === 'Z' ? 'N' : 'Z'; };
export function flip(game, i) {
  if (game.over || !isMirror(game, i)) return false;
  turn(game, i);
  game.history.push(i);
  const { lit } = shine(game);
  game.over = game.gems.every((g) => lit.has(g));
  return true;
}
export function undo(game) {
  if (game.over || !game.history.length) return false;
  turn(game, game.history.pop());
  return true;
}
