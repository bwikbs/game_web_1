// 둘이 번갈아 두는 판의 수 읽기: 반복 심화 알파베타와 잡는 수만 끝까지 보는 정지 탐색.
// 규칙은 rules로 받는다. 수는 0이 아닌 정수 하나다.
//   generate(s, captures)  둘 만한 수들. captures면 잡는 수만. 제 왕이 잡히는 수가 섞여도 된다
//   make(s, m)             두고 true. 제 왕이 잡히면 되돌려 놓고 false
//   unmake(s)              마지막 make를 되돌린다
//   evaluate(s)            둘 차례인 쪽에서 본 점수
//   order(s, m)            먼저 볼수록 큰 수. 잡는 수는 1000 이상
//   checked(s)             둘 차례인 쪽의 왕이 잡힐 위기인가
//   verdict(s)             비김·반복처럼 여기서 끝나면 둘 차례인 쪽의 점수, 아니면 null
//   key(s)                 자리를 가리키는 수
export const MATE = 100000;
const FULL = 1 << 18; // 외워 두는 자리의 수

// { move, score, depth, nodes }. 둘 수 없으면 move는 0. now()는 밀리초 시계
export function search(rules, s, { ms = 1000, depth: most = 40, now = () => performance.now() } = {}) {
  const end = now() + ms, table = new Map(), killers = [], stop = new Error('시간이 다 됐다');
  let nodes = 0, best = { move: 0, score: 0, depth: 0 };
  const tick = () => { if ((++nodes & 1023) === 0 && best.move && now() > end) throw stop; }; // 첫 수를 얻기 전에는 멈추지 않는다
  let unwind = 0; // 시간이 다 돼 빠져나올 때 되돌릴 수

  function sorted(list, first, ply) {
    const score = new Map(list.map((m) => [m, m === first ? 1e9 : m === killers[ply] ? 999 : rules.order(s, m)]));
    return list.sort((a, b) => score.get(b) - score.get(a));
  }
  function quiet(low, high) {
    tick();
    const still = rules.evaluate(s);
    if (still >= high) return still;
    low = Math.max(low, still);
    let top = still;
    for (const m of sorted(rules.generate(s, true), 0, -1)) {
      if (!rules.make(s, m)) continue;
      unwind++;
      const v = -quiet(-high, -low);
      rules.unmake(s);
      unwind--;
      top = Math.max(top, v);
      low = Math.max(low, v);
      if (low >= high) break;
    }
    return top;
  }
  function look(depth, low, high, ply) {
    if (ply) {
      const over = rules.verdict(s);
      if (over !== null) return over;
    }
    const checked = rules.checked(s);
    if (checked && ply < 30) depth++; // 위기일 때는 한 수 더 본다
    if (depth <= 0) return quiet(low, high);
    tick();
    const key = rules.key(s), known = table.get(key);
    if (ply && known && known.depth >= depth && Math.abs(known.score) < MATE - 1000) {
      if (known.bound === 0 || (known.bound > 0 ? known.score >= high : known.score <= low)) return known.score;
    }
    const low0 = low;
    let top = -Infinity, pick = 0;
    for (const m of sorted(rules.generate(s, false), known?.move, ply)) {
      const capture = rules.order(s, m) >= 1000;
      if (!rules.make(s, m)) continue;
      unwind++;
      let v;
      if (pick) { // 첫 수보다 나은지만 좁은 창으로 묻고, 나으면 다시 본다
        v = -look(depth - 1, -low - 1, -low, ply + 1);
        if (v > low && v < high) v = -look(depth - 1, -high, -low, ply + 1);
      } else v = -look(depth - 1, -high, -low, ply + 1);
      rules.unmake(s);
      unwind--;
      if (v > top) {
        top = v;
        pick = m;
        if (!ply) best = { move: m, score: v, depth };
      }
      low = Math.max(low, v);
      if (low >= high) {
        if (!capture) killers[ply] = m;
        break;
      }
    }
    if (!pick) return checked ? ply - MATE : 0; // 둘 수가 없다
    if (table.size >= FULL) table.clear();
    table.set(key, { depth, score: top, move: pick, bound: top >= high ? 1 : top > low0 ? 0 : -1 });
    return top;
  }

  try {
    for (let depth = 1; depth <= most; depth++) {
      const before = best;
      best = { ...best };
      look(depth, -Infinity, Infinity, 0);
      if (Math.abs(best.score) > MATE - 1000 || before.move === 0 && best.move === 0) break; // 끝이 보인다
    }
  } catch (e) {
    if (e !== stop) throw e;
    for (; unwind; unwind--) rules.unmake(s);
  }
  return { ...best, nodes };
}
