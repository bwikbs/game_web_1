import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { drag } from '../../../common/input.js';
import { createStage, addMesh, noise, paint, wood, mix } from '../../../common/stage3d.js';
import { newGame, roll, update, score, marks, HALF, BALL, AIM, END_Z } from './game.js';

const KEY = 'lane-bowling-best-v1', EDGE = 0.42; // 공을 놓을 수 있는 끝
const $ = (id) => document.getElementById(id);
const clamp = (v, max = 1) => Math.max(-max, Math.min(max, v));
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

// 규칙의 x가 3D의 x, 규칙의 z가 3D의 -z다
const HOME = 4.6, NEAR = -14, PITCH = 0.2; // 카메라의 처음 z, 핀 앞에서 멈추는 z, 내려다보는 각
const stage = createStage({
  fov: 40, background: 0x0c0a14, sun: [1.5, 7, 5.5], area: 11,
  view(camera, aspect) { camera.fov = Math.min(60, 40 / Math.min(1, aspect / 0.45)); }, // 아주 좁은 화면에서도 레인의 폭이 들어온다
});
const { scene, camera, sun } = stage;
sun.target.position.set(0, 0, -9.5); // 파울선부터 핀까지 그림자가 진다
sun.position.add(sun.target.position);
sun.intensity = 2;
scene.environmentIntensity = 0.3;
scene.add(new THREE.HemisphereLight(0x8c7be0, 0x2a1c30, 0.8));

// ── 볼링장 ───────────────────────────────────────────────
const flat = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
const boards = new THREE.MeshPhysicalMaterial({ ...wood([222, 176, 116], [170, 116, 62], { planks: 20, repeat: [1, 4] }), bumpScale: 0.2, roughness: 0.18, clearcoat: 0.8 });
const trough = new THREE.CylinderGeometry(0.125, 0.125, 19.7, 16, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
const troughMaterial = new THREE.MeshStandardMaterial({ color: 0x34313f, metalness: 0.5, roughness: 0.45, side: THREE.DoubleSide });
const divider = new THREE.MeshStandardMaterial({ color: 0x241d38, roughness: 0.5 });
for (const x of [-1.9, 0, 1.9]) { // 가운데가 우리 레인
  addMesh(scene, new THREE.BoxGeometry(HALF * 2, 0.3, 19.7), boards, x, -0.15, -9.85);
  for (const side of [-1, 1]) addMesh(scene, trough, troughMaterial, x + side * (HALF + 0.125), -0.06, -9.85);
}
for (const x of [-0.95, 0.95]) addMesh(scene, new THREE.BoxGeometry(0.35, 0.34, 19.7), divider, x, -0.15, -9.85);
for (const x of [-2.95, 2.95]) addMesh(scene, new THREE.BoxGeometry(0.75, 0.34, 19.7), divider, x, -0.15, -9.85);
addMesh(scene, flat(7, 9), new THREE.MeshPhysicalMaterial({ ...wood([150, 104, 74], [104, 66, 46], { planks: 12, seed: 7 }), roughness: 0.3, clearcoat: 0.5 }), 0, 0, 4.5);

const ink = new THREE.MeshStandardMaterial({ color: 0x3a2014, roughness: 0.5 });
const arrow = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.025, 0), new THREE.Vector2(0.025, 0), new THREE.Vector2(0, 0.2)])).rotateX(-Math.PI / 2);
const dot = new THREE.CircleGeometry(0.012, 12).rotateX(-Math.PI / 2);
addMesh(scene, mergeGeometries([
  ...[-3, -2, -1, 0, 1, 2, 3].map((i) => arrow.clone().translate(i * 0.13, 0, -4.7 + Math.abs(i) * 0.3)),
  ...[-0.42, -0.34, -0.26, -0.18, 0.18, 0.26, 0.34, 0.42].map((x) => dot.clone().translate(x, 0, -2.2)),
  flat(HALF * 2, 0.04).translate(0, 0, -0.02), // 파울선
]), ink, 0, 0.003, 0).castShadow = false;

