// 코드로 빚는 모형: 소행성과 배
import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded, crater, panelTextures } from './textures.js';

// 삼각형마다 가장 정면인 축에서 텍스처를 비춘다. 인덱스가 없는 geometry만 받는다
function projectUV(geometry, tile, shift = 0) {
  const p = geometry.attributes.position, uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    const n = b.cross(c), x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z);
    const [u, v] = z >= x && z >= y ? ['getX', 'getY'] : x > y ? ['getZ', 'getY'] : ['getX', 'getZ'];
    for (let k = i; k < i + 3; k++) {
      uv[k * 2] = p[u](k) / tile + shift;
      uv[k * 2 + 1] = p[v](k) / tile + shift;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

// ── 소행성 ───────────────────────────────────────────────
// 판정은 정사각형 칸이라 공 모양 하나면 모서리에서 보이지 않는 곳에 부딪히고, 네모나게 만들면 상자처럼 보인다.
// 그래서 둥근 바위 하나와 네 모서리의 작은 조각으로 칸을 채운다. ROCK_XY와 ROCK_Z를 넘지 않아 빈칸을 막거나 near에 잘리지 않는다
const ROCK_XY = 1.95, ROCK_Z = 1.5;
const TINTS = [[1, 0.95, 0.88], [0.84, 0.86, 0.9], [1, 0.88, 0.76], [0.72, 0.71, 0.73]];

// 꼭짓점을 이어 붙인 공. 이어진 면의 노멀이 부드러워진다
function ball(detail) {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('uv');
  return mergeVertices(geometry);
}

// 중심에서 xy, z까지 뻗는 바위. 여러 평면으로 깨뜨린 뒤 안쪽으로만 깎는다
function boulder(random, sphere, xy, z, tint) {
  const noise = new SimplexNoise({ random });
  const direction = () => new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
  const geometry = sphere.clone();
  // 아래의 거리는 모두 반지름이 1인 바위를 기준으로 한다
  const cuts = Array.from({ length: 12 }, () => ({ normal: direction(), at: 0.88 + random() * 0.1 }));
  const pits = Array.from({ length: 9 }, () => ({ at: direction(), r: 0.14 + 0.45 * random() ** 2 }));
  const p = geometry.attributes.position, d = new THREE.Vector3(), color = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i);
    let size = (Math.abs(d.x) ** 2.4 + Math.abs(d.y) ** 2.4 + Math.abs(d.z) ** 2.4) ** (-1 / 2.4), pit = 0;
    for (const { normal, at } of cuts) if (normal.dot(d) > 0) size = Math.min(size, at / normal.dot(d));
    for (const { at, r } of pits) pit += crater(d.distanceTo(at) / r) * r;
    const lump = noise.noise3d(d.x * 1.3, d.y * 1.3, d.z * 1.3), ridge = Math.abs(noise.noise3d(d.x * 2.3, d.y * 2.3, d.z * 2.3 + 9));
    size *= Math.min(1, 0.97 + lump * 0.05 - ridge * 0.07 + pit * 0.3);
    p.setXYZ(i, d.x * size * xy, d.y * size * xy, d.z * size * z);
    const shade = Math.max(0.3, 0.95 + lump * 0.12 - ridge * 0.12 + Math.min(0, pit) * 0.9); // 파인 곳은 빛이 덜 든다
    for (let k = 0; k < 3; k++) color[i * 3 + k] = shade * tint[k];
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  return projectUV(geometry.toNonIndexed(), 3.4, random());
}

export function rockGeometries() {
  const big = ball(9), small = ball(3);
  return TINTS.map((tint, seed) => {
    const random = seeded(seed), pieces = [boulder(random, big, ROCK_XY, ROCK_Z, tint)];
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const r = 0.34 + random() * 0.3, at = ROCK_XY - r;
      pieces.push(boulder(random, small, r, r, TINTS[(seed + (random() < 0.5)) % 4]).translate(x * at, y * at, (random() - 0.5) * 1.6));
    }
    return mergeGeometries(pieces);
  });
}

