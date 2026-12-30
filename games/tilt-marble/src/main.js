import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { createStage, addMesh, fitDistance, noise, paint, wood, mix } from '../../../common/stage3d.js';
import { newGame, update, BALL, WALL, HOLE, GOAL, LIVES, TILT } from './game.js';
import { BOARDS } from './boards.js';

const KEY = 'tilt-marble-best-v1', FOV = 35, REACH = 90; // 끝까지 기울이려면 끄는 거리 (px)
const SINK = 0.4; // 빠진 구슬이 가라앉는 시간
const $ = (id) => document.getElementById(id);
const clamp = (v) => Math.max(-1, Math.min(1, v));

let game = newGame();
function view(camera, aspect) { // 앞쪽 틀과 위쪽 글이 가려지지 않게 조금 넉넉히 본다
  const d = fitDistance(FOV, aspect, game.board.w + 1.6, game.board.h + 2.6);
  camera.position.set(0, d * 0.95, d * 0.32 - 0.3);
  camera.lookAt(0, 0, -0.3);
}
const stage = createStage({ fov: FOV, background: 0x2a1c14, sun: [4, 10, 3], area: 8, view });
const { scene, camera } = stage;
scene.add(new THREE.HemisphereLight(0xffe2c0, 0x3a2418, 0.7));

// ── 책상과 판 ────────────────────────────────────────────
const weave = noise(256, 64, 2, 9), cloth = paint(256, (x, y) => mix([42, 66, 62], [62, 92, 84], weave[y * 256 + x]), { repeat: [16, 16] });
const table = addMesh(scene, new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ map: cloth, roughness: 1, envMapIntensity: 0.3 }), 0, -1.9, 0);
table.rotation.x = -Math.PI / 2;

const group = new THREE.Group(); // 판의 가운데가 원점. 규칙의 (x, y)는 (x - w/2, 0, y - h/2)
scene.add(group);
const floor = addMesh(group, new THREE.BoxGeometry(1, 0.3, 1), new THREE.MeshStandardMaterial({ ...wood([222, 178, 120], [150, 98, 52], { planks: 1 }), roughness: 0.55 }), 0, -0.15, 0);
const box = new RoundedBoxGeometry(1, 1, 1, 2, 0.08);
const frame = Array.from({ length: 4 }, () => addMesh(group, box, new THREE.MeshStandardMaterial({ color: 0x5a3018, roughness: 0.45 })));

const many = (geometry, material, count) => {
  const mesh = Object.assign(new THREE.InstancedMesh(geometry, material, count), { frustumCulled: false, castShadow: true, receiveShadow: true });
  group.add(mesh);
  return mesh;
};
const walls = many(box, new THREE.MeshStandardMaterial({ ...wood([150, 92, 50], [84, 46, 22], { seed: 5 }), roughness: 0.5 }), 200);
const flat = (geometry) => geometry.rotateX(-Math.PI / 2);
const pits = many(flat(new THREE.CircleGeometry(HOLE, 40)), new THREE.MeshBasicMaterial({ color: 0x050302 }), 24);
const rims = many(flat(new THREE.RingGeometry(HOLE, HOLE + 0.05, 40)), new THREE.MeshStandardMaterial({ color: 0x5e3a1e, roughness: 0.8 }), 24);
pits.castShadow = rims.castShadow = false;

const startMark = addMesh(group, flat(new THREE.RingGeometry(0.3, 0.35, 40)), new THREE.MeshStandardMaterial({ color: 0xfff2d8, roughness: 0.7 }));
const goal = new THREE.Group();
group.add(goal);
addMesh(goal, flat(new THREE.CircleGeometry(GOAL, 40)), new THREE.MeshStandardMaterial({ color: 0x2f9e58, emissive: 0x1f8a48, emissiveIntensity: 0.6 }), 0, 0.006, 0).castShadow = false;
addMesh(goal, flat(new THREE.TorusGeometry(GOAL + 0.02, 0.025, 10, 48)), new THREE.MeshStandardMaterial({ color: 0xffc84a, metalness: 1, roughness: 0.25 }), 0, 0.01, 0);
addMesh(goal, new THREE.CylinderGeometry(0.018, 0.018, 0.9, 10), new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.4 }), 0, 0.45, -GOAL);
addMesh(goal, new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.42, 0.14), new THREE.Vector2(0, 0.28)])),
  new THREE.MeshStandardMaterial({ color: 0xe8433a, side: THREE.DoubleSide, roughness: 0.7 }), 0, 0.85, -GOAL).rotation.x = -1.2; // 위에서 보이게 눕힌다

