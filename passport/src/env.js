// Procedural "HDRI": a dim room, baked once into a PMREM env map, so nothing
// is fetched from a CDN. It holds two light sources that matter:
//   - a mullioned window that the polycarbonate clear coat reflects as a
//     distinct, slightly warped window on the identity spread;
//   - a tall narrow window slit that the foil only catches partly, so a
//     grazing flare runs across part of a letter instead of lighting the word.
// The key light that rakes across the paper comes in from the side.

import * as THREE from 'three';

export const KEY_DIR = new THREE.Vector3(0.3, 0.74, 0.6).normalize();

export function buildEnvironment(renderer, { slitDir = new THREE.Vector3(-0.6, 0.68, 0.42), winDir = new THREE.Vector3(0.02, 0.5, 0.86) } = {}) {
  const scene = new THREE.Scene();
  const basic = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
  const R = 34;
  const place = (obj, dir, rollZ = 0) => {
    obj.position.copy(dir.clone().normalize().multiplyScalar(R));
    obj.lookAt(0, 0, 0);
    obj.rotateZ(rollZ);
    scene.add(obj);
  };

  // room shell, warm and dim
  const room = new THREE.Mesh(new THREE.BoxGeometry(90, 60, 90), basic(0x6e6760, 0.2));
  room.material.side = THREE.BackSide;
  scene.add(room);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), basic(0x8a7c6c, 0.28));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -29;
  scene.add(floor);
  // broad soft ceiling, gives the foil a readable base tone
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(50, 40), basic(0xfff1e0, 0.32));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 29.5, 4);
  scene.add(ceil);

  // window A: mullioned, reflected by the data page clear coat
  const winA = new THREE.Group();
  winA.add(new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.8), basic(0xf3f7ff, 3)));
  const bar = basic(0x2a2622, 0.2);
  const vb = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 4.6), bar); vb.position.set(0.5, 0, 0.05); winA.add(vb);
  const hb = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.26), bar); hb.position.set(0, 0.8, 0.05); winA.add(hb);
  const fr = new THREE.Mesh(new THREE.PlaneGeometry(7, 5.4), basic(0x3a3631, 0.3)); fr.position.z = -0.05; winA.add(fr);
  place(winA, winDir, 0.12);

  // long strip light: the specular band that sweeps across the laminate
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(70, 0.5), basic(0xf6f8ff, 6));
  place(strip, new THREE.Vector3(0.07, 0.53, 0.84), 0.85);

  // window B: a tall slit (door glass / curtain gap) caught by the cover foil
  const winB = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 30), basic(0xfff6ea, 70));
  place(winB, slitDir, 0.55);

  // the side window that is also the key light
  const side = new THREE.Mesh(new THREE.PlaneGeometry(10, 14), basic(0xf4f1ea, 2.6));
  place(side, KEY_DIR.clone());

  // warm lamp to the right, cool wall to the left
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(3, 32), basic(0xffd6a0, 6));
  place(lamp, new THREE.Vector3(-0.85, 0.2, 0.5));
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), basic(0xc9d4e2, 0.6));
  place(wall, new THREE.Vector3(-1, 0, -0.1));

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.0, 0.1, 300);
  pmrem.dispose();
  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return { texture: rt.texture };
}
