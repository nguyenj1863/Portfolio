import * as THREE from 'three';
import { RECEIPT } from '../../../content/receipt.ts';
import { smooth, win } from './motion.ts';

/**
 * How one receipt bends. It is a strip that only bends the way paper does:
 * along its length it follows a curve given by its curvature (straight up out
 * of the printer, curled where it is free, flat when it is read), and where
 * somebody pulls it, it rolls over a cylinder. Its length and width never
 * change. Only numbers; contact.paper.ts draws it.
 */

/** what it measures on the stage (m) */
export const PW = 0.53;
export const PH = (PW * RECEIPT.h) / RECEIPT.w;
export const NX = 14;
export const NY = 58;
const DS = PH / NY;
/** curvatures are given for a paper half a metre wide */
const PER = 0.5 / PW;

export interface Bend {
  /** how far from its lower edge it comes out of the slot (m); below that it goes straight down */
  from: number;
  /** its direction there (rad): a quarter turn is straight up, less leans toward the viewer */
  lean: number;
  /** its curvature all along, and what is added toward the free end (away from the viewer) */
  curl: number;
  tip: number;
  /** a wave that runs along it: how strong, and where it is (rad) */
  wave: number;
  phase: number;
  /** how far its free end is turned about its length (rad): the right side toward the viewer */
  twist: number;
  /** it is hollow across, like a gutter */
  cup: number;
  /** it is rolled over toward the viewer on this side of its middle (a curvature, as a vector across it) */
  rollX: number;
  rollY: number;
}

export const FLAT: Readonly<Bend> = { from: 0, lean: Math.PI / 2, curl: 0, tip: 0, wave: 0, phase: 0, twist: 0, cup: 0, rollX: 0, rollY: 0 };

/** where its middle is and how far it leans back there, in the frame of the slot (x across, y up, z to the viewer) */
export interface Mid {
  y: number;
  z: number;
  /** about x (rad): 0 upright */
  pitch: number;
}

export class Strip {
  readonly mid: Mid = { y: 0, z: 0, pitch: 0 };
  private readonly th = new Float64Array(NY + 1);
  private readonly cy = new Float64Array(NY + 1);
  private readonly cz = new Float64Array(NY + 1);
  private readonly b: Bend = { ...FLAT };
  private roll = 0;
  private kx = 0;
  private ky = 0;

  /** the curve it follows, from the slot; `mid` is where its middle then is */
  bend(b: Bend) {
    const { th: TH, cy: CY, cz: CZ } = this;
    Object.assign(this.b, b);
    const free = Math.max(0.02, PH - b.from);
    const at = (s: number) => {
      const k = (s - b.from) / free;
      return (b.curl + b.tip * smooth(win(k, 0.5, 1)) + b.wave * Math.sin(k * 7 - b.phase) * k) * PER;
    };
    let y = 0;
    let z = 0;
    let th = b.lean;
    let s = b.from;
    for (let j = 0; j <= NY; j++) {
      const to = j * DS;
      if (to <= b.from) {
        TH[j] = b.lean;
        CY[j] = (to - b.from) * Math.sin(b.lean);
        CZ[j] = (to - b.from) * Math.cos(b.lean);
        continue;
      }
      const step = to - s;
      const half = th + at(s + step / 4) * (step / 2);
      y += Math.sin(half) * step;
      z += Math.cos(half) * step;
      th += at(s + step / 2) * step;
      s = to;
      TH[j] = th;
      CY[j] = y;
      CZ[j] = z;
    }
    const m = NY / 2;
    const [ym, zm, tm] = [CY[m], CZ[m], TH[m]];
    this.mid.y = ym;
    this.mid.z = zm;
    this.mid.pitch = Math.PI / 2 - tm;
    // seen from its middle, where it runs straight up
    const d = Math.PI / 2 - tm;
    const c = Math.cos(d);
    const sn = Math.sin(d);
    for (let j = 0; j <= NY; j++) {
      const dy = CY[j] - ym;
      const dz = CZ[j] - zm;
      CY[j] = dz * sn + dy * c;
      CZ[j] = dz * c - dy * sn;
      TH[j] += d;
    }
    const roll = Math.hypot(b.rollX, b.rollY);
    this.kx = roll > 1e-3 ? b.rollX / roll : 0;
    this.ky = roll > 1e-3 ? b.rollY / roll : 0;
    this.roll = roll * PER;
  }

  /** where a point of the flat paper (from its middle, x across and `up` along it) is now, seen from its middle */
  readonly at = (x: number, up: number, out: THREE.Vector3) => {
    const { b, roll: k, kx, ky, th: TH, cy: CY, cz: CZ } = this;
    let off = 0;
    let v = up;
    const t = x * kx + up * ky;
    if (k > 1e-3 && t > 0) {
      const a = Math.min(t * k, 2.8);
      const along = Math.sin(a) / k + (t - a / k) * Math.cos(a);
      off = (1 - Math.cos(a)) / k + (t - a / k) * Math.sin(a);
      x += kx * (along - t);
      v += ky * (along - t);
    }
    off += b.cup * PER * x * x * 0.5;
    const f = Math.max(0, Math.min(NY, (v + PH / 2) / DS));
    const j = Math.min(NY - 1, Math.floor(f));
    const r = f - j;
    const th = TH[j] + (TH[j + 1] - TH[j]) * r;
    const tw = b.twist * smooth(win(v + PH / 2, b.from, PH));
    off += x * Math.sin(tw);
    x *= Math.cos(tw);
    const past = v - (f * DS - PH / 2);
    out.set(x, CY[j] + (CY[j + 1] - CY[j]) * r + Math.sin(th) * past - Math.cos(th) * off, CZ[j] + (CZ[j + 1] - CZ[j]) * r + Math.cos(th) * past + Math.sin(th) * off);
    return out;
  };

  /** the same, seen from the slot */
  fromSlot(x: number, up: number, out: THREE.Vector3) {
    this.at(x, up, out);
    const c = Math.cos(this.mid.pitch);
    const s = Math.sin(this.mid.pitch);
    return out.set(out.x, out.y * c - out.z * s + this.mid.y, out.y * s + out.z * c + this.mid.z);
  }
}
