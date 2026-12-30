const KEY = 'star-dash-best-v1';

export function readBest() {
  try {
    const n = Number(localStorage.getItem(KEY));
    return Number.isSafeInteger(n) && n > 0 ? n : 0; // 깨진 값은 기록 없음으로 본다
  } catch {
    return 0; // 저장소가 막힌 브라우저
  }
}

// 다른 탭이 더 큰 점수를 남겼을 수 있어 쓰기 직전에 다시 읽는다. 저장에 실패해도 최고 점수는 돌려준다
export function saveBest(score) {
  const saved = readBest();
  if (score <= saved) return saved;
  try { localStorage.setItem(KEY, score); } catch { /* 이번 방문 동안만 기억한다 */ }
  return score;
}
