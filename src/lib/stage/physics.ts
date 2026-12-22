/**
 * A small rigid-body solver for the things a visitor can throw about: the
 * letters of a title, a loose cube of ice, a dropped record.
 *
 * Bodies are boxes. Their corners land on the platform, the floor and the
 * walls; a few balls inside them knock against each other and against the
 * upright posts that stand in for a sculpture. Contacts are impulses with
 * restitution and Coulomb friction, solved in small fixed steps, so the
 * motion is the same at any frame rate.
 *
 * A body's numbers live in the platform's own frame. While the platform is
 * travelling, what is on it feels that as an extra acceleration.
 *
 * Pure and framework-free (tested in tests/physics.test.mjs).
 */

/** an upright cylinder on the platform (a glass, a machine) that things bounce off */
export interface Post {
  x: number;
  z: number;
  r: number;
  /** its bottom and top */
  y0: number;
  y1: number;
}

export interface World {
  /** the platform's top is y = 0 out to this radius, and it is this thick */
  radius: number;
  thick: number;
  /** the room's floor (negative) */
  floor: number;
  /** acceleration of anything loose: gravity, and the platform's own motion */
  gx: number;
  gy: number;
  gz: number;
  /** nothing gets past these */
  left: number;
  right: number;
  back: number;
  front: number;
  top: number;
  posts: Post[];
}

export const GRAVITY = -7.4;

export function createWorld(o: Partial<World> = {}): World {
  return { radius: 1.8, thick: 0.17, floor: -0.24, gx: 0, gy: GRAVITY, gz: 0, left: -3, right: 3, back: -2, front: 2.6, top: 3.2, posts: [], ...o };
}

/** seconds per step, and the most steps one frame may take */
export const STEP = 1 / 240;
const MAX_STEPS = 14;
const RESTITUTION = 0.52;
const FRICTION = 0.55;
/** m/s and rad/s no body may exceed */
const V_MAX = 14;
const W_MAX = 30;

export class Rigid {
  px = 0;
  py = 0;
  pz = 0;
  qx = 0;
  qy = 0;
  qz = 0;
  qw = 1;
  vx = 0;
  vy = 0;
  vz = 0;
  wx = 0;
  wy = 0;
  wz = 0;
  /** rotation matrix, row by row (kept in step with the quaternion) */
  readonly R = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  readonly im: number;
  /** inverse inertia about the box's own axes */
  private readonly ix: number;
  private readonly iy: number;
  private readonly iz: number;
  /** the corners, x y z each, from the centre */
  readonly corners: Float64Array;
  /** balls inside the box, x y z r each */
  readonly balls: Float64Array;
  /** radius of a sphere round everything */
  readonly bound: number;
  readonly hx: number;
  readonly hy: number;
  readonly hz: number;
  /** speed of the hardest contact since it was last read (m/s) */
  impact = 0;
  /** seconds it has hardly moved */
  quiet = 0;
  touching = false;

