// The white version has no desk: the book floats square to the camera on a
// plain white page. What is left of the desk is the soft shadow under the
// book, drawn as a rounded-rectangle distance field so it keeps the same
// softness whatever the book's footprint (closed, open, turned).
//
// Returned: group (moves with the book), off (shifts the shadow down and to
// the right, away from the light, in screen space), spin (turns with the
// book), shadow (the quad; scaled every frame), top and props (kept as empty
// objects so the pose code that positions them needs no special case).

import * as THREE from 'three';

const PAD = 7; // cm of quad beyond the footprint, enough for the widest falloff

export function makeDesk() {
  const group = new THREE.Group();
  const top = new THREE.Object3D(); top.visible = false;
  const off = new THREE.Group();
  const spin = new THREE.Group();
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    uniforms: { uHalf: { value: new THREE.Vector2(4.4, 6.2) }, uSoft: { value: 1 }, uOpacity: { value: 1 }, uSize: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `uniform vec2 uHalf; uniform vec2 uSize; uniform float uSoft; uniform float uOpacity; varying vec2 vUv;
      void main() {
        vec2 p = ( vUv - 0.5 ) * uSize;                       // cm from the footprint's centre
        float r = 0.3;
        vec2 q = abs( p ) - ( uHalf - r );
        float d = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - r; // distance outside the rounded rectangle
        float x = max( d, 0.0 );
        // a tight line where the paper meets the page, a short soft shadow
        // and a long faint one: together a book lying on white paper
        float a = 0.17 * exp( -x / ( 0.12 * uSoft ) ) + 0.12 * exp( -x / ( 0.7 * uSoft ) ) + 0.085 * exp( -x / ( 2.2 * uSoft ) );
        vec2 e = ( 0.5 - abs( vUv - 0.5 ) ) * uSize;            // fade to nothing before the quad's border
        a *= smoothstep( 0.0, 2.5, min( e.x, e.y ) );
        gl_FragColor = vec4( 0.0, 0.0, 0.0, a * uOpacity );
      }`,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  shadow.renderOrder = 1;
  spin.add(shadow); off.add(spin); group.add(off);
  const props = new THREE.Group(); props.visible = false; group.add(props);
  // footprint in cm, softness (1 = resting on the page, more while it lands), opacity
  const setShadow = (w, h, soft, opacity) => {
    shadow.scale.set(w + 2 * PAD, h + 2 * PAD, 1);
    material.uniforms.uSize.value.set(w + 2 * PAD, h + 2 * PAD);
    material.uniforms.uHalf.value.set(w / 2, h / 2);
    material.uniforms.uSoft.value = soft; material.uniforms.uOpacity.value = opacity;
  };
  return { group, top, off, spin, shadow, props, setShadow };
}
