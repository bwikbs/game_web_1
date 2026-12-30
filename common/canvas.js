// 2D 캔버스. 그리는 좌표는 늘 w×h이고 실제 픽셀은 두 배다. 화면 크기는 CSS(.fit)가 맞춘다.
export function setupCanvas(canvas, w, h) {
  canvas.width = w * 2;
  canvas.height = h * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  return ctx;
}