  constructor(hx: number, hy: number, hz: number, mass = 1) {
    this.hx = hx;
    this.hy = hy;
    this.hz = hz;
    this.im = 1 / mass;
    // a little more than a box's own inertia: small things tumble too fast to follow otherwise
    const k = 3 / (mass * 1.35);
    this.ix = k / (hy * hy + hz * hz);
    this.iy = k / (hx * hx + hz * hz);
    this.iz = k / (hx * hx + hy * hy);
    const c: number[] = [];
    for (const x of [-hx, hx]) for (const y of [-hy, hy]) for (const z of [-hz, hz]) c.push(x, y, z);
    this.corners = new Float64Array(c);
    // balls as thick as the box, spread over its face
    const r = Math.min(hx, hy, hz) * 1.05;
    const nx = Math.max(1, Math.min(4, Math.round(hx / r)));
    const ny = Math.max(1, Math.min(4, Math.round(hy / r)));
    const b: number[] = [];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) b.push(nx > 1 ? (hx - r) * ((2 * i) / (nx - 1) - 1) : 0, ny > 1 ? (hy - r) * ((2 * j) / (ny - 1) - 1) : 0, 0, r);
    this.balls = new Float64Array(b);
    this.bound = Math.hypot(hx, hy, hz);
  }

  setPose(px: number, py: number, pz: number, qx: number, qy: number, qz: number, qw: number) {
    this.px = px;
    this.py = py;
    this.pz = pz;
    this.qx = qx;
    this.qy = qy;
    this.qz = qz;
    this.qw = qw;
    this.turned();
  }

  setVelocity(vx: number, vy: number, vz: number, wx = 0, wy = 0, wz = 0) {
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    this.wx = wx;
    this.wy = wy;
    this.wz = wz;
    this.quiet = 0;
  }

  /** normalise the quaternion and refresh the matrix */
  turned() {
    const l = Math.hypot(this.qx, this.qy, this.qz, this.qw) || 1;
    const x = (this.qx /= l);
    const y = (this.qy /= l);
    const z = (this.qz /= l);
    const w = (this.qw /= l);
    const R = this.R;
    R[0] = 1 - 2 * (y * y + z * z);
    R[1] = 2 * (x * y - z * w);
    R[2] = 2 * (x * z + y * w);
    R[3] = 2 * (x * y + z * w);
    R[4] = 1 - 2 * (x * x + z * z);
    R[5] = 2 * (y * z - x * w);
    R[6] = 2 * (x * z - y * w);
    R[7] = 2 * (y * z + x * w);
    R[8] = 1 - 2 * (x * x + y * y);
  }

  get speed() {
    return Math.hypot(this.vx, this.vy, this.vz);
  }

  get spin() {
    return Math.hypot(this.wx, this.wy, this.wz);
  }

  /** a push j at r from the centre (platform axes) */
  push(rx: number, ry: number, rz: number, jx: number, jy: number, jz: number) {
    this.vx += jx * this.im;
    this.vy += jy * this.im;
    this.vz += jz * this.im;
    this.turnBy(ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx);
  }

  /** a turning push */
  turnBy(tx: number, ty: number, tz: number) {
    const R = this.R;
    const a = (R[0] * tx + R[3] * ty + R[6] * tz) * this.ix;
    const b = (R[1] * tx + R[4] * ty + R[7] * tz) * this.iy;
    const c = (R[2] * tx + R[5] * ty + R[8] * tz) * this.iz;
    this.wx += R[0] * a + R[1] * b + R[2] * c;
    this.wy += R[3] * a + R[4] * b + R[5] * c;
    this.wz += R[6] * a + R[7] * b + R[8] * c;
  }

  /** how much a unit push along n at r changes the speed there (the inverse of its effective mass) */
  give(rx: number, ry: number, rz: number, nx: number, ny: number, nz: number) {
    const R = this.R;
    const tx = ry * nz - rz * ny;
    const ty = rz * nx - rx * nz;
    const tz = rx * ny - ry * nx;
    const a = R[0] * tx + R[3] * ty + R[6] * tz;
    const b = R[1] * tx + R[4] * ty + R[7] * tz;
    const c = R[2] * tx + R[5] * ty + R[8] * tz;
    return this.im + a * a * this.ix + b * b * this.iy + c * c * this.iz;
  }

  /** speed of the point at r along n */
  along(rx: number, ry: number, rz: number, nx: number, ny: number, nz: number) {
    return (
      (this.vx + this.wy * rz - this.wz * ry) * nx + (this.vy + this.wz * rx - this.wx * rz) * ny + (this.vz + this.wx * ry - this.wy * rx) * nz
    );
  }
}

/** one contact against something that doesn't move: n points away from it, `deep` is how far the body is in */
function against(b: Rigid, rx: number, ry: number, rz: number, nx: number, ny: number, nz: number, deep: number) {
  b.touching = true;
  const vn = b.along(rx, ry, rz, nx, ny, nz);
  if (vn < 0) {
    if (-vn > b.impact) b.impact = -vn;
    const jn = (-(1 + (vn < -0.55 ? RESTITUTION : 0)) * vn) / b.give(rx, ry, rz, nx, ny, nz);
    b.push(rx, ry, rz, nx * jn, ny * jn, nz * jn);
    // friction against what is left of the sliding
    const sx = b.vx + b.wy * rz - b.wz * ry;
    const sy = b.vy + b.wz * rx - b.wx * rz;
    const sz = b.vz + b.wx * ry - b.wy * rx;
    const s = sx * nx + sy * ny + sz * nz;
    let tx = sx - nx * s;
    let ty = sy - ny * s;
    let tz = sz - nz * s;
    const l = Math.hypot(tx, ty, tz);
    if (l > 1e-5) {
      tx /= l;
      ty /= l;
      tz /= l;
      const jt = -Math.min(FRICTION * jn, l / b.give(rx, ry, rz, tx, ty, tz));
      b.push(rx, ry, rz, tx * jt, ty * jt, tz * jt);
    }
  }
  const out = Math.max(0, deep - 0.0008) * 0.3;
  b.px += nx * out;
  b.py += ny * out;
  b.pz += nz * out;
}

