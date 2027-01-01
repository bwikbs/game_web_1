import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { swipe } from '../../../common/input.js';
import { seeded } from '../../../common/random.js';
import { createStage, addMesh, noise, paint, mix } from '../../../common/stage3d.js';
import { LEVELS } from './levels.js';
import { DIRS, newGame, roll, undo, size, covers, tile } from './game.js';

const $ = (id) => document.getElementById(id);
const pick = $('level');
const KEY = 'rolling-pillar-best-v1'; // 깬 단계 수
const WASD = { KeyA: 'ArrowLeft', KeyD: 'ArrowRight', KeyW: 'ArrowUp', KeyS: 'ArrowDown' };
const ROLL = 0.2, FALL = 0.7, SINK = 0.8; // 구르는, 떨어지는, 구멍에 내려앉는 시간 (초)
const THICK = 0.5, DEEP = 5; // 바닥의 두께, 물까지의 깊이
const MOST = 54; // 가장 넓은 판의 칸 수
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

let cleared = readBest(KEY);
let level = Math.min(cleared, LEVELS.length - 1);
let game = newGame(level);

// ── 카메라. 앞에서 내려다보기만 하므로 방향키와 화면 방향이 같다 ──
const EYE = new THREE.Vector3(0, Math.sin(1), Math.cos(1)), corner = new THREE.Vector3();
let away = 20;
function view(camera) {
  const { innerWidth: w, innerHeight: h } = window;
  const low = w > h && h <= 480; // 눕힌 휴대폰. index.html의 @media와 같은 조건
  const fitX = (w - (low ? 264 : 16)) / w, fitY = (h - (low ? 16 : 140)) / h; // 글과 버튼을 뺀 자리
  camera.updateProjectionMatrix();
  let near = 8, far = 200;
  for (let i = 0; i < 20; i++) { // 판의 여덟 모서리가 모두 그 자리에 들어오는 가장 가까운 거리
    away = (near + far) / 2;
    camera.position.copy(EYE).multiplyScalar(away);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    let fits = true;
    for (const x of [-1, 1]) for (const y of [-THICK, 2]) for (const z of [-1, 1]) {
      corner.set(x * game.w / 2, y, z * game.h / 2).project(camera);
      fits &&= Math.abs(corner.x) <= fitX && Math.abs(corner.y) <= fitY;
    }
    if (fits) far = away; else near = away;
  }
}
const stage = createStage({ fov: 32, background: 0x16303a, sun: [5, 11, 5], area: 8, view });
const { scene, camera } = stage;
scene.fog = new THREE.Fog(0x16303a, 30, 90);
scene.add(new THREE.HemisphereLight(0xbfe4ef, 0x2a2418, 0.8));