// 핀 뒤의 구덩이와 그 위의 가림판
const black = new THREE.MeshStandardMaterial({ color: 0x08070c, roughness: 1, envMapIntensity: 0 });
addMesh(scene, flat(6.6, 2), black, 0, -0.6, -20.7);
addMesh(scene, new THREE.PlaneGeometry(6.6, 3), black, 0, 0.6, -21.6);
const ridges = [noise(256, 8, 4, 31), noise(256, 8, 4, 32)];
const poster = paint(256, (x, y) => { // 네온 산과 해. y는 아래에서 위로
  const v = y / 255, near = 0.12 + 0.35 * ridges[0][x], back = 0.3 + 0.45 * ridges[1][x], r = Math.hypot((x - 176) / 256 * 4.1, v - 0.62);
  if (Math.abs(v - near) < 0.02) return [90, 245, 255];
  if (v < near) return [18, 22, 56];
  if (Math.abs(v - back) < 0.014) return [255, 90, 210];
  if (v < back) return [44, 20, 78];
  if (r < 0.24 && !(v < 0.62 && y % 18 < 5)) return [255, 176, 92];
  return mix([150, 40, 120], [28, 16, 66], v);
});
addMesh(scene, new THREE.PlaneGeometry(6.6, 1.6), new THREE.MeshBasicMaterial({ map: poster, toneMapped: false }), 0, 1.45, -19.75).castShadow = false;
addMesh(scene, new THREE.BoxGeometry(6.6, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: 0x5af5ff }), 0, 0.65, -19.73).castShadow = false;

// 옆벽과 네온 띠
const wall = new THREE.MeshStandardMaterial({ color: 0x2a2145, roughness: 0.7 });
for (const [side, color] of [[-1, 0xb050ff], [1, 0x38e0e8]]) {
  addMesh(scene, new THREE.BoxGeometry(0.2, 3.4, 30), wall, side * 3.4, 1.4, -7).castShadow = false;
  addMesh(scene, new THREE.BoxGeometry(0.04, 0.07, 28), new THREE.MeshBasicMaterial({ color, toneMapped: false }), side * 3.28, 0.95, -7).castShadow = false;
  const light = new THREE.PointLight(color, 14, 14);
  light.position.set(side * 2.7, 1.1, -10);
  scene.add(light);
}

// ── 핀 ───────────────────────────────────────────────────
const TALL = 0.38;
const outline = new THREE.SplineCurve([[0.026, 0], [0.034, 0.04], [0.052, 0.085], [0.06, 0.117], [0.054, 0.16], [0.036, 0.215], [0.024, 0.255], [0.024, 0.28], [0.031, 0.32], [0.031, 0.345], [0.02, 0.37], [0, TALL]].map(([x, y]) => new THREE.Vector2(x, y)));
const pinGeometry = new THREE.LatheGeometry([new THREE.Vector2(0, 0), ...outline.getPoints(70).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y))], 24);
{ // 목의 붉은 띠 둘
  const at = pinGeometry.attributes.position, colors = [];
  for (let i = 0; i < at.count; i++) { const y = at.getY(i); colors.push(...((y > 0.243 && y < 0.257) || (y > 0.27 && y < 0.284) ? [0.7, 0.02, 0.04] : [0.93, 0.92, 0.88])); }
  pinGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)).translate(0, -TALL / 2, 0);
}
const pinMaterial = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 1, envMapIntensity: 1.5 });
const pins = Array.from({ length: 10 }, () => ({ mesh: addMesh(scene, pinGeometry, pinMaterial), sink: 0 })); // sink: 0 → 1로 가라앉아 사라진다

// ── 공 ───────────────────────────────────────────────────
const cloud = noise(256, 8, 4, 13);
const marble = paint(256, (x, y) => mix([40, 28, 120], [96, 190, 235], Math.abs(Math.sin((x / 256 * 2 + cloud[y * 256 + x] * 3) * Math.PI)) ** 3));
const ball = addMesh(scene, new THREE.SphereGeometry(BALL, 40, 28), new THREE.MeshPhysicalMaterial({ map: marble, roughness: 0.15, clearcoat: 1, envMapIntensity: 2 }));
for (const [a, b] of [[0.18, 0.12], [-0.18, 0.12], [0, -0.28]]) { // 손가락 구멍
  const n = new THREE.Vector3(Math.sin(a), Math.cos(a) * Math.cos(b), Math.sin(b)).normalize();
  const hole = addMesh(ball, new THREE.CircleGeometry(0.013, 16), black, ...n.clone().multiplyScalar(BALL + 0.0006).toArray());
  hole.lookAt(n.multiplyScalar(2));
  hole.castShadow = false;
}
// 던질 쪽을 보여 주는 빛줄기
const guide = new THREE.Group();
scene.add(guide);
addMesh(guide, flat(0.03, 5), new THREE.MeshBasicMaterial({ color: 0x5af5ff, transparent: true, opacity: 0.55, depthWrite: false }), 0, 0.006, -2.7).castShadow = false;