// ── 구슬 ─────────────────────────────────────────────────
const cloud = noise(256, 4, 4, 21); // 소용돌이 줄무늬가 있어야 구르는 것이 보인다
const swirl = paint(256, (x, y) => {
  const line = Math.abs(Math.sin((y / 256 * 3 + cloud[y * 256 + x] * 2.5) * Math.PI));
  return mix([70, 110, 160], [255, 255, 255], Math.min(1, line * 3));
});
const ballMaterial = new THREE.MeshPhysicalMaterial({ color: 0xd8e2ea, map: swirl, metalness: 1, roughness: 0.12, clearcoat: 1, envMapIntensity: 2 });
const sphere = new THREE.SphereGeometry(BALL, 40, 24);
const ball = addMesh(group, sphere, ballMaterial, 0, BALL, 0);
const ghost = Object.assign(addMesh(group, sphere, ballMaterial), { visible: false }); // 빠지는 구슬
let sinking = null; // { age, x, y, hole }

let shown = null; // 지금 놓여 있는 판
const spot = new THREE.Object3D();
function put(mesh, i, x, y, z, sx = 1, sy = 1, sz = 1, turn = 0) {
  spot.position.set(x, y, z);
  spot.rotation.set(0, turn, 0);
  spot.scale.set(sx, sy, sz);
  spot.updateMatrix();
  mesh.setMatrixAt(i, spot.matrix);
}
function build(board) {
  shown = board;
  const { w, h } = board, runs = [];
  for (const [x1, y1, x2, y2] of board.walls) { // 곧게 이어진 벽은 하나로 잇는다. 겹친 면이 깜박이지 않는다
    const run = runs.find((r) => r[2] === x1 && r[3] === y1 && (r[0] === r[2]) === (x1 === x2));
    if (run) { run[2] = x2; run[3] = y2; } else runs.push([x1, y1, x2, y2]);
  }
  runs.forEach(([x1, y1, x2, y2], i) => {
    const across = y1 === y2; // 세로벽은 조금 낮춰 만나는 윗면이 겹치지 않게 한다
    put(walls, i, (x1 + x2 - w) / 2, across ? 0.2 : 0.196, (y1 + y2 - h) / 2, WALL * 2, across ? 0.4 : 0.392, x2 - x1 + y2 - y1 + WALL * 2, across ? Math.PI / 2 : 0);
  });
  board.holes.forEach(([x, y], i) => {
    put(pits, i, x - w / 2, 0.004, y - h / 2);
    put(rims, i, x - w / 2, 0.003, y - h / 2);
  });
  walls.count = runs.length;
  pits.count = rims.count = board.holes.length;
  for (const m of [walls, pits, rims]) m.instanceMatrix.needsUpdate = true;
  floor.scale.set(w + 0.1, 1, h + 0.1);
  const edge = WALL + 0.14;
  frame.forEach((mesh, i) => {
    const side = i % 2 ? 1 : -1;
    if (i < 2) { mesh.position.set(0, 0.06, side * (h / 2 + edge)); mesh.scale.set(w + edge * 2 + 0.28, 0.78, 0.28); }
    else { mesh.position.set(side * (w / 2 + edge), 0.055, 0); mesh.scale.set(0.28, 0.77, h + edge * 2 - 0.2); }
  });
  startMark.position.set(board.start[0] - w / 2, 0.005, board.start[1] - h / 2);
  goal.position.set(board.goal[0] - w / 2, 0, board.goal[1] - h / 2);
  view(camera, camera.aspect);
  camera.updateProjectionMatrix();
}

