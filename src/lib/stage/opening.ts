import * as THREE from 'three';
import { PLATE } from './platform';
import { TECH_ACTIVE } from './palette';
import { Kit } from './scenes/kit';
import { Arm } from './scenes/arm';
import { clamp01, inOut, lerp, smooth, win } from './scenes/motion';
import { DOME, WHEN, lifted } from './opening.times.ts';
import type { SceneContext } from './scenes/types';

/**
 * What the opening adds to the picture: a silver dome over the homepage's
 * dessert, its shadow, and the hand that takes it away. Everything else is the
 * site itself: the same plate in the same room, only with the lights up
 * (stage.ts). So there is nothing to cut to when the dome has gone.
 *
 * The dome is spun silver. It mirrors a studio that isn't there: the plate it
 * stands on and the floor round that (worked out ray by ray, so their edge
 * bends over it as it should), a white sweep behind it, one large soft light
 * high on the left, a slim one on the right, and the dark behind the camera.
 *
 * Everything here is a function of one time, t (s; opening.times.ts).
 */

const VERT = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying float vS;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.0);
  vP = at.xyz;
  vN = mat3(modelMatrix) * normal;
  vS = uv.y;
  gl_Position = projectionMatrix * viewMatrix * at;
}
`;

const FRAG = /* glsl */ `
uniform float uUp;
uniform float uHand;
uniform vec3 uTint;
uniform float uTinted;
varying vec3 vP;
varying vec3 vN;
varying float vS;

float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float grit(float x) { float i = floor(x); return mix(hash(i), hash(i + 1.0), smoothstep(0.0, 1.0, x - i)); }

/** one light: a sheet with soft edges, facing the middle; half its size and how soft (in tangents) */
float sheet(vec3 r, vec3 l, vec3 u, vec2 size, vec2 soft) {
  float a = dot(r, l);
  if (a < 0.05) return 0.0;
  vec2 q = abs(vec2(dot(r, u), dot(r, cross(l, u))) / a);
  vec2 e = 1.0 - smoothstep(size - soft, size + soft, q);
  return e.x * e.y;
}

/** how bright what a polished thing at p sees along r is */
float studio(vec3 p, vec3 r) {
  // below: the white plate, darker where the dome stands on it, and the floor round it
  float t = max(p.y, 0.004) / max(-r.y, 0.03);
  float d = length(p.xz + r.xz * t);
  float blur = 0.015 + 0.075 * t;
  float plate = 1.0 - smoothstep(${PLATE.radius.toFixed(2)} - blur, ${PLATE.radius.toFixed(2)} + blur, d);
  float foot = exp(-max(d - ${DOME.r.toFixed(2)}, 0.0) / 0.075) * (1.0 - smoothstep(0.0, 0.3, uUp));
  float down = mix(0.6, 0.95 - 0.52 * foot, plate);
  // (under the knob there is no plate, but the top of the dome)
  down = mix(down, 0.5, smoothstep(${DOME.h.toFixed(2)}, ${(DOME.h + 0.03).toFixed(2)}, p.y - uUp));
  // round it: white behind, dark where the camera stands
  float front = smoothstep(-0.55, 0.92, r.z);
  float up = clamp(r.y, 0.0, 1.0);
  float wall = mix(0.78, 0.2, front) + 0.3 * smoothstep(0.02, 0.85, up);
  // black card round the back: without it white silver has no edge on a white ground
  float back = acos(clamp(-r.z, -1.0, 1.0));
  wall *= 1.0 - 0.72 * smoothstep(0.1, 0.3, back) * (1.0 - smoothstep(0.46, 1.02, back));
  float e = mix(down, wall, smoothstep(-0.05, 0.07, r.y));
  // the lights
  float box = sheet(r, normalize(vec3(-0.74, 0.6, 0.4)), normalize(vec3(0.48, 0.0, 0.88)), vec2(0.34, 0.56), vec2(0.2, 0.3));
  e = mix(e, 0.98 + 0.1 * box, box);
  e = mix(e, 0.95, 0.85 * sheet(r, normalize(vec3(0.93, 0.3, 0.2)), normalize(vec3(-0.21, 0.0, 0.98)), vec2(0.075, 0.8), vec2(0.06, 0.4)));
  return e;
}

