// 장기 컴퓨터. 규칙(game.js)과 공용 탐색(common/search.js)을 잇는다
import { search, MATE } from '../../../common/search.js';
import { newState, startBoard, generate, make, unmake, checked, key, bikjang, repetition, fromOf, toOf, PASS, QUIET, CHO } from './game.js';

const VALUE = [0, 200, 300, 330, 520, 720, 1300, 0];
// 자리의 가치. 초(아래쪽) 기준이고 한은 위아래를 뒤집어 본다
const side4 = (x) => 4 - Math.abs(x - 4); // 0(가장자리)~4(가운데)
const PLACE = [null,
  (x, y) => (y >= 6 ? 0 : [0, 25, 40, 40, 30, 14][y]) + side4(x) * 4,
  (x, y) => (y === 9 ? 6 : 0) + (x === 4 ? 6 : 0),
  (x, y) => side4(x) * 5 + (y < 9 ? 12 : 0) + (y < 7 ? 6 : 0),
  (x, y) => side4(x) * 7 + (y < 9 ? 14 : 0) + (y < 6 ? 14 : 0),
  (x, y) => (x === 4 ? 18 : 0) + (y > 6 ? 10 : 0),
  (x, y) => (y < 9 ? 10 : 0) + (y < 4 ? 14 : 0),
  (x, y) => (y === 9 ? 24 : y === 8 ? 8 : -14) - (x === 4 && y < 9 ? 6 : 0),
].map((f) => f && Array.from({ length: 90 }, (_, i) => f(i % 9, Math.floor(i / 9))));
const flip = (i) => i + 81 - 18 * Math.floor(i / 9);

export function evaluate(s) {
  let sum = 0;
  for (let i = 0; i < 90; i++) {
    const p = s.board[i];
    if (p > 0) sum += VALUE[p] + PLACE[p][i];
    else if (p < 0) sum -= VALUE[-p] + PLACE[-p][flip(i)];
  }
  return sum * s.side;
}

export const rules = {
  generate, make, unmake, evaluate, checked, key,
  order(s, m) {
    if (m === PASS) return -100;
    const from = fromOf(m), to = toOf(m), piece = Math.abs(s.board[from]), taken = Math.abs(s.board[to]);
    if (taken) return 1000 + VALUE[taken] * 10 - VALUE[piece] / 10;
    return s.side === CHO ? PLACE[piece][to] - PLACE[piece][from] : PLACE[piece][flip(to)] - PLACE[piece][flip(from)];
  },
  verdict(s) {
    if (bikjang(s) || s.quiet >= QUIET) return 0;
    if (s.past.at(-1).m === PASS && s.past.at(-2)?.m === PASS) return 200; // 방금 쉰 쪽에는 -200: 크게 불리할 때만 쉬어서 비긴다
    const again = repetition(s, 2); // 수읽기에서는 한 번만 되풀이돼도 끝으로 본다
    return again ? (again.loser ? again.loser * s.side * -(MATE / 2) : 0) : null;
  },
};

export function think({ cho, han, moves, level, ms = 1000 }) {
  const s = newState(startBoard(cho, han));
  for (const m of moves) make(s, m);
  return search(rules, s, level === 'easy' ? { ms, depth: 2 } : { ms });
}
