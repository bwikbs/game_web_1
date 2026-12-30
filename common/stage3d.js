// 3D 게임의 렌더러·조명·크기 맞춤과 코드로 만드는 텍스처.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { seeded } from './random.js';

// 세로 시야각 fov(도)에서 w×h가 화면에 다 들어오는 거리
export function fitDistance(fov, aspect, w, h) {
  return Math.max(h, w / aspect) / 2 / Math.tan(fov * Math.PI / 360);
}

// view(camera, aspect): 창 크기가 바뀔 때마다 카메라를 놓는다
// sun: 해의 방향, area: 그림자가 지는 반지름 (원점 둘레. 멀리 가는 게임은 sun.position과 sun.target을 함께 옮긴다)
export function createStage({ fov = 45, background = 0x101820, sun: from = [6, 12, 8], area = 10, view }) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch (e) {
    document.getElementById('message').textContent = '이 브라우저에서는 WebGL을 쓸 수 없어 게임을 실행할 수 없습니다.';
    throw e;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const canvas = renderer.domElement;
  canvas.className = 'full';
  document.getElementById('game').prepend(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // 금속과 광택에 비칠 방
  scene.environmentIntensity = 0.45;
  pmrem.dispose();

  const sun = new THREE.DirectionalLight(0xfff0dd, 3);
  sun.position.set(...from).setLength(area * 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -area, right: area, top: area, bottom: -area, near: 0.1, far: area * 6 });
  sun.shadow.normalBias = area / 500;
  scene.add(sun, sun.target);

  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 1000);
  function resize() {
    const { innerWidth: w, innerHeight: h } = window;
    if (!w || !h) return;
    camera.aspect = w / h;
    view(camera, camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2, Math.sqrt(2.5e6 / (w * h)))); // 4K에서도 250만 픽셀까지만
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);
  resize();
  return { scene, camera, sun, canvas, render: () => renderer.render(scene, camera) };
}

// 그림자를 주고받는 물체 하나를 만들어 parent에 붙인다
export function addMesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// 가장자리가 이어지는 잡음. 값은 0~1. size·cells·stretch는 2의 거듭제곱이고 cells × 2^(octaves-1) ≤ size
// stretch배만큼 y로 늘인다 (나뭇결, 쓸린 금속)
export function noise(size, cells, octaves = 4, seed = 1, stretch = 1) {
  const random = seeded(seed), out = new Float32Array(size * size);
  let total = 0;
  for (let o = 0, n = cells, amp = 1; o < octaves; o++, n *= 2, amp /= 2) {
    const m = Math.max(1, n / stretch);
    const grid = Float32Array.from({ length: n * m }, random);
    total += amp;
    for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
      const u = x * n / size, v = y * m / size, a = Math.floor(u), b = Math.floor(v);
      const s = (u - a) ** 2 * (3 - 2 * (u - a)), t = (v - b) ** 2 * (3 - 2 * (v - b));
      const a1 = (a + 1) % n, b1 = (b + 1) % m;
      const top = grid[b * n + a] * (1 - s) + grid[b * n + a1] * s;
      const bottom = grid[b1 * n + a] * (1 - s) + grid[b1 * n + a1] * s;
      out[i] += (top * (1 - t) + bottom * t) * amp;
    }
  }
  return out.map((v) => v / total);
}

// pixel(x, y)가 [r, g, b] (0~255)를 돌려준다. 색 그림이 아닌 bumpMap·roughnessMap은 color를 false로
export function paint(size, pixel, { color = true, repeat = [1, 1] } = {}) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    const rgb = pixel(x, y);
    for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, rgb[c]));
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// 결이 y축으로 흐르는 나무. planks는 가로로 이어 붙인 널의 수. { map, bumpMap }을 재질에 그대로 펼친다
export function wood(light, dark, { size = 512, planks = 1, repeat = [1, 1], seed = 1 } = {}) {
  const fine = noise(size, 32, 4, seed, 16), slow = noise(size, 4, 3, seed + 1, 4);
  const shade = (x, y) => {
    const plank = Math.floor(x * planks / size), at = x * planks / size - plank;
    const i = ((y + plank * 97) % size) * size + (x + plank * 61) % size; // 널마다 다른 자리의 결
    const ring = 0.5 + 0.5 * Math.sin((x / size * 9 + slow[i] * 3) * Math.PI * 2);
    const gap = planks > 1 && at < 0.02 ? 0.6 : 0;
    return Math.min(1, 0.45 * fine[i] + 0.3 * ring + 0.25 * ((plank * 0.618) % 1) + gap);
  };
  return {
    map: paint(size, (x, y) => mix(light, dark, shade(x, y)), { repeat }),
    bumpMap: paint(size, (x, y) => Array(3).fill(255 * (1 - shade(x, y))), { color: false, repeat }),
  };
}
