import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { seeded } from '../../../common/random.js';
import { createStage, addMesh, noise, paint, mix } from '../../../common/stage3d.js';
import { newGame, update, ROAD, GATE_AT, HALF, LAPS, MAX_SPEED, BONUS } from './game.js';

const KEY = 'sunset-drive-best-v1', REACH = 90; // 끝까지 꺾으려면 끄는 거리 (px)
const $ = (id) => document.getElementById(id);
const clamp = (v) => Math.max(-1, Math.min(1, v));
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const random = seeded(11);

// 규칙의 x, z가 그대로 3D의 x, z다
const SUN = new THREE.Vector3(-6, 2.4, -3).normalize();
const stage = createStage({ fov: 60, background: 0xf2a56b, sun: SUN.toArray(), area: 45, view: () => {} }); // 카메라는 draw가 놓는다
const { scene, camera, sun } = stage;
sun.color.set(0xffb070);
sun.intensity = 4;
scene.fog = new THREE.Fog(0xe89a72, 120, 620);
scene.add(new THREE.HemisphereLight(0xffc9a0, 0x3a3048, 0.9));

// ── 하늘과 산: 카메라를 따라다닌다 ───────────────────────
const sky = new THREE.Group();
scene.add(sky);
const far = { fog: false, toneMapped: false };
const SKY = [[0.5, [255, 208, 138]], [0.56, [240, 138, 93]], [0.68, [122, 74, 125]], [1, [43, 42, 85]]]; // [높이, 색]. 0.5가 지평선
const skyMap = paint(256, (x, y) => {
  const v = Math.max(0.5, y / 255), k = Math.max(1, SKY.findIndex(([at]) => v <= at)), [a, from] = SKY[k - 1], [b, to] = SKY[k];
  return mix(from, to, (v - a) / (b - a));
});
const still = (geometry, material, ...at) => Object.assign(addMesh(sky, geometry, material, ...at), { castShadow: false, receiveShadow: false });
still(new THREE.SphereGeometry(900, 32, 24), new THREE.MeshBasicMaterial({ map: skyMap, side: THREE.BackSide, ...far }));
const glow = paint(128, (x, y) => { // 밝은 원과 둘레의 빛. 더하는 혼합이라 검은 곳은 보이지 않는다
  const r = Math.hypot(x - 63.5, y - 63.5) / 63.5, light = r < 0.22 ? 1 : 0.55 * Math.max(0, 1 - (r - 0.22) / 0.78) ** 2;
  return [255 * light, 214 * light, 150 * light];
});
still(new THREE.PlaneGeometry(330, 330), new THREE.MeshBasicMaterial({ map: glow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, ...far }), ...SUN.clone().multiplyScalar(870).toArray()).lookAt(0, 0, 0);
for (const [radius, low, high, color, seed] of [[840, 20, 190, 0x8a5a72, 3], [780, 0, 110, 0x5d4468, 4]]) {
  const n = 256, ridge = noise(n, 8, 5, seed), points = [], index = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, x = Math.cos(a) * radius, z = Math.sin(a) * radius, j = (i + 1) % n;
    points.push(x, -40, z, x, low + (high - low) * ridge[i] ** 1.5, z);
    index.push(i * 2, j * 2, i * 2 + 1, i * 2 + 1, j * 2, j * 2 + 1);
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(index);
  still(geometry, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...far }));
}

// ── 땅과 도로 ────────────────────────────────────────────
const dry = noise(256, 16, 5, 7), rough = noise(256, 64, 3, 8);
const ground = addMesh(scene, new THREE.PlaneGeometry(2400, 2400), new THREE.MeshStandardMaterial({
  map: paint(256, (x, y) => mix([104, 88, 48], [178, 148, 86], dry[y * 256 + x]), { repeat: [160, 160] }), roughness: 1, envMapIntensity: 0.3,
}));
ground.rotation.x = -Math.PI / 2;