// ── 재질 ──
const S = 256, grain = noise(S, 8, 5, 3), fine = noise(S, 64, 2, 8);
const grey = (f) => paint(S, (x, y) => Array(3).fill(255 * f(y * S + x, x, y)), { color: false });
const pitted = (i) => 0.65 * grain[i] + 0.35 * fine[i];
const sand = new THREE.MeshStandardMaterial({
  map: paint(S, (x, y) => mix([176, 152, 116], [232, 214, 178], pitted(y * S + x))),
  bumpMap: grey(pitted), bumpScale: 1.2, roughness: 0.92,
});
// 금: 흩뿌린 점들의 경계 (두 번째로 가까운 점과의 거리 차가 작은 곳)
const random = seeded(12), dots = Array.from({ length: 9 }, () => [random() * S, random() * S]);
const cracks = Float32Array.from({ length: S * S }, (_, i) => {
  const wob = (grain[i] - 0.5) * 40;
  let first = Infinity, second = Infinity;
  for (const [x, y] of dots) {
    const d = Math.hypot(i % S + wob - x, Math.floor(i / S) + wob - y);
    if (d < first) { second = first; first = d; } else if (d < second) second = d;
  }
  return Math.min(1, (second - first) / 9); // 0이 금의 한가운데
});
const broken = new THREE.MeshStandardMaterial({
  map: paint(S, (x, y) => mix([38, 24, 20], mix([178, 104, 76], [222, 150, 112], pitted(y * S + x)), cracks[y * S + x])),
  bumpMap: grey((i) => 0.75 * cracks[i] + 0.25 * grain[i]), bumpScale: 3, roughness: 0.95,
});
const granite = new THREE.MeshStandardMaterial({
  map: paint(S, (x, y) => { const i = y * S + x; return fine[i] > 0.66 ? [150, 168, 178] : mix([34, 48, 62], [84, 104, 122], grain[i]); }),
  roughnessMap: grey((i) => 0.45 + 0.5 * fine[i]), bumpMap: grey(pitted), bumpScale: 0.5, roughness: 0.75, envMapIntensity: 1.6,
});
const gold = new THREE.MeshStandardMaterial({ color: 0xffc457, metalness: 1, roughness: 0.28, envMapIntensity: 1.8 });
const rim = new THREE.MeshStandardMaterial({ color: 0xffc457, metalness: 0.7, roughness: 0.3, emissive: 0xff9a1f, emissiveIntensity: 0.55 });
const dark = new THREE.MeshStandardMaterial({ color: 0x2a221b, roughness: 1, envMapIntensity: 0.2 });
const ripple = noise(S, 8, 4, 31);
const water = addMesh(scene, new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({
  color: 0x14505a, roughness: 0.22, metalness: 0.1, bumpMap: paint(S, (x, y) => Array(3).fill(255 * ripple[y * S + x]), { color: false, repeat: [20, 20] }), bumpScale: 2,
}), 0, -DEEP, 0);
water.rotation.x = -Math.PI / 2;
water.castShadow = false;

// ── 판. 칸 (x, y)의 가운데가 (x + 0.5, y + 0.5)인 묶음을 화면 가운데로 옮긴다 ──
const world = new THREE.Group();
scene.add(world);
const many = (geometry, material) => {
  const mesh = Object.assign(new THREE.InstancedMesh(geometry, material, MOST), { frustumCulled: false, castShadow: true, receiveShadow: true });
  world.add(mesh);
  return mesh;
};
const slab = new RoundedBoxGeometry(0.97, THICK, 0.97, 2, 0.04);
const floor = many(slab, sand), weak = many(slab, broken), legs = many(new THREE.BoxGeometry(0.62, DEEP, 0.62), sand);
weak.name = 'weak';
const hole = new THREE.Group(); // 금테 두른 네모 구멍과 그 아래 돌 통
world.add(hole);
const bar = new RoundedBoxGeometry(1.2, THICK, 0.13, 2, 0.03), wall = new THREE.BoxGeometry(1.06, 1.7, 0.06);
for (let i = 0; i < 4; i++) {
  const side = new THREE.Group();
  side.rotation.y = i * Math.PI / 2;
  hole.add(side);
  addMesh(side, bar, rim, 0, 0.02 - THICK / 2, 0.535);
  addMesh(side, wall, dark, 0, -THICK - 0.85, 0.5);
}
addMesh(hole, new THREE.BoxGeometry(1, 0.05, 1), dark, 0, -2.2, 0);

const pillar = new THREE.Group(); // 서 있는 모양이 기준. 길이는 y축
pillar.name = 'pillar';
world.add(pillar);
addMesh(pillar, new RoundedBoxGeometry(0.9, 1.97, 0.9, 3, 0.06), granite);
const band = new RoundedBoxGeometry(0.93, 0.09, 0.93, 2, 0.02), seal = new RoundedBoxGeometry(0.5, 0.02, 0.5, 2, 0.008);
for (const y of [-1, 1]) {
  addMesh(pillar, band, gold, 0, y * 0.72, 0);
  addMesh(pillar, seal, gold, 0, y * 0.985, 0).rotation.y = Math.PI / 4; // 마구리의 마름모
}

