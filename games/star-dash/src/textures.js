// 코드로 그리는 텍스처. DOM을 쓰지 않아 Node에서 그대로 검사한다.
import * as THREE from 'three';

// 시드 난수 (mulberry32): 언제 열어도 같은 모양이 나온다
export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const { clamp, lerp, smoothstep } = THREE.MathUtils;

// 가장자리가 이어지는 구름무늬(그래디언트 노이즈를 겹친 것). 값은 대략 -1~1.
// size와 cells는 2의 거듭제곱이고, 가장 촘촘한 격자(cells * 2 ** (octaves - 1))가 size를 넘지 않아야 한다
function clouds(size, cells, octaves, random) {
  const out = new Float32Array(size * size);
  for (let o = 0, n = cells, amp = 1; o < octaves; o++, n *= 2, amp *= 0.57) {
    const gx = new Float32Array(n * n), gy = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) {
      const a = random() * Math.PI * 2;
      gx[i] = Math.cos(a) * amp;
      gy[i] = Math.sin(a) * amp;
    }
    const step = n / size;
    for (let y = 0, at = 0; y < size; y++) {
      const j = Math.floor(y * step), fy = y * step - j, sy = fy * fy * (3 - 2 * fy);
      const top = j * n, bottom = (j + 1) % n * n;
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n, ax = gx[top + i], bx = gx[top + k], cx = gx[bottom + i], dx = gx[bottom + k];
        const ay = gy[top + i] * fy, by = gy[top + k] * fy, cy = gy[bottom + i] * (fy - 1), dy = gy[bottom + k] * (fy - 1);
        for (let fx = 0; fx < 1; fx += step) {
          const sx = fx * fx * (3 - 2 * fx), a = ax * fx + ay, c = cx * fx + cy;
          const upper = a + (bx * (fx - 1) + by - a) * sx;
          out[at++] += upper + (c + (dx * (fx - 1) + dy - c) * sx - upper) * sy;
        }
      }
    }
  }
  return out;
}

// u, v는 0~1을 넘으면 되풀이된다. size는 2의 거듭제곱
function sample(field, size, u, v) {
  const x = u * size, y = v * size, i = Math.floor(x), j = Math.floor(y), fx = x - i, wrap = size - 1;
  const top = (j & wrap) * size, bottom = ((j + 1) & wrap) * size, left = i & wrap, right = (i + 1) & wrap;
  const a = field[top + left], c = field[bottom + left];
  const upper = a + (field[top + right] - a) * fx;
  return upper + (c + (field[bottom + right] - c) * fx - upper) * (y - j);
}

function texture(data, size, { color = false, repeat = false } = {}) {
  const t = new THREE.DataTexture(data, size, size);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter; // 밉맵이 없으면 먼 바위가 반짝거린다
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// pixel(data, i, x, y)가 data[i]부터 r, g, b(0~255)를 채운다. 알파는 채우지 않으면 255
function paint(size, options, pixel) {
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) pixel(data, i, x, y);
  return texture(new Uint8Array(data.buffer), size, options);
}

function normalMap(height, size, strength) {
  const at = (x, y) => height[(y & (size - 1)) * size + (x & (size - 1))];
  return paint(size, { repeat: true }, (data, o, x, y) => {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y - 1) - at(x, y + 1)) * strength;
    const s = 127 / Math.hypot(dx, dy, 1);
    data[o] = 128 + dx * s;
    data[o + 1] = 128 + dy * s;
    data[o + 2] = 128 + s;
  });
}

// 크레이터 단면. t는 중심에서의 거리 / 반지름. 바닥은 -1, 테두리는 0보다 조금 높다
export function crater(t) {
  if (t < 1) return Math.max(-1, t * t * 1.35 - 1.1);
  return t < 1.6 ? 0.25 * ((1.6 - t) / 0.6) ** 2 : 0;
}