const right = (r, side) => [r.x - r.dz * side, r.z + r.dx * side]; // 도로 가운데에서 오른쪽으로 side
// pick(i)인 구간마다 left~edge 폭의 네모. color(i)는 정점 색
function ribbon(left, edge, y, pick, color) {
  const n = ROAD.length, points = [], uvs = [], colors = [], normals = [], index = [];
  ROAD.forEach((r, i) => {
    if (!pick(i)) return;
    const k = points.length / 3;
    for (const [p, v] of [[r, i], [ROAD[(i + 1) % n], i + 1]]) for (const [side, u] of [[left, 0], [edge, 1]]) {
      const [x, z] = right(p, side);
      points.push(x, y, z);
      normals.push(0, 1, 0);
      uvs.push(u, v / n * Math.round(n / 4)); // 무늬 하나가 약 8m
      colors.push(...color(i));
    }
    index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  });
  const geometry = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', points, 3], ['normal', normals, 3], ['uv', uvs, 2], ['color', colors, 3]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  geometry.setIndex(index);
  return geometry;
}
const asphalt = paint(256, (x, y) => {
  const line = (x > 5 && x < 10) || (x > 245 && x < 250) || (Math.abs(x - 127.5) < 2 && y < 128);
  return line ? [226, 220, 208] : Array(3).fill(50 + 34 * rough[y * 256 + x]);
});
addMesh(scene, ribbon(-HALF, HALF, 0.02, () => true, () => [1, 1, 1]), new THREE.MeshStandardMaterial({
  map: asphalt, bumpMap: paint(256, (x, y) => Array(3).fill(255 * rough[y * 256 + x]), { color: false }), bumpScale: 0.5, roughness: 0.85,
})).castShadow = false;

// 급하게 굽은 곳의 앞뒤 8m까지: 붉고 흰 연석과 바깥쪽 말뚝
const sharp = ROAD.map((_, i) => { for (let k = -4; k <= 4; k++) if (Math.abs(ROAD.at((i + k) % ROAD.length).bend) > 0.012) return true; return false; });
const curbs = mergeGeometries([[-HALF - 0.9, -HALF], [HALF, HALF + 0.9]].map(([a, b]) => ribbon(a, b, 0.05, (i) => sharp[i], (i) => (i % 2 ? [0.9, 0.86, 0.8] : [0.62, 0.05, 0.05]))));
addMesh(scene, curbs, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })).castShadow = false;

const spot = new THREE.Object3D();
function many(geometry, material, places) { // places: [x, y, z, 크기, 도는 각]
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  Object.assign(mesh, { frustumCulled: false, castShadow: true, receiveShadow: true });
  places.forEach(([x, y, z, size, turn], i) => {
    spot.position.set(x, y, z);
    spot.rotation.set(0, turn, 0);
    spot.scale.setScalar(size);
    spot.updateMatrix();
    mesh.setMatrixAt(i, spot.matrix);
  });
  scene.add(mesh);
}
const bends = ROAD.map((r, i) => [r, i]).filter(([, i]) => sharp[i] && i % 2 === 0).map(([r]) => { const [x, z] = right(r, -Math.sign(r.bend) * (HALF + 3)); return [x, 0.45, z, 1, 0]; });
many(new THREE.BoxGeometry(0.2, 0.9, 0.2), new THREE.MeshStandardMaterial({ color: 0xf0e6d6, roughness: 0.6 }), bends);

