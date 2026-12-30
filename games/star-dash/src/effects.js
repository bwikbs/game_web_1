// 폭발과 별을 모을 때의 반짝임. 처음에 한 번 만들고, 지난 시간으로 자리·크기·밝기만 정한다.
import * as THREE from 'three';

const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
const fade = (t, seconds) => Math.max(0, 1 - t / seconds);

// 가운데에서 사방으로 뻗는 길이가 제각각인 방향들. 통째로 키우면 흩어진다
const directions = (count, slowest) => Array.from({ length: count }, () =>
  new THREE.Vector3().randomDirection().multiplyScalar(slowest + (1 - slowest) * Math.random()));

function puff(count, slowest, material) {
  return new THREE.Points(new THREE.BufferGeometry().setFromPoints(directions(count, slowest)), new THREE.PointsMaterial({ ...additive, ...material }));
}

// mesh를 가까운 면끼리 묶어 조각낸다. 꼭짓점은 원래 것을 함께 쓴다.
// 네모난 면을 이루는 삼각형 둘씩 묶어야 가장자리가 빗살처럼 갈라지지 않는다
function shatter({ geometry, material }, count) {
  const p = geometry.attributes.position, at = new THREE.Vector3(), corner = new THREE.Vector3();
  const pieces = Array.from({ length: count }, () => ({ center: new THREE.Vector3().fromBufferAttribute(p, Math.floor(Math.random() * p.count)), index: [] }));
  for (let i = 0; i < p.count; i += 6) {
    at.set(0, 0, 0);
    const face = Array.from({ length: Math.min(6, p.count - i) }, (_, k) => i + k);
    for (const k of face) at.addScaledVector(corner.fromBufferAttribute(p, k), 1 / face.length);
    pieces.reduce((a, b) => (a.center.distanceTo(at) <= b.center.distanceTo(at) ? a : b)).index.push(...face);
  }
  const hot = material.clone(); // 텍스처는 함께 쓴다
  hot.side = THREE.DoubleSide;
  hot.color.set(0x9a948e); // 그을린 색
  hot.emissive.set(0xff5a14);
  hot.emissiveMap = material.map;
  return pieces.map(({ center, index }) => {
    const part = new THREE.BufferGeometry();
    for (const name in geometry.attributes) part.setAttribute(name, geometry.attributes[name]);
    part.setIndex(index);
    const mesh = new THREE.Mesh(part, hot), pivot = new THREE.Group();
    mesh.position.copy(center).negate(); // 조각의 가운데를 축으로 구른다
    pivot.add(mesh);
    const away = center.clone().multiplyScalar(2).add(new THREE.Vector3().randomDirection().multiplyScalar(1.5 + Math.random() * 2));
    away.z *= 0.3; // 카메라 쪽으로 날아와 near에 잘리지 않게
    return { pivot, center, away, spin: new THREE.Vector3().randomDirection().multiplyScalar(3 + Math.random() * 5) };
  });
}

export function createEffects(ship, glow) {
  const explosion = new THREE.Group();
  const pieces = shatter(ship.children[0], 22);
  explosion.add(...pieces.map((piece) => piece.pivot));
  const fire = puff(110, 0.1, { map: glow, size: 1 }), embers = puff(140, 0.2, { map: glow, size: 0.22 });
  const sparks = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(directions(50, 0.3).flatMap((d) => [d, d.clone().multiplyScalar(0.82)])),
    new THREE.LineBasicMaterial(additive));
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ ...additive, map: glow, depthTest: false }));
  explosion.add(fire, embers, sparks, flash);

  const twinkle = puff(28, 0.5, { map: glow, size: 0.75 });

  return {
    explosion,
    twinkle,
    // t: 부딪힌 뒤 흐른 시간(초). 음수면 보이지 않는다
    explode(t) {
      explosion.visible = t >= 0;
      if (t < 0) return;
      const spread = 1 - Math.exp(-t * 2.5); // 빠르게 터져 나가다 느려진다
      for (const { pivot, center, away, spin } of pieces) {
        pivot.position.copy(center).addScaledVector(away, spread);
        pivot.rotation.set(spin.x * spread, spin.y * spread, spin.z * spread);
      }
      pieces[0].pivot.children[0].material.emissiveIntensity = 0.4 * fade(t, 0.9);
      fire.scale.setScalar(0.4 + spread * 3);
      fire.material.size = 0.9 + spread * 1.6;
      fire.material.color.setRGB(1, 0.36 + 0.2 * fade(t, 0.3), 0.1).multiplyScalar(0.6 * fade(t, 1.2) ** 2.5);
      embers.scale.setScalar(spread * 5);
      embers.material.color.setRGB(1, 0.45, 0.12).multiplyScalar(1.5 * fade(t, 1.8));
      sparks.scale.setScalar(spread * 6);
      sparks.material.color.setRGB(1, 0.75, 0.4).multiplyScalar(fade(t, 0.6));
      flash.scale.setScalar(5 + spread * 6);
      flash.material.color.setRGB(1, 0.85, 0.65).multiplyScalar(0.6 * fade(t, 0.35) ** 2); // 한 번만 약하게 밝아졌다 꺼진다
    },
    // t: 별을 모은 뒤 흐른 시간(초). 아직 없으면 Infinity
    sparkle(t) {
      twinkle.visible = t < 0.45;
      if (!twinkle.visible) return;
      twinkle.scale.setScalar(0.8 + 2 * Math.sqrt(t));
      twinkle.material.color.setRGB(1, 0.72, 0.25).multiplyScalar(fade(t, 0.45));
    },
  };
}