const spot = new THREE.Object3D(), tint = new THREE.Color();
function put(mesh, i, x, y, z) {
  spot.position.set(x, y, z);
  spot.updateMatrix();
  mesh.setMatrixAt(i, spot.matrix);
}
let weakAt = []; // 금 간 칸들 [x, y]. 차례가 instance 번호
function build() {
  let n = 0;
  weakAt = [];
  for (let y = 0; y < game.h; y++) for (let x = 0; x < game.w; x++) {
    const t = tile(game, x, y);
    if (t === 'O') hole.position.set(x + 0.5, 0, y + 0.5);
    if (t === 'x') weakAt.push([x, y]);
    if (t !== '#' && t !== 'S') continue;
    put(floor, n, x + 0.5, -THICK / 2, y + 0.5);
    put(legs, n, x + 0.5, -THICK - DEEP / 2 + 0.02, y + 0.5);
    floor.setColorAt(n++, tint.setScalar(0.82 + 0.18 * ((x * 0.618 + y * 0.382) % 1)));
  }
  weakAt.forEach(([x, y], i) => put(weak, i, x + 0.5, -THICK / 2, y + 0.5));
  floor.count = legs.count = n;
  weak.count = weakAt.length;
  for (const mesh of [floor, legs, weak]) mesh.instanceMatrix.needsUpdate = true;
  floor.instanceColor.needsUpdate = true;
  world.position.set(-game.w / 2, 0, -game.h / 2);
  view(camera);
}

// ── 기둥의 움직임. 규칙은 이미 끝나 있고 화면만 뒤따른다 ──
let anim = null; // { what, dir, from, to, age }
const rest = new THREE.Quaternion(); // 멈춰 있을 때의 방향. 굴러온 대로 이어져 돌결이 튀지 않는다
const turn = new THREE.Quaternion(), axis = new THREE.Vector3(), pivot = new THREE.Vector3(), square = new THREE.Matrix4();
const middle = ({ x, y, p }, out) => { const [w, h] = size(p); return out.set(x + w / 2, p ? 0.5 : 1, y + h / 2); };

// 바닥에 닿은 모서리를 축으로 from에서 t(0~1)만큼 굴린 모습
function tip({ from, dir }, t) {
  const [dx, dy] = DIRS[dir], [w, h] = size(from.p);
  pivot.set(from.x + (dx > 0 ? w : dx < 0 ? 0 : w / 2), 0, from.y + (dy > 0 ? h : dy < 0 ? 0 : h / 2));
  turn.setFromAxisAngle(axis.set(dy, 0, -dx), t * Math.PI / 2);
  middle(from, pillar.position).sub(pivot).applyQuaternion(turn).add(pivot);
  pillar.quaternion.multiplyQuaternions(turn, rest);
}
function settle() { // 움직이던 것을 끝내고 규칙의 자리에 정확히 놓는다
  if (anim?.what === 'roll' || anim?.what === 'win') {
    tip(anim, 1);
    square.makeRotationFromQuaternion(pillar.quaternion);
    square.elements.forEach((v, i, all) => { all[i] = Math.round(v); }); // 쌓이는 오차를 없앤다
    rest.setFromRotationMatrix(square);
  }
  if (anim?.what === 'crack') drop(anim.to, 0);
  anim = null;
  middle(game.pos, pillar.position);
  pillar.quaternion.copy(rest);
}
function drop({ x, y }, depth) { // 금 간 바닥 한 장을 내린다
  const i = weakAt.findIndex(([a, b]) => a === x && b === y);
  put(weak, i, x + 0.5, -THICK / 2 - depth, y + 0.5);
  weak.instanceMatrix.needsUpdate = true;
}
function advance(dt) {
  if (!anim) return;
  anim.age += dt;
  const t = Math.min(1, anim.age / ROLL), after = anim.age - ROLL;
  tip(anim, t * t); // 무거운 돌이 넘어가며 빨라진다
  if (t < 1) return;
  if (anim.what === 'roll') return settle();
  if (anim.what === 'win') {
    const s = Math.min(1, Math.max(0, after - 0.12) / SINK);
    pillar.position.y -= 1.96 * s * s;
    rim.emissiveIntensity = 0.55 + 1.6 * s;
    if (s === 1) finish();
    return;
  }
  const depth = 11 * after * after;
  if (anim.what === 'crack') drop(anim.to, depth);
  else { // 바닥이 없는 쪽으로 기울며 떨어진다
    const open = covers(anim.to).filter(([x, y]) => tile(game, x, y) === '.'), [dx, dy] = DIRS[anim.dir], [w, h] = size(anim.to.p);
    const sx = open.length > 1 || !anim.to.p ? dx : open[0][0] + 0.5 - anim.to.x - w / 2, sy = open.length > 1 || !anim.to.p ? dy : open[0][1] + 0.5 - anim.to.y - h / 2;
    const long = Math.hypot(sx, sy);
    pillar.position.x += sx / long * 2.4 * after;
    pillar.position.z += sy / long * 2.4 * after;
    turn.setFromAxisAngle(axis.set(sy / long, 0, -sx / long), 3.5 * after);
    pillar.quaternion.premultiply(turn);
  }
  pillar.position.y -= depth;
  if (after > FALL) settle();
}