// 길에서 충분히 떨어진 자리. 길가에 더 많다
function scatter(count) {
  const places = [];
  while (places.length < count) {
    const r = ROAD[Math.floor(random() * ROAD.length)], [x, z] = right(r, (random() < 0.5 ? -1 : 1) * (HALF + 6 + 90 * random() ** 1.6));
    if (ROAD.every((p) => Math.hypot(p.x - x, p.z - z) >= HALF + 6)) places.push([x, z]);
  }
  return places;
}
const painted = (geometry, r, g, b) => geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: geometry.attributes.position.count }, () => [r, g, b]).flat(), 3));
const tree = mergeGeometries([
  painted(new THREE.CylinderGeometry(0.22, 0.3, 1.8, 7).translate(0, 0.9, 0), 0.12, 0.06, 0.035),
  painted(new THREE.ConeGeometry(2, 3, 9).translate(0, 2.9, 0), 0.06, 0.12, 0.05),
  painted(new THREE.ConeGeometry(1.55, 2.6, 9).translate(0, 4.4, 0), 0.08, 0.15, 0.06),
  painted(new THREE.ConeGeometry(1.05, 2.3, 9).translate(0, 5.9, 0), 0.1, 0.18, 0.07),
]);
many(tree, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.4 }), scatter(260).map(([x, z]) => [x, 0, z, 0.8 + random() * 0.8, random() * 6]));
many(new THREE.IcosahedronGeometry(1, 1).scale(1.3, 0.8, 1), new THREE.MeshStandardMaterial({ color: 0x8c7468, roughness: 0.95, flatShading: true }), scatter(80).map(([x, z]) => [x, 0.2, z, 0.5 + random() * 1.3, random() * 6]));

// ── 통과 지점의 문 ───────────────────────────────────────
const bright = new THREE.MeshStandardMaterial({ color: 0xffc060, emissive: 0xff9a30, emissiveIntensity: 0.9 }), dim = new THREE.MeshStandardMaterial({ color: 0x6d5a58, roughness: 0.6 });
const post = new THREE.CylinderGeometry(0.22, 0.28, 6.4, 12), beam = new THREE.BoxGeometry(HALF * 2 + 3, 1.6, 0.25), face = new THREE.PlaneGeometry(HALF * 2 + 2.6, 1.35);
const gates = GATE_AT.map((at, i) => {
  const { x, z, dx, dz } = ROAD[at], gate = new THREE.Group();
  gate.position.set(x, 0, z);
  gate.rotation.y = Math.atan2(-dx, -dz); // 앞면(+z)이 다가오는 차를 본다
  scene.add(gate);
  const frame = [addMesh(gate, post, dim, -HALF - 1.3, 3.2, 0), addMesh(gate, post, dim, HALF + 1.3, 3.2, 0), addMesh(gate, beam, dim, 0, 5.9, 0)];
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffe2a8';
  ctx.fillRect(0, 0, 1024, 96);
  ctx.fillStyle = '#3a1c1c';
  ctx.font = 'bold 72px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(i ? `◀   ${i}   ▶` : '출발 · 도착', 512, 52);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const sign = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  addMesh(gate, face, sign, 0, 5.9, 0.14).castShadow = false;
  if (!i) {
    const checks = paint(96, (px, py) => Array(3).fill((Math.floor(px / 8) + Math.floor(py / 48)) % 2 ? 235 : 24));
    addMesh(gate, new THREE.PlaneGeometry(HALF * 2, 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: checks, roughness: 0.8 }), 0, 0.04, 0).castShadow = false;
  }
  return { frame, sign };
});

