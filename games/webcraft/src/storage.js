// localStorage 기반 세이브
const KEY = 'webcraft-save-v1';
const OWNER_KEY = 'webcraft-save-owner'; // 저장을 맡은 탭의 id. 마지막에 연 탭이 가져간다

export function loadSave() {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function writeSave(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {
    console.warn('저장 실패:', e);
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {} // 저장소를 쓸 수 없으면 지울 것도 없다
}

// 저장을 맡고, 지금까지 맡았던 탭의 id를 돌려준다
export function claimSave(id) {
  try {
    const prev = localStorage.getItem(OWNER_KEY);
    localStorage.setItem(OWNER_KEY, id);
    return prev;
  } catch {
    return null; // 기록이 없으면 ownsSave가 막지 않는다
  }
}

export function ownsSave(id) {
  try {
    return (localStorage.getItem(OWNER_KEY) ?? id) === id;
  } catch {
    return true;
  }
}
