import * as THREE from 'three';
import { ENV_GLSL, envUniforms } from '../shared';
import { GRAIN_GLSL, grainUniforms } from '../stipple/ink';

/**
 * What is poured into a latte, seen from above: a rosetta. The picture is as
 * wide as the cup and its lower edge is where one drinks from. And what rises
 * from it: hardly anything, a few dots that lose their way.
 */

type Pen = CanvasRenderingContext2D;

const FOAM = '#F6E9D4';
const CREMA = ['#A8703F', '#8A552B', '#6E3F1E'];

/** 512 × 512 */
export function drawLatte(g: Pen) {
  const [mx, my] = [256, 256];
  const crema = g.createRadialGradient(mx, my, 30, mx, my, 256);
  crema.addColorStop(0, CREMA[1]);
  crema.addColorStop(0.72, CREMA[1]);
  crema.addColorStop(0.9, CREMA[2]);
  crema.addColorStop(0.975, CREMA[0]);
  crema.addColorStop(1, '#C08A55');
  g.fillStyle = crema;
  g.fillRect(0, 0, 512, 512);

  // where the milk went in the crema is lighter
  const pool = g.createRadialGradient(mx, my + 10, 40, mx, my + 10, 190);
  pool.addColorStop(0, 'rgba(190,136,86,0.75)');
  pool.addColorStop(0.7, 'rgba(176,122,74,0.4)');
  pool.addColorStop(1, 'rgba(160,108,62,0)');
  g.fillStyle = pool;
  g.fillRect(0, 0, 512, 512);

  g.fillStyle = FOAM;
  // the leaves: each pair a little higher, the widest just under the middle
  const pairs = 7;
  for (let i = 0; i < pairs; i++) {
    const u = i / (pairs - 1);
    const y = 404 - 218 * u;
    const w = 46 + 116 * Math.pow(Math.sin(Math.PI * (0.2 + 0.68 * (1 - u))), 0.9);
    const rise = 58 + 18 * (1 - u);
    const thick = 25 - 5 * u;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(mx - s * 3, y + thick * 0.62);
      g.bezierCurveTo(mx + s * w * 0.55, y + thick * 0.5, mx + s * w * 0.98, y - rise * 0.34, mx + s * w, y - rise);
      g.bezierCurveTo(mx + s * w * 0.8, y - rise * 0.62, mx + s * w * 0.42, y - thick * 0.62, mx - s * 3, y - thick * 0.5);
      g.closePath();
      g.fill();
    }
  }
  // the heart it ends in, and the line that was drawn through it all
  g.beginPath();
  g.moveTo(mx, 206);
  g.bezierCurveTo(mx - 20, 186, mx - 56, 160, mx - 50, 122);
  g.bezierCurveTo(mx - 45, 92, mx - 12, 90, mx, 114);
  g.bezierCurveTo(mx + 12, 90, mx + 45, 92, mx + 50, 122);
  g.bezierCurveTo(mx + 56, 160, mx + 20, 186, mx, 206);
  g.fill();
  g.strokeStyle = 'rgba(150,98,54,0.55)';
  g.lineWidth = 3.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(mx, 118);
  g.bezierCurveTo(mx + 2, 220, mx - 3, 330, mx, 438);
  g.stroke();

  // a few bubbles at the edge
  g.fillStyle = 'rgba(246,233,212,0.65)';
  for (const [a, r, s] of [[0.5, 236, 3.4], [0.56, 238, 2.2], [0.47, 230, 1.9], [2.6, 235, 2.8], [2.66, 239, 1.8], [4.4, 236, 2.4]]) {
    g.beginPath();
    g.arc(mx + r * Math.cos(a), my + r * Math.sin(a), s, 0, Math.PI * 2);
    g.fill();
  }
}

/** two thin wisps over the cup, always as broad to whoever looks at them; `much`: how much of it there is */
export function createSteam(wide = 0.34, high = 0.5, much = 1) {
  const material = new THREE.ShaderMaterial({
    name: 'stage:steam',
    transparent: true,
    depthWrite: false,
    uniforms: { ...envUniforms(), ...grainUniforms(), uTime: { value: 0 }, uUnit: { value: 1 }, uAppear: { value: 1 } },
    vertexShader: /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xy;
  vec4 mv = modelViewMatrix * vec4(0.0, position.y, 0.0, 1.0);
  mv.x += position.x * length(modelViewMatrix[0].xyz);
  gl_Position = projectionMatrix * mv;
}
`,
    fragmentShader: /* glsl */ `
${ENV_GLSL}
${GRAIN_GLSL}
uniform float uTime;
uniform float uAppear;
varying vec2 vAt;
float wisp(float side, float pace, float lean) {
  float h = vAt.y / ${high.toFixed(2)};
  float way = side + (0.012 + 0.05 * h) * sin(h * 6.5 - uTime * pace + side * 60.0) + lean * h * h;
  float d = (vAt.x - way) / (0.008 + 0.03 * h);
  return exp(-d * d) * smoothstep(0.02, 0.24, h) * (1.0 - smoothstep(0.3, 1.0, h));
}
void main() {
  float there = 0.62 * wisp(-0.03, 0.62, 0.03) + 0.5 * wisp(0.04, 0.47, -0.02);
  // (much finer dots than what stands there is drawn with, and they rise with it)
  float a = ${(0.62 * much).toFixed(3)} * inked(there, vec3(vAt.x, vAt.y - uTime * 0.03, 0.0) * 2.6) * uAppear;
  if (a < 0.004) discard;
  float th = envAt(gl_FragCoord.xy);
  gl_FragColor = vec4(mix(vec3(0.5, 0.53, 0.51), vec3(0.6, 0.63, 0.61), th), a);
  #include <colorspace_fragment>
}
`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high).translate(0, high / 2, 0), material);
  mesh.name = 'steam';
  return mesh;
}
