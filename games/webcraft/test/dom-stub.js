// Node에서 게임 모듈을 불러오기 위한 최소 DOM (테스트 전용, 게임 모듈보다 먼저 import)
const ctx = {
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  putImageData() {},
};
globalThis.window = new EventTarget();
globalThis.document = Object.assign(new EventTarget(), {
  createElement: () => ({ getContext: () => ctx }),
});