export function rockTextures(size) {
  const random = seeded(7), height = clouds(size, 4, 6, random), shade = clouds(size, 2, 5, random);
  for (let i = 0; i < 80; i++) {
    const r = size * 0.012 / Math.max(0.09, random()) ** 0.95, cx = random() * size, cy = random() * size, reach = Math.ceil(r * 1.6);
    for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) {
      const px = Math.floor(cx) + x, py = Math.floor(cy) + y;
      height[(py & (size - 1)) * size + (px & (size - 1))] += crater(Math.hypot(px - cx, py - cy) / r) * r / size * 16;
    }
  }
  return {
    map: paint(size, { color: true, repeat: true }, (data, o, x, y) => {
      const i = y * size + x, v = 205 + shade[i] * 60 + height[i] * 30;
      data[o] = v;
      data[o + 1] = v * 0.965;
      data[o + 2] = v * 0.92;
    }),
    normalMap: normalMap(height, size, size / 75),
  };
}

// 배의 겉면: 크기가 제각각인 금속판과 그 사이의 홈
export function panelTextures(size) {
  const random = seeded(3), height = new Float32Array(size * size), tone = clouds(size, 4, 5, random);
  const plate = (x0, y0, w, h) => {
    if (w > 40 && (w > 110 || random() < 0.7) && w >= h) {
      const cut = Math.round(w * (0.3 + random() * 0.4));
      plate(x0, y0, cut, h);
      plate(x0 + cut, y0, w - cut, h);
    } else if (h > 40 && (h > 110 || random() < 0.7)) {
      const cut = Math.round(h * (0.3 + random() * 0.4));
      plate(x0, y0, w, cut);
      plate(x0, y0 + cut, w, h - cut);
    } else {
      const shade = (random() - 0.5) * 0.7;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y0 + y) * size + x0 + x, edge = Math.min(x, y);
        tone[i] = tone[i] * 0.35 + shade - (edge < 1 ? 0.9 : 0);
        height[i] = edge < 1 ? -1 : 0;
      }
    }
  };
  plate(0, 0, size, size);
  return {
    map: paint(size, { color: true, repeat: true }, (data, o, x, y) => { data[o] = data[o + 1] = data[o + 2] = 215 + tone[y * size + x] * 70; }),
    roughnessMap: paint(size, { repeat: true }, (data, o, x, y) => { data[o + 1] = 190 - tone[y * size + x] * 90; }),
    normalMap: normalMap(height, size, 0.5),
  };
}

// 멀리 있는 하늘. 가운데는 검게 비워 다가오는 바위와 빈칸이 묻히지 않게 한다
export function nebulaTexture(size) {
  const random = seeded(21), gas = clouds(size, 4, 6, random), dust = clouds(size, 4, 6, random), hue = clouds(size, 2, 3, random);
  return paint(size, { color: true }, (data, o, x, y) => {
    const u = x / size, v = y / size, dx = u * 2 - 1, dy = v * 2 - 1;
    const wx = u + sample(dust, size, u, v) * 0.06, wy = v + sample(gas, size, u, v) * 0.06;
    const g = sample(gas, size, wx, wy), d = sample(dust, size, wx, wy);
    const band = Math.exp(-(((dx * 0.62 - dy * 0.78 - 0.42 + g * 0.16) / 0.26) ** 2)); // 화면 가운데를 비켜 가는 은하수
    const edge = smoothstep(Math.hypot(dx, dy), 0.12, 0.34) * (1 - smoothstep(Math.max(Math.abs(dx), Math.abs(dy)), 0.8, 1));
    const lane = smoothstep(d, -0.1, 0.35), light = (band * (0.55 + g * 0.8) * (1 - lane * 0.75) + Math.max(0, g + 0.05) * 0.22) * edge * 0.72;
    const warm = clamp(0.5 + hue[y * size + x] * 1.4 + band * 0.25, 0, 1);
    data[o] = light * lerp(72, 215, warm);
    data[o + 1] = light * lerp(105, 140, warm);
    data[o + 2] = light * lerp(195, 120, warm);
  });
}