// ── 차: +x가 앞 ──────────────────────────────────────────
const car = new THREE.Group(), body = new THREE.Group();
car.add(body);
scene.add(car);
const profile = (width, bevel, points) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: width - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3 }).translate(0, 0, bevel - width / 2);
const red = new THREE.MeshPhysicalMaterial({ color: 0xc8202a, metalness: 0.5, roughness: 0.3, clearcoat: 1 });
const dark = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.6 });
addMesh(body, profile(1.84, 0.12, [[-2.1, 0.3], [2.12, 0.26], [2.16, 0.5], [1.7, 0.7], [0.8, 0.86], [-1.5, 0.96], [-2.12, 0.88]]), red);
addMesh(body, profile(1.46, 0.14, [[-1.65, 0.85], [-0.85, 1.3], [0.05, 1.32], [1.0, 0.75]]), new THREE.MeshPhysicalMaterial({ color: 0x10141c, metalness: 0.2, roughness: 0.08, clearcoat: 1 }));
addMesh(body, profile(1.2, 0.05, [[-0.88, 1.2], [-0.8, 1.35], [0.0, 1.37], [0.1, 1.24]]), red);
addMesh(body, new THREE.BoxGeometry(0.4, 0.05, 1.7), red, -1.95, 1.2, 0); // 뒷날개
for (const z of [-0.6, 0.6]) addMesh(body, new THREE.BoxGeometry(0.1, 0.26, 0.06), dark, -1.95, 1.06, z);
addMesh(body, new THREE.BoxGeometry(4.0, 0.14, 1.76), dark, 0, 0.27, 0);
const lamp = new THREE.MeshStandardMaterial({ color: 0xfff4d8, emissive: 0xffe6b0, emissiveIntensity: 2 });
const tail = new THREE.MeshStandardMaterial({ color: 0x3a0404, emissive: 0xff1a10, emissiveIntensity: 0.15 });
for (const z of [-0.65, 0.65]) {
  addMesh(body, new THREE.BoxGeometry(0.3, 0.09, 0.36), lamp, 1.93, 0.58, z);
  addMesh(body, new THREE.BoxGeometry(0.06, 0.13, 0.46), tail, -2.12, 0.75, z);
}
const tire = new THREE.CylinderGeometry(0.35, 0.35, 0.28, 28).rotateX(Math.PI / 2), rim = new THREE.CylinderGeometry(0.23, 0.23, 0.3, 5).rotateX(Math.PI / 2);
const metal = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, metalness: 0.9, roughness: 0.3, flatShading: true });
const wheels = [[1.3, -0.82], [1.3, 0.82], [-1.3, -0.82], [-1.3, 0.82]].map(([x, z]) => {
  const pivot = new THREE.Group(), wheel = addMesh(pivot, tire, dark);
  pivot.position.set(x, 0.35, z);
  addMesh(wheel, rim, metal);
  car.add(pivot);
  return { pivot, wheel };
});

// ── 길 밖의 흙먼지 ───────────────────────────────────────
const DUST = 30, HIDDEN = -50;
const puffs = Array.from({ length: DUST }, () => ({ x: 0, y: HIDDEN, z: 0, age: 1 }));
const dustGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(DUST * 3).fill(HIDDEN), 3));
const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({ color: 0xc9a678, size: 0.7, transparent: true, opacity: 0.5, depthWrite: false }));
dust.frustumCulled = false;
scene.add(dust);
let nextPuff = 0;
function blow(dt) {
  const on = !calm.matches && Math.abs(game.side) > HALF && game.speed > 3 && dt > 0;
  if (on) {
    const c = Math.cos(game.heading), s = Math.sin(game.heading), z = Math.random() < 0.5 ? -0.8 : 0.8;
    Object.assign(puffs[nextPuff++ % DUST], { x: game.x - c * 1.6 - s * z, y: 0.2, z: game.z - s * 1.6 + c * z, age: 0 });
  }
  const at = dustGeometry.attributes.position;
  puffs.forEach((p, i) => {
    p.age += dt;
    p.y = p.age < 0.6 ? p.y + 1.6 * dt : HIDDEN;
    at.setXYZ(i, p.x, p.y, p.z);
  });
  at.needsUpdate = true;
}

// ── 진행 ─────────────────────────────────────────────────
let game = newGame();
let best = readBest(KEY), record = best;
let touch = false;      // 손가락으로 몬다. 가속은 저절로 된다
let steer = 0, held = null; // 끌어서 꺾은 정도, 핸들을 잡은 손가락 { id, x }
let look = game.heading; // 카메라가 보는 쪽. 차를 조금 늦게 따라간다
let said = 0, rolled = 0, braking = false;
const tenths = (n) => `${(n / 10).toFixed(1)}초`;

