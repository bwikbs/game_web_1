import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createMenu } from '../../../common/menu.js';
import { readBest, saveBest } from '../../../common/best.js';
import { createStage, addMesh, fitDistance, noise, paint } from '../../../common/stage3d.js';
import { newGame, update, drop, score, SIZE, THICK, REACH } from './game.js';

const KEY = 'sky-stack-best-v1', PIECES = 6;
const SHOWN = 40; // 좁은 세로 화면의 아래 끝까지 채우는 층수
const $ = (id) => document.getElementById(id);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

// 위에서 비스듬히 본다. 오가는 범위 전체가 세로 화면에도 들어온다
const FOV = 30, LOOK = new THREE.Vector3(1, 0.85, 1).normalize();
let away = 20;
const stage = createStage({
  fov: FOV, background: 0x241a3a, sun: [5, 9, 2], area: 7,
  view(camera, aspect) { away = fitDistance(FOV, aspect, (REACH + SIZE / 2) * 2 * 0.95, 11); },
});
const { scene, camera, sun } = stage;
scene.fog = new THREE.Fog(0x241a3a, 30, 90);
scene.add(new THREE.HemisphereLight(0x8a7bd0, 0x3a2430, 1.2));

// 거친 콘크리트에 층마다 다른 색
const grain = noise(256, 16, 4, 3);
const bumpMap = paint(256, (x, y) => Array(3).fill(255 * grain[y * 256 + x]), { color: false });
const map = paint(256, (x, y) => Array(3).fill(205 + 50 * grain[y * 256 + x]));
const materials = Array.from({ length: 24 }, (_, i) => new THREE.MeshStandardMaterial({
  color: new THREE.Color().setHSL((0.72 + i / 24) % 1, 0.45, 0.58), map, bumpMap, bumpScale: 0.6, roughness: 0.75,
}));
// 크기 1짜리 둥근 상자를 늘여 쓴다. 층과 조각을 다시 써서 자원이 늘지 않는다
const box = new RoundedBoxGeometry(1, 1, 1, 2, 0.03);
const slabs = Array.from({ length: SHOWN }, () => addMesh(scene, box, materials[0]));
const mover = addMesh(scene, box, materials[0]);
const pieces = Array.from({ length: PIECES }, () => Object.assign(addMesh(scene, box, materials[0]), { visible: false }));
let falling = []; // { mesh, vy, spin, age }
const base = addMesh(scene, new THREE.BoxGeometry(SIZE + 0.6, 30, SIZE + 0.6), new THREE.MeshStandardMaterial({ color: 0x4b3f63, map, roughness: 0.9 }), 0, -15 - THICK / 2, 0);

const colorOf = (floor) => materials[floor % materials.length];
function place(mesh, { x, z, w, d }, floor) {
  mesh.position.set(x, floor * THICK, z);
  mesh.rotation.set(0, 0, 0);
  mesh.scale.set(w, THICK, d);
  mesh.material = colorOf(floor);
  mesh.visible = true;
}

let game = newGame();
let best = readBest(KEY), record = best;
let height = 0;       // 카메라가 천천히 따라가는 높이
let glow = 0, said = '';

const keep = () => { best = saveBest(KEY, Math.max(best, score(game))); };
const menu = createMenu({
  start() {
    game = newGame();
    height = glow = 0;
    said = '';
    falling = [];
    for (const p of pieces) p.visible = false;
    record = best = Math.max(best, readBest(KEY));
  },
  pause() { keep(); return `${score(game)}층`; },
  key(code, repeat) { if (!repeat && (code === 'Space' || code === 'Enter')) stop(); },
});
stage.canvas.addEventListener('pointerdown', (e) => { if (menu.playing && e.button === 0) stop(); });

function stop() {
  const floor = game.layers.length, { axis } = game.moving, result = drop(game);
  if (!result) return;
  if (result.piece) {
    const mesh = pieces[floor % PIECES];
    falling = falling.filter((f) => f.mesh !== mesh);
    place(mesh, result.piece, floor);
    const dir = Math.sign(result.piece[axis] - game.layers.at(-1)[axis]) || 1;
    falling.push({ mesh, vy: 0, spin: axis === 'x' ? [0, -dir] : [dir, 0], age: 0 });
  }
  said = result.kind === 'perfect' ? (game.streak > 1 ? `꼭 맞음 ×${game.streak}` : '꼭 맞음!') : '';
  if (result.kind === 'perfect') glow = 1;
  if (!game.over) return;
  keep();
  menu.end('무너졌어요', `${score(game) > record ? '새 기록! ' : ''}${score(game)}층 · 최고 ${best}층`);
}

function draw(dt) {
  const floors = game.layers.length, from = Math.max(0, floors - SHOWN);
  slabs.forEach((mesh, i) => { const floor = from + i; if (floor < floors) place(mesh, game.layers[floor], floor); else mesh.visible = false; });
  base.visible = from === 0;
  mover.visible = !game.over;
  if (!game.over) place(mover, game.moving, floors);
  for (const f of falling) {
    f.age += dt;
    f.vy -= 14 * dt;
    f.mesh.position.y += f.vy * dt;
    if (!calm.matches) { f.mesh.rotation.x += f.spin[0] * 2 * dt; f.mesh.rotation.z += f.spin[1] * 2 * dt; }
    if (f.age > 2.5) f.mesh.visible = false;
  }
  falling = falling.filter((f) => f.age <= 2.5);
  glow = Math.max(0, glow - dt * 2);
  height += (floors * THICK - height) * (1 - Math.exp(-5 * dt));
  const target = new THREE.Vector3(0, height - 1, 0);
  camera.position.copy(target).addScaledVector(LOOK, away);
  camera.lookAt(target);
  scene.fog.near = away + 6; // 세로 화면에서는 카메라가 멀다. 탑은 또렷하고 아래만 흐려진다
  scene.fog.far = away + 40;
  sun.target.position.copy(target);
  sun.position.set(5, 9, 2).setLength(21).add(target);
  scene.environmentIntensity = 0.45 + (calm.matches ? 0 : glow * 0.5);
  $('hud').textContent = `${score(game)}층 · 최고 ${Math.max(best, score(game))}층${said ? ' · ' + said : ''}`;
  stage.render();
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (menu.playing) update(game, dt);
  draw(menu.playing || game.over ? dt : 0);
}
requestAnimationFrame(loop);