export const PLANET_EDGE = 1.25; // 그림의 반폭 / 행성의 반지름. 남는 자리에 대기가 번진다

// 행성은 멀리 멈춰 있으므로 빛과 대기까지 한 장에 그려 둔다. 바깥의 대기는 알파 0인 채 더해진다(가산)
export function planetTexture(size) {
  const random = seeded(12), land = clouds(size, 4, 7, random), cloud = clouds(size, 4, 7, random), swirl = clouds(size, 4, 3, random);
  const sun = new THREE.Vector3(-0.72, 0.5, 0.42).normalize();
  return paint(size, { color: true }, (data, o, px, py) => {
    const x = ((px + 0.5) / size * 2 - 1) * PLANET_EDGE, y = ((py + 0.5) / size * 2 - 1) * PLANET_EDGE, r = Math.hypot(x, y);
    const cover = 1 - smoothstep(r, 1 - 3 / size, 1 + 3 / size);
    let red = 0, green = 0, blue = 0;
    if (cover > 0) {
      const z = Math.sqrt(Math.max(0, 1 - r * r)), u = x / (1 + z) * 0.45, v = y / (1 + z) * 0.45; // 평사 투영: 가장자리로 갈수록 무늬가 눌린다
      const h = sample(land, size, u, v), s = sample(swirl, size, u, v) * 0.09;
      const c = smoothstep(sample(cloud, size, u + s, v * 1.6 - s * 1.5) * 0.8 + sample(cloud, size, u * 3 - s, v * 4 + s) * 0.55, 0, 0.55);
      const shore = smoothstep(h, 0.02, 0.06), dry = smoothstep(h, 0.05, 0.4);
      red = lerp(lerp(8, 82, shore) + shore * dry * 70, 238, c);
      green = lerp(lerp(34, 92, shore) + shore * dry * 28, 242, c);
      blue = lerp(lerp(78, 56, shore) + shore * dry * 20, 248, c);
      const day = x * sun.x + y * sun.y + z * sun.z, light = smoothstep(day, -0.12, 0.75), rim = (1 - z) ** 2.5 * smoothstep(day, -0.25, 0.4);
      red = red * light * 0.92 + rim * 90;
      green = green * light * 0.92 + rim * 150;
      blue = blue * light + rim * 235;
    }
    const facing = smoothstep((x * sun.x + y * sun.y) / r, -0.55, 0.8);
    const halo = (1 - cover) * facing * Math.exp((1 - r) / 0.045) * (1 - smoothstep(r, 1.1, PLANET_EDGE)) * 0.8;
    data[o] = red * cover + halo * 90;
    data[o + 1] = green * cover + halo * 155;
    data[o + 2] = blue * cover + halo * 240;
    data[o + 3] = cover * 255;
  });
}

// 별빛과 분사에 함께 쓰는 둥근 빛
export function glowTexture(size) {
  return paint(size, {}, (data, o, x, y) => {
    const r = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
    data[o] = data[o + 1] = data[o + 2] = 255 * Math.max(0, 1 - r) ** 2.6;
  });
}

// 배의 금속에 비치는 하늘: 어두운 바탕에 해 쪽의 밝은 띠와 행성빛
export function reflectionTexture() {
  const width = 128, height = 64, data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
    const up = y / height * 2 - 1, side = Math.cos((x / width - 0.3) * Math.PI * 2);
    const sky = 26 + 60 * smoothstep(up, -0.2, 1), strip = 190 * Math.exp(-(((up - 0.35 - side * 0.15) / 0.12) ** 2)) * smoothstep(side, 0, 1);
    data[i] = sky + strip;
    data[i + 1] = sky * 1.15 + strip * 0.95;
    data[i + 2] = sky * 1.6 + strip * 0.85;
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), width, height);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
