import * as THREE from 'three';
import { addOutlineNormals, createHullMaterial, createSolidMaterial } from '../stipple/materials';
import { createPicture, createPrint, loadPicture, rigid, type Fonts } from '../stipple/picture';
import { Spring } from '../../motion/spring';
import { clamp01, smooth } from './motion';
import type { SceneContext } from './types';

/**
 * What the trophy was won with: a card that comes out of the cup, with the
 * game's title screen on one side and eight seconds of somebody playing it on
 * the other. The files are only fetched when the card is asked for.
 */

const W = 1.26;
const H = 0.92;
const PIC = { w: 1.2, h: 0.8, y: 0.03 };
/** the recording: pictures in one file, and how fast they go */
const PLAY = { cols: 8, rows: 5, fps: 5 };
const CUP = new THREE.Vector3(-0.93, 0.5, 0.42);

const V = new THREE.Vector3();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

export class Shown {
  readonly group = new THREE.Group();
  readonly hit: THREE.Mesh;
  open = false;
  /** 0 the title screen, 1 the game being played */
  side = 0;
  private readonly out = new Spring(0, { frequency: 1.9, damping: 0.74 });
  private readonly turn = new Spring(0, { frequency: 1.5, damping: 0.72 });
  private readonly pics: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[] = [];
  private readonly prints: THREE.Texture[] = [];
  private asked = false;
  private t = 0;
  private left = 0;

  constructor(
    private readonly ctx: SceneContext,
    fonts: Fonts,
  ) {
    const s = new THREE.Shape();
    const [x, y, r] = [W / 2, H / 2, 0.035];
    s.moveTo(-x + r, -y);
    s.lineTo(x - r, -y);
    s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
    s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
    s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
    s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelThickness: 0.004, bevelSize: 0.004, bevelOffset: -0.004, bevelSegments: 2, curveSegments: 6 });
    g.translate(0, 0, -0.007);
    addOutlineNormals(g);
    const white: [string, string] = ['#F5F4EF', '#FBFBF8'];
    const body = new THREE.Mesh(g, createSolidMaterial({ face: white, side: white, spec: 0.05, depth: 0.2 }));
    this.hit = body;
    this.group.add(body, new THREE.Mesh(g, createHullMaterial(1)));
    ['The title screen', 'Played by moving in front of a webcam'].forEach((text, i) => {
      const p = createPrint(1200, 92, 1);
      p.draw((c, w, h) => {
        c.fillStyle = '#F5F4EF';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#141815';
        c.font = fonts.sans(640, 42);
        c.textBaseline = 'middle';
        c.fillText(text, 6, h / 2 + 2);
      });
      this.prints.push(p.texture);
      const holder = new THREE.Group();
      holder.rotation.y = i * Math.PI;
      const line = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.092), rigid(createPicture(p.texture)));
      line.position.set(0, -H / 2 + 0.055, 0.0125);
      const mat = rigid(createPicture(p.texture));
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PIC.w, PIC.h), mat);
      mesh.position.set(0, PIC.y, 0.0125);
      mesh.visible = false;
      holder.add(line, mesh);
      this.group.add(holder);
      this.pics.push({ mesh, mat });
    });
    this.group.visible = false;
  }

  private fetch() {
    if (this.asked) return;
    this.asked = true;
    for (const [i, name] of ['title', 'play'].entries())
      loadPicture(`/images/stage/chromaticity/${name}.webp`)
        .then((t) => {
          if (i) {
            t.generateMipmaps = false;
            t.minFilter = THREE.LinearFilter;
          }
          this.prints.push(t);
          this.pics[i].mat.uniforms.uMap.value = t;
          this.pics[i].mesh.visible = true;
        })
        .catch(() => {
          // the card then only has its caption; it can be asked for again
          this.asked = false;
        });
  }

  show() {
    this.fetch();
    this.open = true;
    this.side = 0;
    this.left = 22;
    this.out.target = 1;
    this.turn.snap(0);
    this.turn.target = 0;
    if (this.ctx.reduced()) this.out.snap(1);
  }

  flip() {
    this.side = 1;
    this.left = 22;
    this.turn.target = 1;
    if (this.ctx.reduced()) this.turn.snap(1);
  }

  hide() {
    this.open = false;
    this.out.target = 0;
    if (this.ctx.reduced()) this.out.snap(0);
  }

  update(dt: number, yaw: number) {
    this.out.step(dt);
    this.turn.step(dt);
    const k = clamp01(this.out.value);
    this.group.visible = k > 0.004;
    if (!this.group.visible) return;
    if (this.open && dt) {
      this.left -= dt;
      if (this.left <= 0) this.hide();
    }
    this.t += dt;
    const n = this.ctx.reduced() ? 6 : Math.floor(this.t * PLAY.fps) % (PLAY.cols * PLAY.rows);
    this.pics[1].mat.uniforms.uCrop.value.set((n % PLAY.cols) / PLAY.cols, 1 - (Math.floor(n / PLAY.cols) + 1) / PLAY.rows, 1 / PLAY.cols, 1 / PLAY.rows);
    // out of the cup and up to whoever asked for it
    const e = smooth(k);
    const near = this.ctx.compact();
    V.set(0, near ? 0.94 : 0.88, near ? 0.98 : 0.96).applyAxisAngle(UP, -yaw);
    this.group.position.lerpVectors(CUP, V, e);
    this.group.position.y += Math.sin(e * Math.PI) * 0.45;
    Q.setFromEuler(E.set(-0.1, -yaw + (1 - e) * 2.4 + this.turn.value * Math.PI, 0, 'YXZ'));
    this.group.quaternion.copy(Q);
    this.group.scale.setScalar(0.06 + e * ((near ? 1.62 : 1) - 0.06));
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    for (const t of this.prints) t.dispose();
  }
}