const menu = createMenu({
  start() {
    game = newGame();
    look = game.heading;
    said = 0;
    release();
    for (const p of puffs) p.age = 1;
    record = best = readBest(KEY) || best;
  },
  pause() { release(); return `${lap()}/${LAPS}바퀴 · 남은 ${game.left.toFixed(1)}초`; },
  key(code) { if (code === 'ArrowUp' || code === 'KeyW' || code === 'KeyS') touch = false; }, // ↓는 화면의 감속 버튼도 쓴다
});
const release = () => { steer = 0; held = null; };
// 엄지를 바꿔 대도 끊기지 않게 마지막에 댄 손가락을 따른다 (common의 drag는 첫 손가락만 따른다)
stage.canvas.addEventListener('pointerdown', (e) => {
  if (!menu.playing || e.button !== 0) return;
  stage.canvas.setPointerCapture(e.pointerId);
  release();
  held = { id: e.pointerId, x: e.clientX };
  touch = true;
});
stage.canvas.addEventListener('pointermove', (e) => {
  if (menu.playing && held?.id === e.pointerId) steer = clamp((e.clientX - held.x) / REACH);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.canvas.addEventListener(type, (e) => { if (held?.id === e.pointerId) release(); });
const lap = () => Math.max(1, Math.min(LAPS, game.lap));

function input() {
  const on = (...codes) => (codes.some((c) => menu.keys.has(c)) ? 1 : 0);
  const brake = on('ArrowDown', 'KeyS'), turn = on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA');
  return { steer: turn || steer, gas: touch ? 1 - brake : on('ArrowUp', 'KeyW'), brake };
}

function advance(dt) {
  const { left } = game, control = input();
  update(game, dt, control);
  braking = control.brake > 0;
  said = game.left > left ? 1 : said - dt;
  if (!game.over) return;
  if (!game.won) return menu.end('시간이 다 됐어요', `${Math.max(0, game.lap - 1)}바퀴를 마쳤어요${best ? ` · 최고 ${tenths(best)}` : ''}`);
  const time = Math.round(game.time * 10);
  best = saveBest(KEY, Math.min(best || Infinity, time), true);
  menu.end('완주했어요', `${!record || time < record ? '새 기록! ' : ''}${tenths(time)} · 최고 ${tenths(best)}`);
}

function draw(dt) {
  const { x, z, heading, speed, wheel } = game;
  car.position.set(x, 0, z);
  car.rotation.y = -heading;
  body.rotation.x = calm.matches ? 0 : -wheel * 0.05 * Math.min(1, speed / 20); // 바깥으로 기운다
  rolled = (rolled + speed * dt / 0.35) % (Math.PI * 2);
  wheels.forEach((w, i) => {
    w.pivot.rotation.y = i < 2 ? -wheel * 0.4 : 0;
    w.wheel.rotation.z = -rolled;
  });
  tail.emissiveIntensity = braking ? 3 : 0.15;
  blow(dt);
  gates.forEach(({ frame, sign }, i) => {
    const next = i === game.gate;
    for (const mesh of frame) mesh.material = next ? bright : dim;
    sign.color.set(next ? 0xffffff : 0x9a8078);
  });

  const off = heading - look;
  look += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-6 * dt));
  const c = Math.cos(look), s = Math.sin(look);
  camera.position.set(x - c * 8.5, 3.4, z - s * 8.5);
  camera.lookAt(x + c * 8, 0.8, z + s * 8);
  const fov = (camera.aspect < 1 ? 70 : 58) + (calm.matches ? 2 : 10 * speed / MAX_SPEED); // 세로 화면은 좌우가 좁아 더 넓게 본다
  if (fov !== camera.fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  sky.position.copy(camera.position).setY(0);
  // 띄엄띄엄 옮겨 그림자 가장자리가 떨리지 않게 한다
  sun.target.position.set(Math.round(x / 5) * 5, 0, Math.round(z / 5) * 5);
  sun.position.copy(sun.target.position).addScaledVector(SUN, 90);

  const hud = $('hud');
  hud.classList.toggle('late', game.left < 5);
  hud.textContent = `${said > 0 ? `+${BONUS}초! · ` : ''}${lap()}/${LAPS}바퀴 · 남은 ${game.left.toFixed(1)}초 · ${game.time.toFixed(1)}초 · ${Math.round(speed * 3.6)}km/h${best ? ` · 최고 ${tenths(best)}` : ''}`;
  stage.render();
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) advance(dt);
  draw(menu.playing ? Math.min(dt, 0.05) : 0);
}
requestAnimationFrame(loop);
