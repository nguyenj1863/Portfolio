import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ARM, BACK, BEGUN, DISH, PINCH, PRINTER, RELAXED, REST, SEAL, SIZE, START, WHEN, armAt, berryAt, between, hang, holding, paperAt, pose } from '../src/lib/stage/scenes/contact.offer.ts';
import { FLAT, PH, PW, Strip } from '../src/lib/stage/scenes/contact.strip.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const grasp = () => ({ at: V(), way: V(), side: V() });
const calm = { out: REST, offer: 0, lean: 0, tip: 1.7, twist: 0 };

/** the paper as it hangs like this */
const paper = (h) => {
  const s = new Strip();
  s.bend(hang({ ...calm, ...h }, { ...FLAT }));
  return s;
};
const NOMINAL = paper({});

/** everything the arm does: how far it has come, how far its hand is drawn back, and the paper meanwhile */
function* moments() {
  const N = 40;
  // it comes, while the last lines are printed
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const t = WHEN.goes + (WHEN.there - WHEN.goes) * u;
    const printed = Math.min(1, Math.max(0, (t - WHEN.prints) / (WHEN.printed - WHEN.prints)));
    yield { name: `on its way ${u.toFixed(2)}`, go: u * u * u * (10 - 15 * u + 6 * u * u), back: BACK, s: paper({ out: REST * (BEGUN + (1 - BEGUN) * printed) }) };
  }
  for (let i = 0; i <= 10; i++) yield { name: `takes it ${i / 10}`, go: 1, back: BACK * (1 - i / 10), s: paper({}) };
  // it holds it out, also further, and while somebody pulls at it
  for (const offer of [0.25, 0.5, 0.75, 1, 1.15, 1.32]) for (const lean of [-0.05, 0, 0.05]) for (const twist of [-0.2, 0, 0.2]) yield { name: `offers ${offer} ${lean} ${twist}`, go: 1, back: 0, s: paper({ offer, lean, twist }), apart: true };
  // and waits for it to come back
  for (let i = 0; i <= 10; i++) yield { name: `lets go ${i / 10}`, go: 1, back: (BACK * i) / 10, s: paper({ offer: 1 - i / 10 }) };
}

/** its joints and where everything of it is then */
function* poses() {
  let q = [...START];
  for (const m of moments()) {
    const g = between(RELAXED, holding(m.s, m.back, grasp()), m.go, grasp(), 0.05);
    const out = [...q];
    const short = pose(g, q, out);
    const [wrist, elbow, at] = [V(), V(), grasp()];
    armAt(out, at, wrist, elbow);
    yield { ...m, q: out, was: q, short, wrist, elbow, hand: at, want: g };
    q = out;
  }
}

const along = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n));
/** how far a point is from the printer's box (less than nothing: inside) */
const TURN = new THREE.Matrix4().compose(PRINTER.at, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, PRINTER.yaw, 0)), V(1, 1, 1)).invert();
function toPrinter(p) {
  const q = p.clone().applyMatrix4(TURN);
  const d = [Math.abs(q.x) - PRINTER.w / 2, q.y - PRINTER.h, Math.abs(q.z) - PRINTER.d / 2];
  return Math.hypot(...d.map((x) => Math.max(0, x))) + Math.min(0, Math.max(...d));
}
/** and from the ramekin */
const toDish = (p) => {
  const d = [Math.hypot(p.x - DISH.x, p.z - DISH.z) - 0.66 * SIZE, p.y - 0.6 * SIZE];
  return Math.hypot(...d.map((x) => Math.max(0, x))) + Math.min(0, Math.max(...d));
};

test('the arm can always reach, and turns no joint in jumps', () => {
  // (the ways to pull at it don't follow each other)
  let last = null;
  for (const m of poses()) {
    assert.equal(m.short, 0, `${m.name}: ${m.short.toFixed(3)} m short`);
    assert.ok(m.hand.at.distanceTo(m.want.at) < 1e-6, m.name);
    if (last && !m.apart && !last.apart) for (let i = 0; i < 6; i++) assert.ok(Math.abs(m.q[i] - m.was[i]) < 0.3, `${m.name}: joint ${i + 1} turns ${(m.q[i] - m.was[i]).toFixed(2)}`);
    last = m;
  }
});

