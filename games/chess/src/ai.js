// 체스 컴퓨터. 규칙(game.js)과 공용 탐색(common/search.js)을 잇는다
import { search } from '../../../common/search.js';
import { fromFen, START, generate, make, unmake, checked, key, repeats, lacking, fromOf, toOf, promotionOf, PAWN, KING } from './game.js';

const VALUE = [0, 100, 320, 330, 500, 900, 0];
const center = (i) => 3.5 - Math.max(Math.abs((i & 7) - 3.5), Math.abs((i >> 3) - 3.5)); // 0(가장자리)~3(가운데)
// 자리의 가치. 흰색 기준이고 검은색은 위아래를 뒤집어 본다
const PLACE = [null,
  (i) => { const up = 6 - (i >> 3), mid = (i & 7) === 3 || (i & 7) === 4; return [0, 0, 6, mid ? 25 : 8, 22, 45, 80, 0][up + 1] + (mid && up === 0 ? -18 : 0); },
  (i) => center(i) * 16 - 30,
  (i) => center(i) * 8 - 10 + (i >> 3 === 7 ? -8 : 0),
  (i) => (i >> 3 === 1 ? 20 : 0) + ((i & 7) === 3 || (i & 7) === 4 ? 6 : 0),
  (i) => center(i) * 4 - 6,
  (i) => (i >> 3 === 7 ? ((i & 7) > 5 || (i & 7) < 3 ? 30 : 0) : -20 * (7 - (i >> 3))),
].map((f) => f && Array.from({ length: 64 }, (_, i) => Math.round(f(i))));

export function evaluate(s) {
  let sum = 0, heavy = 0;
  for (let i = 0; i < 64; i++) {
    const p = s.board[i];
    if (!p) continue;
    const kind = Math.abs(p), side = p > 0 ? 1 : -1;
    if (kind !== KING) { sum += side * (VALUE[kind] + PLACE[kind][p > 0 ? i : i ^ 56]); if (kind !== PAWN) heavy += VALUE[kind]; }
  }
  // 끝내기에서는 왕도 가운데로 나오고, 앞선 쪽은 상대 왕을 구석으로 몰아 다가간다
  const w = s.kings[1], b = s.kings[-1];
  if (heavy > 2600) sum += PLACE[KING][w] - PLACE[KING][b ^ 56];
  else {
    sum += (center(w) - center(b)) * 12;
    const lead = Math.sign(Math.round(sum / 200)), near = 14 - Math.abs((w & 7) - (b & 7)) - Math.abs((w >> 3) - (b >> 3));
    if (lead) sum += lead * (near * 4 + (3 - center(lead > 0 ? b : w)) * 14);
  }
  return Math.round(sum) * s.side + 8; // 둘 차례인 쪽이 조금 낫다
}

export const rules = {
  generate, make, unmake, evaluate, checked, key,
  order(s, m) {
    const taken = Math.abs(s.board[toOf(m)]), piece = Math.abs(s.board[fromOf(m)]), promotion = promotionOf(m);
    if (taken || promotion) return 1000 + VALUE[taken] * 10 + (promotion ? VALUE[promotion] * 10 : 0) - VALUE[piece] / 10;
    return (PLACE[piece][s.side > 0 ? toOf(m) : toOf(m) ^ 56] - PLACE[piece][s.side > 0 ? fromOf(m) : fromOf(m) ^ 56]);
  },
  verdict: (s) => (s.half >= 100 || repeats(s) >= 2 || lacking(s.board) ? 0 : null), // 수읽기에서는 한 번만 되풀이돼도 비김으로 본다
};

// 이제까지 둔 수로 판을 다시 만든다 (반복을 알기 위해). level: easy는 두 수 앞만 본다
export function think({ moves, level, ms = 1000 }) {
  const s = fromFen(START);
  for (const m of moves) make(s, m);
  return search(rules, s, level === 'easy' ? { ms, depth: 2 } : { ms });
}
