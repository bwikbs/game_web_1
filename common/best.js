// 최고 기록. 값은 양의 정수, 0은 기록 없음. lower면 작을수록 좋은 기록이다.
export function readBest(key) {
  try {
    const n = Number(localStorage.getItem(key));
    return Number.isSafeInteger(n) && n > 0 ? n : 0; // 깨진 값은 기록 없음으로 본다
  } catch {
    return 0; // 저장소가 막힌 브라우저
  }
}

// 지금의 최고 기록을 돌려준다. 다른 탭이 더 좋은 기록을 남겼을 수 있어 쓰기 직전에 다시 읽는다
export function saveBest(key, value, lower = false) {
  const saved = readBest(key);
  if (!Number.isSafeInteger(value) || value <= 0) return saved;
  if (saved && (lower ? value >= saved : value <= saved)) return saved;
  try { localStorage.setItem(key, value); } catch { /* 이번 판의 화면에만 보인다 */ }
  return value;
}