// ── 점수판 ───────────────────────────────────────────────
const cells = Array.from({ length: 10 }, () => {
  const box = document.createElement('div'), marksLine = document.createElement('span'), total = document.createElement('span');
  total.className = 'total';
  box.append(marksLine, total);
  $('card').append(box);
  return { box, marksLine, total };
});
function showCard() {
  const { frames, over } = score(game.rolls), now = over ? -1 : frames.length - (frames.length && !frames.at(-1).done ? 1 : 0);
  cells.forEach(({ box, marksLine, total }, i) => {
    box.className = i === now ? 'now' : '';
    marksLine.textContent = marks(frames[i]?.rolls ?? []).join(' ');
    total.textContent = String(frames[i]?.total ?? '');
  });
}

// ── 진행 ─────────────────────────────────────────────────
const NAMES = { place: '① 자리: 좌우로 옮기기', spin: '② 회전: 휘는 쪽 고르기', aim: '③ 방향: 눌러서 멈추기', power: '④ 세기: 눌러서 멈추기', roll: '굴러갑니다' };
const ORDER = ['place', 'spin', 'aim', 'power'];
let game = newGame();
let best = readBest(KEY), record = best;
let phase = 'place', t = 0;                      // 지금 단계와 그 단계에서 흐른 시간
let shot = { x: 0, spin: 0, aim: 0, power: 0 };  // 자리와 회전은 다음 투구로 이어진다
let held = null;                                 // 끌기: { phase, value, moved }
let placed = 1, shown = game.pins;               // 새 핀이 내려온 정도, 지금 보이는 핀

function enter(next, text = NAMES[next]) {
  phase = next;
  t = 0;
  $('phase').textContent = text;
  $('track').hidden = !ORDER.includes(next);
  $('track').className = next === 'power' ? 'fill' : '';
  $('next').textContent = next === 'aim' || next === 'power' ? '멈춤' : '다음';
}
const needle = { aim: () => Math.sin(t * 2.2), power: () => (1 - Math.cos(t * 2.6)) / 2 };
function next() {
  if (!ORDER.includes(phase)) return;
  if (needle[phase]) shot[phase] = needle[phase]();
  if (phase !== 'power') return enter(ORDER[ORDER.indexOf(phase) + 1]);
  roll(game, shot);
  enter('roll');
}
function back() { if (ORDER.indexOf(phase) > 0) enter(ORDER[ORDER.indexOf(phase) - 1]); }

const menu = createMenu({
  start() {
    game = newGame();
    shown = game.pins;
    placed = 1;
    for (const p of pins) p.sink = 0;
    shot = { x: 0, spin: 0, aim: 0, power: 0 };
    held = null;
    lens = HOME;
    record = best = Math.max(best, readBest(KEY));
    enter('place');
    showCard();
  },
  pause: () => `${score(game.rolls).total}점`,
  key(code, repeat) {
    if (repeat) return;
    if (code === 'Space' || code === 'Enter') next();
    if (code === 'KeyZ') back();
  },
});
drag(stage.canvas, menu, {
  down() {
    if (needle[phase]) next(); // 바늘은 누르는 순간에 멈춘다
    else held = { phase, value: phase === 'place' ? shot.x / EDGE : shot.spin, moved: false };
  },
  move(p, from) {
    if (!held || held.phase !== phase) return;
    held.moved ||= Math.hypot(p.x - from.x, p.y - from.y) >= 10;
    if (!held.moved) return;
    const value = clamp(held.value + (p.x - from.x) / 120);
    if (phase === 'place') shot.x = value * EDGE;
    if (phase === 'spin') shot.spin = value;
  },
  up() {
    if (held && held.phase === phase && !held.moved) next();
    held = null;
  },
  cancel() { held = null; },
});

