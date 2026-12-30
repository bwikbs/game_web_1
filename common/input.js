// 손가락 하나(또는 마우스)로 끌기와 밀기. 메뉴가 열리면 끌던 것은 버린다.

// size: [너비, 높이]면 요소 안의 자리를 그 좌표로, 없으면 CSS 픽셀로 준다.
// down(p), move(p, from), up(p, from), cancel(). p = { x, y }, from은 누른 자리
export function drag(el, menu, { down = () => {}, move = () => {}, up = () => {}, cancel = () => {} }, size) {
  let held = null;
  const point = (e) => {
    const r = el.getBoundingClientRect();
    const [w, h] = size ?? [r.width, r.height];
    return { x: (e.clientX - r.left) / r.width * w, y: (e.clientY - r.top) / r.height * h };
  };
  const drop = () => { held = null; cancel(); };
  const mine = (e) => {
    if (held && held.session !== menu.session) drop();
    return menu.playing && held?.id === e.pointerId;
  };
  el.addEventListener('pointerdown', (e) => {
    mine(e);
    if (!menu.playing || held || e.button !== 0) return;
    el.setPointerCapture(e.pointerId);
    held = { id: e.pointerId, session: menu.session, from: point(e) };
    down(held.from);
  });
  el.addEventListener('pointermove', (e) => { if (mine(e)) move(point(e), held.from); });
  el.addEventListener('pointerup', (e) => {
    if (!mine(e)) return;
    const { from } = held;
    held = null;
    up(point(e), from);
  });
  el.addEventListener('lostpointercapture', (e) => { if (held?.id === e.pointerId) drop(); }); // 취소되면 놓은 것으로 보지 않는다
}

// 밀기. turn('ArrowLeft' 등)을 step 픽셀마다 부른다. once면 손을 뗄 때까지 한 번만
export function swipe(el, menu, turn, { step = 24, once = false } = {}) {
  let at = null;
  drag(el, menu, {
    down(p) { at = p; },
    move(p) {
      if (!at) return;
      const dx = p.x - at.x, dy = p.y - at.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < step) return;
      at = once ? null : p;
      turn(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'ArrowLeft' : 'ArrowRight') : (dy < 0 ? 'ArrowUp' : 'ArrowDown'));
    },
  });
}