function land(b: Rigid, w: World) {
  const { R, corners: c } = b;
  for (let i = 0; i < c.length; i += 3) {
    const rx = R[0] * c[i] + R[1] * c[i + 1] + R[2] * c[i + 2];
    const ry = R[3] * c[i] + R[4] * c[i + 1] + R[5] * c[i + 2];
    const rz = R[6] * c[i] + R[7] * c[i + 1] + R[8] * c[i + 2];
    const x = b.px + rx;
    const y = b.py + ry;
    const z = b.pz + rz;
    if (y < 0) {
      const d = Math.hypot(x, z);
      const inside = w.radius - d;
      if (inside > 0 && y > -w.thick - 0.1) {
        // over the edge by less than it is down: the rim pushes it outward rather than up
        if (inside < -y && d > 1e-6) against(b, rx, ry, rz, x / d, 0, z / d, inside);
        else against(b, rx, ry, rz, 0, 1, 0, -y);
      } else if (y < w.floor) against(b, rx, ry, rz, 0, 1, 0, w.floor - y);
    }
    if (x < w.left) against(b, rx, ry, rz, 1, 0, 0, w.left - x);
    else if (x > w.right) against(b, rx, ry, rz, -1, 0, 0, x - w.right);
    if (z < w.back) against(b, rx, ry, rz, 0, 0, 1, w.back - z);
    else if (z > w.front) against(b, rx, ry, rz, 0, 0, -1, z - w.front);
    if (y > w.top) against(b, rx, ry, rz, 0, -1, 0, y - w.top);
  }
  if (!w.posts.length) return;
  const s = b.balls;
  for (const p of w.posts) {
    if (Math.hypot(b.px - p.x, b.pz - p.z) > p.r + b.bound || b.py - b.bound > p.y1 || b.py + b.bound < p.y0) continue;
    for (let i = 0; i < s.length; i += 4) {
      const rx = R[0] * s[i] + R[1] * s[i + 1] + R[2] * s[i + 2];
      const ry = R[3] * s[i] + R[4] * s[i + 1] + R[5] * s[i + 2];
      const rz = R[6] * s[i] + R[7] * s[i + 1] + R[8] * s[i + 2];
      const r = s[i + 3];
      const dx = b.px + rx - p.x;
      const dz = b.pz + rz - p.z;
      const y = b.py + ry;
      const d = Math.hypot(dx, dz);
      const side = p.r + r - d;
      const above = p.y1 + r - y;
      if (side <= 0 || above <= 0 || y < p.y0 - r) continue;
      if (above < side) against(b, rx, ry - r, rz, 0, 1, 0, above);
      else if (d > 1e-6) against(b, rx - (dx / d) * r, ry, rz - (dz / d) * r, dx / d, 0, dz / d, side);
    }
  }
}

/** two bodies knock together; returns how hard (m/s), 0 when they don't touch */
export function knock(a: Rigid, b: Rigid): number {
  const D = Math.hypot(a.px - b.px, a.py - b.py, a.pz - b.pz);
  if (D > a.bound + b.bound) return 0;
  let hard = 0;
  const A = a.R;
  const B = b.R;
  for (let i = 0; i < a.balls.length; i += 4) {
    const ax = A[0] * a.balls[i] + A[1] * a.balls[i + 1] + A[2] * a.balls[i + 2];
    const ay = A[3] * a.balls[i] + A[4] * a.balls[i + 1] + A[5] * a.balls[i + 2];
    const az = A[6] * a.balls[i] + A[7] * a.balls[i + 1] + A[8] * a.balls[i + 2];
    const ra = a.balls[i + 3];
    for (let j = 0; j < b.balls.length; j += 4) {
      const bx = B[0] * b.balls[j] + B[1] * b.balls[j + 1] + B[2] * b.balls[j + 2];
      const by = B[3] * b.balls[j] + B[4] * b.balls[j + 1] + B[5] * b.balls[j + 2];
      const bz = B[6] * b.balls[j] + B[7] * b.balls[j + 1] + B[8] * b.balls[j + 2];
      const rb = b.balls[j + 3];
      let nx = a.px + ax - b.px - bx;
      let ny = a.py + ay - b.py - by;
      let nz = a.pz + az - b.pz - bz;
      const d = Math.hypot(nx, ny, nz);
      const deep = ra + rb - d;
      if (deep <= 0 || d < 1e-6) continue;
      nx /= d;
      ny /= d;
      nz /= d;
      const r1x = ax - nx * ra;
      const r1y = ay - ny * ra;
      const r1z = az - nz * ra;
      const r2x = bx + nx * rb;
      const r2y = by + ny * rb;
      const r2z = bz + nz * rb;
      const vn = a.along(r1x, r1y, r1z, nx, ny, nz) - b.along(r2x, r2y, r2z, nx, ny, nz);
      if (vn < 0) {
        hard = Math.max(hard, -vn);
        const jn = (-(1 + (vn < -0.4 ? 0.3 : 0)) * vn) / (a.give(r1x, r1y, r1z, nx, ny, nz) + b.give(r2x, r2y, r2z, nx, ny, nz));
        a.push(r1x, r1y, r1z, nx * jn, ny * jn, nz * jn);
        b.push(r2x, r2y, r2z, -nx * jn, -ny * jn, -nz * jn);
      }
      const out = Math.max(0, deep - 0.001) * 0.16;
      const k = a.im + b.im;
      a.px += (nx * out * a.im) / k;
      a.py += (ny * out * a.im) / k;
      a.pz += (nz * out * a.im) / k;
      b.px -= (nx * out * b.im) / k;
      b.py -= (ny * out * b.im) / k;
      b.pz -= (nz * out * b.im) / k;
      hard = Math.max(hard, 1e-6);
    }
  }
  if (hard > 0.05) {
    a.quiet = b.quiet = 0;
    if (hard > a.impact) a.impact = hard;
    if (hard > b.impact) b.impact = hard;
  }
  return hard;
}