// ── 진행 ──
const options = LEVELS.map((_, i) => {
  const option = document.createElement('option');
  option.value = String(i + 1);
  option.textContent = `${i + 1}단계`;
  return option;
});
pick.append(...options);
function offer() { // 깬 단계의 다음까지 고를 수 있다
  options.forEach((o, i) => { o.disabled = i > cleared; });
  pick.value = String(level + 1);
}
const say = (text) => { $('note').textContent = text; };
const hud = () => { $('count').textContent = `${level + 1}단계/${LEVELS.length} · ${game.history.length}번`; };
function begin() {
  anim = null; // 떨어지던 중이라도 남기지 않는다
  game = newGame(level);
  rest.identity();
  rim.emissiveIntensity = 0.55;
  build();
  settle();
  hud();
  say('');
}
function go(dir) {
  if (!menu.playing || game.over) return;
  settle(); // 구르는 중에 온 입력은 앞의 것을 바로 끝내고 이어 받는다
  anim = { ...roll(game, dir), dir, age: 0 };
  hud();
  say({ roll: ['서 있어요', '가로로 누웠어요', '세로로 누웠어요'][game.pos.p], win: '구멍에 꼭 맞았어요!', fall: '떨어졌어요. 전 자리로', crack: '바닥이 무너졌어요' }[anim.what]);
  if (game.over) cleared = Math.max(cleared, saveBest(KEY, level + 1));
  else if (calm.matches) settle();
}
function finish() {
  const done = level + 1, last = done === LEVELS.length, steps = `${game.history.length}번 굴렸어요`;
  level = last ? 0 : done;
  offer();
  menu.end(last ? '모든 기둥을 세웠어요' : `${done}단계 완료`, steps, last ? '처음부터' : '다음 단계');
}

const menu = createMenu({
  auto: false,
  start() {
    level = Number(pick.value) - 1;
    begin();
  },
  pause() {
    offer();
    return `${level + 1}단계 · ${game.history.length}번 굴림`;
  },
  key(code, repeat) {
    const dir = WASD[code] ?? code;
    if (DIRS[dir] && !(repeat && anim)) go(dir); // 누르고 있으면 구르기가 끝날 때마다 이어 구른다
    if (game.over) return;
    if (code === 'KeyZ' && game.history.length) {
      settle();
      undo(game);
      const { p } = game.pos;
      rest.setFromAxisAngle(axis.set(p === 2 ? 1 : 0, 0, p === 1 ? 1 : 0), p ? Math.PI / 2 : 0);
      settle();
      hud();
      say('되돌렸어요');
    }
    if (code === 'KeyR' && !repeat) {
      begin();
      say('처음부터 다시');
    }
  },
});
swipe(stage.canvas, menu, go, { step: 28, once: true });
offer();
begin();

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (menu.playing) advance(dt);
  scene.fog.near = away + 5; // 세로 화면에서는 카메라가 멀다. 판은 또렷하고 물만 흐려진다
  scene.fog.far = away + 45;
  stage.render();
}
requestAnimationFrame(loop);