function advance(dt) {
  t += Math.min(dt, 0.1);
  const on = (...codes) => (codes.some((c) => menu.keys.has(c)) ? 1 : 0), turn = (on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA')) * Math.min(dt, 0.1);
  if (phase === 'place') shot.x = clamp(shot.x + turn * 0.5, EDGE);
  if (phase === 'spin') shot.spin = clamp(shot.spin + turn * 1.2);
  if (phase === 'roll') {
    update(game, dt);
    if (game.rolling) return;
    const { frames, total } = score(game.rolls), n = game.rolls.at(-1), mark = marks(frames.at(-1).rolls).at(-1);
    const text = { X: '스트라이크!', '/': '스페어!', '–': game.ball.gutter ? '도랑에 빠졌어요' : '하나도 못 맞혔어요' }[mark] ?? `${n}개`;
    if (game.over) best = saveBest(KEY, Math.max(best, total));
    showCard();
    enter('result', frames.at(-1).total === null ? text : `${text} · 합계 ${total}점`); // 정해지지 않은 점수는 말하지 않는다
  } else if (phase === 'result' && t >= 1) {
    if (!game.over) return enter('place');
    const { total } = score(game.rolls);
    menu.end('경기가 끝났어요', `${total > record ? '새 기록! ' : ''}${total}점 · 최고 ${best}점`);
  }
}

let lens = HOME; // 카메라의 z
const axis = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function drawBall(dt) {
  const ready = ORDER.includes(phase), { x, z, gutter } = ready ? { x: shot.x, z: 0 } : game.ball ?? { x: shot.x, z: 0 };
  const dx = x - ball.position.x, dz = -z - ball.position.z, far = Math.hypot(dx, dz);
  if (far > 0) ball.rotateOnWorldAxis(axis.set(dz / far, 0, -dx / far), Math.min(far, 1) / BALL);
  if (phase === 'roll') ball.rotateOnWorldAxis(UP, -shot.spin * 5 * dt); // 옆 회전
  ball.position.set(x, gutter ? -0.08 : BALL - Math.max(0, z - END_Z) * 0.6, -z);
  ball.visible = z < END_Z + 0.9;
  guide.visible = ready;
  guide.position.set(shot.x, 0, 0);
  guide.rotation.y = -Math.atan((phase === 'aim' ? needle.aim() : phase === 'power' ? shot.aim : 0) * AIM);
}
function drawPins(dt) {
  if (game.pins !== shown) { // 새로 놓였다. 쓰러진 핀이 있었으면 위에서 내려온다
    placed = calm.matches || !shown.some((p) => p.down) ? 1 : 0;
    shown = game.pins;
    for (const p of pins) p.sink = 0;
  }
  placed = Math.min(1, placed + dt / 0.3);
  game.pins.forEach((p, i) => {
    const { mesh } = pins[i], lie = p.down ? Math.max(0, Math.min(1, (game.time - p.at) / 0.35)) : 0;
    if (p.gone) pins[i].sink = Math.min(1, pins[i].sink + dt / 0.3);
    const { sink } = pins[i];
    mesh.visible = sink < 1;
    mesh.position.set(p.x, TALL / 2 + (0.06 - TALL / 2) * lie - sink * 0.5 + (1 - placed), -p.z);
    mesh.quaternion.setFromAxisAngle(axis.set(-Math.sin(p.dir), 0, -Math.cos(p.dir)), lie * Math.PI / 2); // dir 쪽으로 눕는다
  });
}

function draw(dt) {
  drawBall(dt);
  drawPins(dt);
  const follow = !calm.matches && (phase === 'roll' || phase === 'result'), goal = follow && game.ball ? Math.max(NEAR, -game.ball.z + 2.6) : HOME;
  lens = calm.matches ? HOME : lens + (Math.min(HOME, goal) - lens) * (1 - Math.exp(-5 * dt));
  camera.position.set(ORDER.includes(phase) ? shot.x * 0.4 : camera.position.x, 1.9, lens);
  camera.rotation.set(-PITCH, 0, 0);
  const at = { place: (shot.x / EDGE + 1) / 2, spin: (shot.spin + 1) / 2, aim: (needle.aim() + 1) / 2, power: needle.power() }[phase];
  if (at !== undefined) $('needle').style.left = `${(at * 100).toFixed(1)}%`;
  const { frames, total } = score(game.rolls), done = frames.filter((f) => f.done).length;
  $('hud').textContent = `${Math.min(10, done + 1)}/10프레임 · ${total}점 · 최고 ${best}점`;
  stage.render();
}

enter('place');
showCard();
let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; // 긴 dt는 update가 자른다
  last = now;
  if (menu.playing) advance(dt);
  draw(menu.playing ? Math.min(dt, 0.05) : 0);
}
requestAnimationFrame(loop);