test('its fingers have the corner of the paper between them, beside the name', () => {
  // the name begins 48 of 400 across, and stands 36 to 68 of 580 down
  assert.ok(PINCH.x > -PW / 2 + 0.01 && PINCH.x + 0.02 < -PW / 2 + (48 / 400) * PW + 0.004);
  assert.ok(PINCH.up < PH / 2 - 0.02 && PINCH.up > PH / 2 - 0.1);
  for (const m of poses()) {
    if (m.back || m.go < 1) continue;
    const at = paperAt(m.s, PINCH.x, PINCH.up, V());
    const pads = m.hand.at.clone().addScaledVector(m.hand.way, 0.05);
    assert.ok(pads.distanceTo(at) < 1e-6, m.name);
    // one before it and one behind: they are apart along the way the paper faces
    const right = paperAt(m.s, PINCH.x + 0.02, PINCH.up, V()).sub(at).normalize();
    const down = paperAt(m.s, PINCH.x, PINCH.up - 0.02, V()).sub(at).normalize();
    assert.ok(Math.abs(m.hand.side.dot(right)) < 0.05 && Math.abs(m.hand.side.dot(down)) < 0.05, m.name);
    assert.ok(m.hand.side.z > 0.7, `${m.name}: the paper looks at the visitor`);
  }
});

test('nothing of the arm touches the printer, the dessert or the rest of the paper', () => {
  for (const m of poses()) {
    const shoulder = ARM.clone().add(V(0, 0.34, 0));
    const tips = m.hand.at.clone().addScaledVector(m.hand.way, 0.05);
    const links = [
      ['the upper link', along(shoulder, m.elbow, 14), 0.115],
      ['the forearm', along(m.elbow, m.wrist, 14), 0.055],
      ['the hand', along(m.wrist, tips, 10), 0.03],
    ];
    for (const [name, points, r] of links)
      for (const p of points) {
        assert.ok(toPrinter(p) > r, `${m.name}: ${name} and the printer, ${(toPrinter(p) - r).toFixed(3)}`);
        assert.ok(toDish(p) > r, `${m.name}: ${name} and the ramekin`);
        assert.ok(p.y < 1.34, `${m.name}: ${name} is too high`);
      }
    // (the hand is where it has the paper; the arm behind it isn't)
    for (let i = 0; i <= 12; i++)
      for (let j = 6; j <= 24; j++) {
        const p = paperAt(m.s, (i / 12 - 0.5) * PW, (j / 24 - 0.5) * PH, V());
        for (const [name, points, r] of links.slice(0, 2)) for (const q of points) assert.ok(q.distanceTo(p) > r, `${m.name}: ${name} and the paper`);
      }
  }
});

test('held out, the receipt has come toward the visitor and still stands up', () => {
  const [a, b] = [NOMINAL, paper({ offer: 1 })].map((s) => ({ top: paperAt(s, 0, PH / 2, V()), mid: paperAt(s, 0, 0, V()) }));
  assert.ok(b.top.z - a.top.z > 0.1, `${(b.top.z - a.top.z).toFixed(3)} m`);
  assert.ok(b.top.y > a.top.y - 0.05);
  // its upper half doesn't look at the floor
  assert.ok(Math.atan2(b.top.z - b.mid.z, b.top.y - b.mid.y) < 0.2);
});

test('the strawberry lies on the sugar, beside the seal', () => {
  const { at, q, size } = berryAt();
  const sugar = 0.545 * SIZE;
  // its outline (build_dessert.py): how wide it is at so much of its height
  const wide = (u) => 0.163 * Math.sin(Math.PI * Math.min(1, u * 0.62)) ** 0.62 * (u < 0.62 ? 1 : 1 - 0.55 * ((u - 0.62) / 0.38) ** 2.4);
  let low = 9;
  let off = 0;
  for (let i = 1; i <= 20; i++)
    for (let j = 0; j < 24; j++) {
      const [u, a] = [(i / 20) * 0.98, (j / 24) * Math.PI * 2];
      const p = V(wide(u) * Math.cos(a), u * 0.37, wide(u) * Math.sin(a)).multiplyScalar(size).applyQuaternion(q).add(at);
      low = Math.min(low, p.y - sugar);
      off = Math.max(off, Math.hypot(p.x - DISH.x, p.z - DISH.z) / SIZE);
      // the seal's cheeks and its middle (build_dessert.py: body)
      const s = p.sub(DISH).divideScalar(SIZE).sub(SEAL.at).applyAxisAngle(V(0, 1, 0), -SEAL.yaw);
      const inside = (c, r) => ((s.x - c[0]) / r[0]) ** 2 + ((s.y - c[1]) / r[1]) ** 2 + ((s.z - c[2]) / r[2]) ** 2;
      assert.ok(inside([0, 0.226, -0.025], [0.322, 0.252, 0.3]) > 0.9 && inside([-0.1, 0.19, 0.2], [0.116, 0.092, 0.092]) > 0.9, `it is inside the seal at ${u.toFixed(2)}, ${a.toFixed(2)}`);
    }
  assert.ok(low > -0.03 && low < 0.03, `${low.toFixed(3)} m over the sugar`);
  // (the wall leans out above the sugar)
  assert.ok(off < 0.625, `${off.toFixed(3)} from the middle, and the wall is at 0.6`);
});