void main() {
  vec3 v = normalize(cameraPosition - vP);
  vec3 n = normalize(vN);
  float in_ = gl_FrontFacing ? 0.0 : 1.0;
  if (in_ > 0.5) n = -n;
  // turned on a lathe: rings finer than the eye sees, which smear every light across them
  float fine = vS * 420.0;
  float w = fwidth(fine);
  float ring = (grit(fine) - 0.5) * (1.0 - smoothstep(0.35, 1.0, w)) + 0.6 * (grit(vS * 61.0) - 0.5) * (1.0 - smoothstep(0.35, 1.0, w * 0.15));
  vec3 along = normalize(vec3(-n.z, 0.0, n.x) + vec3(1e-4, 0.0, 0.0));
  vec3 over = cross(n, along);
  // the smear: what it mirrors a little above and below as well
  float e = 0.0;
  e += 0.4 * studio(vP, reflect(-v, normalize(n + over * ring * 0.05)));
  e += 0.3 * studio(vP, reflect(-v, normalize(n + over * 0.055)));
  e += 0.3 * studio(vP, reflect(-v, normalize(n - over * 0.055)));
  vec3 h = normalize(normalize(vec3(-0.5, 0.74, 0.62)) + v);
  float streak = exp(-pow(dot(along, h) / 0.17, 2.0)) * pow(max(dot(n, h), 0.0), 3.0);
  e += 0.2 * streak;
  e += ring * 0.035;
  // an edge narrower than a few pixels can't mirror anything: it is one even line
  e = mix(e, 0.5, smoothstep(0.12, 0.5, length(fwidth(vN))));
  // the hand over it takes a little light from the knob and what is round it
  float r = length(vP.xz);
  e *= 1.0 - 0.3 * uHand * exp(-r * r / 0.07) * smoothstep(0.0, 0.5, n.y);
  // inside it is dark, more the deeper
  e *= mix(1.0, 0.34 + 0.4 * exp(-(vP.y - uUp) / 0.45), in_);
  float turned = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  e = clamp(e, 0.0, 1.1);
  // from its darkest to where it is only light: hardly any colour of its own
  vec3 col = mix(vec3(0.115, 0.13, 0.122), vec3(0.965, 0.97, 0.955), smoothstep(-0.12, 1.06, e));
  col = mix(col, uTint * (0.42 + 0.85 * e), uTinted);
  col += turned * turned * turned * turned * 0.05;
  gl_FragColor = vec4(pow(col, vec3(2.2)), 1.0);
  #include <colorspace_fragment>
}
`;

/** its shadow: a close dark line where it stands, and a wide soft one that goes away from the light as it rises */
const SHADE = /* glsl */ `
uniform float uUp;
varying vec2 vAt;
float n2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float r = length(vAt);
  if (r > ${(PLATE.radius - 0.02).toFixed(3)}) discard;
  const float R = ${DOME.r.toFixed(3)};
  float soft = 0.16 + 0.42 * uUp;
  float d = length(vAt - vec2(0.075, -0.03) - vec2(0.3, -0.08) * uUp);
  float a = 0.4 * (1.0 - smoothstep(R - soft, R + soft, d)) / (1.0 + 2.2 * uUp * uUp);
  a += 0.42 * exp(-max(r - R, 0.0) / 0.03) * (1.0 - smoothstep(0.0, 0.16, uUp));
  a *= 1.0 - smoothstep(${(PLATE.radius - 0.16).toFixed(3)}, ${(PLATE.radius - 0.02).toFixed(3)}, r);
  // (without this, eight bits show rings)
  gl_FragColor = vec4(vec3(0.022, 0.026, 0.024), a + (n2(gl_FragCoord.xy) - 0.5) / 180.0 * step(0.004, a));
  #include <colorspace_fragment>
}
`;

/** half the way between the hand's fingers: open, and round the knob */
const OPEN = 0.186;
const SHUT = 0.107;
/** from its wrist to the middle between them, and to the end of its forearm (build_arm.py) */
const REACH = 0.29;
const FORE = 0.305;

/** a shape turned round its axis: [radius, height] from the top down; `s`: how far along it each point is (m), for the marks of the lathe */
function turned(points: [number, number][], seg = 200) {
  const geo = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)).reverse(), seg);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const long = [0];
  const back = [...points].reverse();
  for (let i = 1; i < back.length; i++) long.push(long[i - 1] + Math.hypot(back[i][0] - back[i - 1][0], back[i][1] - back[i - 1][1]));
  for (let i = 0; i < uv.count; i++) uv.setY(i, long[i % back.length]);
  return geo;
}
/** part of a circle in the profile, from one angle to another (degrees; 0: outward, 90: up) */
const arc = (r: number, y: number, a: number, b: number, from: number, to: number, n = 10): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const w = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [r + a * Math.cos(w), y + b * Math.sin(w)];
  });

export class Opening {
  /** stands in the middle of the plate */
  readonly group = new THREE.Group();
  /** the hand is there as well */
  armed = false;
  private readonly dome = new THREE.Group();
  private readonly grip = new THREE.Group();
  private readonly own: (THREE.Material | THREE.BufferGeometry)[] = [];
  private readonly up = { value: 0 };
  private readonly near = { value: 0 };
  private arm: Arm | null = null;
  private kit: Kit | null = null;
  private alive = true;

  constructor(private readonly ctx: SceneContext) {
    this.group.name = 'opening';
    const metal = (tint?: string) => {
      const m = new THREE.ShaderMaterial({
        name: 'stage:silver',
        side: THREE.DoubleSide,
        uniforms: { uUp: this.up, uHand: this.near, uTint: { value: new THREE.Color(tint ?? '#ffffff').convertLinearToSRGB() }, uTinted: { value: tint ? 1 : 0 } },
        vertexShader: VERT,
        fragmentShader: FRAG,
      });
      this.own.push(m);
      return m;
    };
    const silver = metal();
    const enamel = metal(TECH_ACTIVE);
    const add = (points: [number, number][], mat: THREE.Material = silver, seg?: number) => {
      const geo = turned(points, seg);
      this.own.push(geo);
      this.dome.add(new THREE.Mesh(geo, mat));
    };
    const { r: R, h: H, knob: K } = DOME;
    const on = (r: number) => H * Math.sqrt(1 - (r / R) ** 2);
    // the dome: one curve from under its knob to the band above its foot
    const LOW = 0.094;
    const steps = 72;
    const last = Math.acos(LOW / H);
    add(Array.from({ length: steps + 1 }, (_, i) => { const a = (last * i) / steps; return [R * Math.sin(a), H * Math.cos(a)] as [number, number]; }));
    // its foot: a flat band laid round it, and an edge that is rolled outward
    add([[R - 0.0025, LOW], ...arc(R + 0.0035, LOW - 0.007, 0.007, 0.007, 90, 0, 8), [R + 0.0105, 0.05]]);
    add([[R + 0.0105, 0.05], ...arc(R + 0.012, 0.025, 0.026, 0.025, 93, -90, 24), [R - 0.022, 0]]);
    // the knob: a low foot, a thin ring of enamel, a neck, and a flattened ball
    const y = on(0.17);
    add([[0, y + 0.0225], [0.158, y + 0.0225], ...arc(0.158, y + 0.0105, 0.012, 0.012, 90, 0, 6), [0.17, y - 0.004]], silver, 120);
    add([[0.106, y + 0.0355], ...arc(0.106, y + 0.0315, 0.004, 0.004, 90, 0, 4), [0.11, y + 0.0222]], enamel, 96);
    add([[0.106, y + 0.0355], [0.064, y + 0.0355], [0.046, y + 0.0385], [0.036, y + 0.047], [0.032, K - 0.09], [0.034, K - 0.078]].reverse() as [number, number][], silver, 96);
    add([...arc(0, K, 0.104, 0.083, 90, -76, 36), [0.02, K - 0.0815]], silver, 120);
    const shade = new THREE.Mesh(
      new THREE.PlaneGeometry(PLATE.radius * 2, PLATE.radius * 2),
      new THREE.ShaderMaterial({
        name: 'stage:shade',
        uniforms: { uUp: this.up },
        vertexShader: 'varying vec2 vAt; void main() { vAt = vec2(position.x, -position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: SHADE,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -3,
      }),
    );
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = 0.001;
    shade.renderOrder = 2;
    this.own.push(shade.geometry, shade.material);
    this.grip.visible = false;
    this.group.add(shade, this.dome, this.grip);
  }

  /** the hand is the homepage arm's own, on a rod that comes from above */
  async hand() {
    let arm!: Arm;
    const kit = await Kit.load(this.ctx, 'arm', {}, (k) => (arm = new Arm(k)));
    if (!this.alive) return kit.dispose();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0335, 0.0335, 6, 48, 1, true));
    rod.position.y = -3.02;
    kit.dress(rod, 'silver');
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0405, 0.0405, 0.045, 48));
    collar.position.y = -0.03;
    kit.dress(collar, 'slate');
    const fore = kit.get('j4');
    fore.removeFromParent();
    fore.position.set(0, REACH + FORE, 0);
    fore.rotation.x = Math.PI;
    fore.add(rod, collar);
    kit.root.clear();
    kit.root.add(fore);
    this.grip.add(kit.root);
    this.ctx.prepare(this.grip);
    this.kit = kit;
    this.arm = arm;
    this.own.push(rod.geometry, collar.geometry);
    this.armed = true;
  }

  /** everything as it is at this moment; `high`: where the upper edge of the window is over the middle of the plate (m) */
  at(t: number, high: number) {
    const up = lifted(t, high + 0.12);
    this.up.value = up;
    this.dome.position.y = up;
    // it comes free on one side first
    this.dome.rotation.z = 0.011 * Math.sin(Math.PI * win(t, WHEN.lifts, WHEN.lifts + 0.42));
    this.dome.visible = t < WHEN.gone;
    this.group.children[0].visible = t < WHEN.gone + 0.2;
    const { arm, grip } = this;
    grip.visible = !!arm && t > WHEN.comes && t < WHEN.gone;
    if (!arm || !grip.visible) return;
    // down to the knob, slower and slower; its fingers close when it is there
    const a = win(t, WHEN.comes, WHEN.holds - 0.1);
    const away = Math.max(0.6, high + 0.34 - DOME.knob - REACH) * Math.pow(1 - a, 2.4);
    grip.position.set(0, DOME.knob + up + away, 0);
    grip.position.applyAxisAngle(AXIS, this.dome.rotation.z);
    grip.rotation.z = this.dome.rotation.z;
    const shut = inOut(win(t, WHEN.holds - 0.15, WHEN.holds));
    arm.set(ZERO, lerp(OPEN, SHUT, shut));
    arm.lamp.uniforms.uOn.value = smooth(win(t, WHEN.holds - 0.04, WHEN.holds + 0.08));
    this.near.value = clamp01(1 - away / 0.5);
  }

  dispose() {
    this.alive = false;
    this.group.removeFromParent();
    this.kit?.dispose();
    for (const x of this.own) x.dispose();
  }
}

const AXIS = new THREE.Vector3(0, 0, 1);
const ZERO: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