// ── 배 ───────────────────────────────────────────────────
// [z, 반폭, 반높이, 높이]의 단면을 이어 몸통을 만든다
function loft(sections, around = 20) {
  const points = [], index = [];
  sections.forEach(([z, w, h, y], s) => {
    for (let i = 0; i < around; i++) {
      const a = i / around * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
      points.push(Math.sign(c) * Math.abs(c) ** 0.8 * w, y + Math.sign(n) * Math.abs(n) ** 0.8 * h, z);
      if (s) {
        const k = (i + 1) % around, at = s * around;
        index.push(at + i, at + i - around, at + k, at + k, at + i - around, at + k - around);
      }
    }
  });
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// 위에서 본 꼭짓점 [x, z]로 얇은 날개를 만든다
function wing(outline, thickness) {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const bevel = thickness * 0.4;
  return new THREE.ExtrudeGeometry(shape, { depth: thickness - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 })
    .rotateX(-Math.PI / 2);
}

const WHITE = 0xa9b0b8, GRAY = 0x59616b, DARK = 0x14171c, ACCENT = 0x9c3015;
const ENGINE_X = 0.36, NOZZLE_Z = 1.22;

function part(geometry, color) {
  if (geometry.index) geometry = geometry.toNonIndexed();
  const { r, g, b } = new THREE.Color(color), count = geometry.attributes.position.count;
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
  return projectUV(geometry, 1.4);
}

export function createShip(glow, envMap) {
  const ship = new THREE.Group();
  const parts = [
    part(loft([[-1.15, 0.015, 0.015, -0.05], [-1.05, 0.07, 0.04, -0.05], [-0.75, 0.15, 0.09, -0.03], [-0.25, 0.24, 0.14, 0], [0.3, 0.29, 0.17, 0.01], [0.8, 0.26, 0.15, 0.02]]), WHITE),
    part(loft([[0.8, 0.26, 0.15, 0.02], [0.95, 0.23, 0.12, 0.02], [0.95, 0.19, 0.085, 0.02], [0.85, 0.17, 0.07, 0.02], [0.85, 0, 0, 0.02]]), DARK), // 꽁무니
    part(new THREE.BoxGeometry(0.13, 0.08, 0.75).translate(0, 0.17, 0.4), GRAY), // 등줄기
    part(new THREE.BoxGeometry(0.1, 0.05, 0.22).translate(0, 0.22, 0.45), DARK),
  ];
  for (const side of [-1, 1]) {
    const add = (geometry, color) => {
      if (side < 0) { // 뒤집으면 면의 앞뒤도 바뀌므로 꼭짓점 순서를 되돌린다
        geometry = geometry.index ? geometry.toNonIndexed() : geometry;
        geometry.scale(-1, 1, 1);
        for (const { array, itemSize: n } of Object.values(geometry.attributes)) {
          for (let i = 0; i < array.length; i += n * 3) for (let k = 0; k < n; k++) [array[i + k], array[i + n + k]] = [array[i + n + k], array[i + k]];
        }
      }
      parts.push(part(geometry, color));
    };
    add(wing([[0.2, -0.35], [0.88, 0.62], [0.88, 0.98], [0.2, 0.85]], 0.07).translate(0, -0.06, 0), WHITE);
    add(wing([[0.62, 0.28], [0.885, 0.655], [0.885, 0.985], [0.62, 0.93]], 0.085).translate(0, -0.066, 0), ACCENT);
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.55, 6).rotateX(Math.PI / 2).translate(0.88, -0.03, 0.72), DARK); // 날개 끝 막대
    add(wing([[0, 0.45], [0.42, 0.95], [0.42, 1.14], [0, 1.08]], 0.045).rotateZ(1.2).translate(0.42, 0.08, 0), GRAY); // 꼬리날개
    const nacelle = new THREE.LatheGeometry([[0.09, -0.32], [0.135, -0.3], [0.155, -0.2], [0.165, 0.3], [0.165, 0.66], [0.15, 0.8]].map(([r, z]) => new THREE.Vector2(r, z)), 20);
    add(nacelle.rotateX(Math.PI / 2).translate(ENGINE_X, 0, 0.3), GRAY);
    const nozzle = new THREE.LatheGeometry([[0.13, 1.06], [0.15, 1.14], [0.142, NOZZLE_Z], [0.125, NOZZLE_Z], [0.09, 1.08], [0, 1.07]].map(([r, z]) => new THREE.Vector2(r, z)), 20);
    add(nozzle.rotateX(Math.PI / 2).translate(ENGINE_X, 0, 0), DARK);
  }
  ship.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ ...panelTextures(256), envMap, envMapIntensity: 1.6, metalness: 0.55, vertexColors: true })));

  const canopy = new THREE.SphereGeometry(1, 20, 12).scale(0.125, 0.11, 0.36).rotateX(0.1).translate(0, 0.1, -0.35);
  ship.add(new THREE.Mesh(canopy, new THREE.MeshStandardMaterial({ color: 0x0a1420, envMap, envMapIntensity: 2.5, metalness: 0.6, roughness: 0.08 })));

  // 분사: 뒤로 갈수록 옅어지는 둥근 빛을 이어 놓는다
  const points = [], colors = [];
  for (const x of [-ENGINE_X, ENGINE_X]) for (let i = 0; i < 14; i++) {
    const left = 1 - i / 14;
    points.push(x, 0, i * 0.13);
    colors.push(0.45 * left ** 4, 0.6 * left ** 2.6, 0.85 * left ** 1.8);
  }
  const flameGeometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    .setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const flame = new THREE.Points(flameGeometry, new THREE.PointsMaterial({ map: glow, size: 0.5, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  flame.position.z = NOZZLE_Z;
  ship.add(flame);
  return { ship, flame };
}