/** held by a point of itself (l, its own axes): that point is drawn toward t, and the rest hangs from it */
export function haul(b: Rigid, lx: number, ly: number, lz: number, tx: number, ty: number, tz: number, grip = 0.34) {
  const R = b.R;
  const rx = R[0] * lx + R[1] * ly + R[2] * lz;
  const ry = R[3] * lx + R[4] * ly + R[5] * lz;
  const rz = R[6] * lx + R[7] * ly + R[8] * lz;
  let dx = (tx - b.px - rx) * 26;
  let dy = (ty - b.py - ry) * 26;
  let dz = (tz - b.pz - rz) * 26;
  const d = Math.hypot(dx, dy, dz);
  if (d > V_MAX) {
    dx *= V_MAX / d;
    dy *= V_MAX / d;
    dz *= V_MAX / d;
  }
  const ex = dx - (b.vx + b.wy * rz - b.wz * ry);
  const ey = dy - (b.vy + b.wz * rx - b.wx * rz);
  const ez = dz - (b.vz + b.wx * ry - b.wy * rx);
  const e = Math.hypot(ex, ey, ez);
  if (e > 1e-6) {
    const j = (e * grip) / b.give(rx, ry, rz, ex / e, ey / e, ez / e);
    b.push(rx, ry, rz, (ex / e) * j, (ey / e) * j, (ez / e) * j);
  }
  const damp = Math.exp(-STEP * 5);
  b.wx *= damp;
  b.wy *= damp;
  b.wz *= damp;
  b.quiet = 0;
}

/** one fixed step for one loose body: fall, turn, land */
export function fall(b: Rigid, w: World, h = STEP) {
  b.vx += w.gx * h;
  b.vy += w.gy * h;
  b.vz += w.gz * h;
  const v = b.speed;
  if (v > V_MAX) {
    b.vx *= V_MAX / v;
    b.vy *= V_MAX / v;
    b.vz *= V_MAX / v;
  }
  const s = b.spin;
  if (s > W_MAX) {
    b.wx *= W_MAX / s;
    b.wy *= W_MAX / s;
    b.wz *= W_MAX / s;
  }
  b.px += b.vx * h;
  b.py += b.vy * h;
  b.pz += b.vz * h;
  const { wx, wy, wz, qx, qy, qz, qw } = b;
  b.qx += 0.5 * h * (wx * qw + wy * qz - wz * qy);
  b.qy += 0.5 * h * (wy * qw + wz * qx - wx * qz);
  b.qz += 0.5 * h * (wz * qw + wx * qy - wy * qx);
  b.qw += 0.5 * h * (-wx * qx - wy * qy - wz * qz);
  b.turned();
  b.touching = false;
  land(b, w);
  const air = Math.exp(-h * (b.touching ? 2.6 : 0.35));
  b.wx *= air;
  b.wy *= air;
  b.wz *= air;
  if (b.touching && b.speed < 0.09 && b.spin < 0.7) b.quiet += h;
  else b.quiet = 0;
}

/** whether a body's numbers can still be trusted (it is somewhere in the room) */
export function sane(b: Rigid) {
  const s = b.px + b.py + b.pz + b.qx + b.qy + b.qz + b.qw + b.vx + b.vy + b.vz + b.wx + b.wy + b.wz;
  return Number.isFinite(s) && Math.abs(b.px) < 8 && Math.abs(b.py) < 8 && Math.abs(b.pz) < 8;
}

/** splits frames into fixed steps, carrying the remainder over */
export class Steps {
  private left = 0;
  take(dt: number) {
    this.left += dt;
    let n = Math.floor(this.left / STEP);
    this.left -= n * STEP;
    if (n > MAX_STEPS) {
      n = MAX_STEPS;
      this.left = 0;
    }
    return n;
  }
}