// ── 진행 ─────────────────────────────────────────────────
let best = readBest(KEY), record = best;
let said = 0;          // 몇 번째 판인지 알리는 남은 시간
let pull = { x: 0, y: 0 }, held = null; // 끌어서 기울인 정도, 판을 잡은 손가락 { id, x, y }
const tenths = (n) => `${(n / 10).toFixed(1)}초`;

const menu = createMenu({
  start() {
    game = newGame();
    release();
    sinking = null;
    said = 0;
    record = best = readBest(KEY) || best;
  },
  pause() { release(); return `${game.level + 1}번째 판 · ${game.time.toFixed(1)}초`; },
});
const release = () => { pull = { x: 0, y: 0 }; held = null; };
// 엄지를 바꿔 대도 끊기지 않게 마지막에 댄 손가락을 따른다 (common의 drag는 첫 손가락만 따른다)
stage.canvas.addEventListener('pointerdown', (e) => {
  if (!menu.playing || e.button !== 0) return;
  stage.canvas.setPointerCapture(e.pointerId);
  release();
  held = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
stage.canvas.addEventListener('pointermove', (e) => {
  if (menu.playing && held?.id === e.pointerId) pull = { x: clamp((e.clientX - held.x) / REACH), y: clamp((e.clientY - held.y) / REACH) };
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.canvas.addEventListener(type, (e) => { if (held?.id === e.pointerId) release(); });
function input() {
  const on = (...codes) => (codes.some((c) => menu.keys.has(c)) ? 1 : 0);
  const x = on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA'), y = on('ArrowDown', 'KeyS') - on('ArrowUp', 'KeyW');
  return x || y ? { x, y } : pull;
}

function advance(dt) {
  const { x, y, board } = game;
  update(game, dt, input());
  said -= dt;
  if (game.event === 'goal' && !game.over) said = 1;
  if (game.event === 'fall') {
    const far = (h) => Math.hypot(h[0] - x, h[1] - y);
    sinking = { age: 0, x: x - board.w / 2, y: y - board.h / 2, hole: board.holes.reduce((a, b) => (far(b) < far(a) ? b : a)).map((v, i) => v - [board.w, board.h][i] / 2) };
  } else if (!game.event && (game.x !== x || game.y !== y)) roll(game.x - x, game.y - y);
  if (!game.over) return;
  if (!game.won) return menu.end('구슬을 모두 잃었어요', `${game.level + 1}번째 판까지 갔어요${best ? ` · 최고 ${tenths(best)}` : ''}`);
  const time = Math.round(game.time * 10);
  best = saveBest(KEY, Math.min(best || Infinity, time), true);
  menu.end('완주했어요', `${!record || time < record ? '새 기록! ' : ''}${tenths(time)} · 최고 ${tenths(best)}`);
}
const axis = new THREE.Vector3();
function roll(dx, dy) {
  const far = Math.hypot(dx, dy);
  ball.rotateOnWorldAxis(axis.set(dy / far, 0, -dx / far), far / BALL);
}

function draw(dt) {
  if (shown !== game.board) build(game.board);
  const { w, h } = game.board;
  group.rotation.set(game.tiltY * TILT, 0, -game.tiltX * TILT);
  ball.position.set(game.x - w / 2, BALL, game.y - h / 2);
  ball.visible = !game.over || game.won;
  if (sinking) {
    const t = (sinking.age += dt) / SINK, near = Math.min(1, t * 2);
    ghost.position.set(sinking.x + (sinking.hole[0] - sinking.x) * near, BALL * (1 - 2.2 * t * t), sinking.y + (sinking.hole[1] - sinking.y) * near);
    ghost.quaternion.copy(ball.quaternion);
    if (t >= 1) sinking = null;
  }
  ghost.visible = sinking !== null;
  $('hud').textContent = `${said > 0 ? `${game.level + 1}번째 판! · ` : ''}${game.level + 1}/${BOARDS.length}판 · 구슬 ${'●'.repeat(game.lives)}${'○'.repeat(LIVES - game.lives)} · ${game.time.toFixed(1)}초${best ? ` · 최고 ${tenths(best)}` : ''}`;
  stage.render();
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) advance(dt);
  draw(menu.playing || game.over ? Math.min(dt, 0.05) : 0);
}
requestAnimationFrame(loop);
