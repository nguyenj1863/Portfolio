import * as THREE from 'three';
import { TECH_ACTIVE } from '../palette';
import { createPrint, type Fonts, type Print } from '../stipple/picture';

/**
 * The readout in the corner of the game: what the run has burned. It is the
 * game's own number (`burns` in chromaticity.run.ts), for whoever plays there.
 * A unit is a millimetre on the screen of the set.
 */
const WIDE = { w: 356, h: 136 };
/** on a phone the screen is small: the number alone, and larger */
const SHORT = { w: 436, h: 118 };

const FLAME = 'M12.4 1.5C13.1 5.6 18.8 8.4 18.8 14.6C18.8 19 15.7 22.3 12 22.3C8.3 22.3 5.2 19.2 5.2 15C5.2 12.3 6.5 10.4 7.7 9C8 10.7 8.7 11.7 9.8 12.2C9.4 8.3 10.3 4.3 12.4 1.5Z';
const HEART = 'M12.1 20.6C10.3 20.6 9 19.3 9 17.5C9 15.9 10.3 15 11 13.4C12.7 14.4 15 15.6 15 17.8C15 19.5 13.8 20.6 12.1 20.6Z';

export class Readout {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly wide: Print;
  private readonly short: Print;
  private shown = '';

  constructor(private readonly fonts: Fonts) {
    this.wide = createPrint(WIDE.w, WIDE.h, 1.25);
    this.short = createPrint(SHORT.w, SHORT.h, 1.25);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
    this.mesh.renderOrder = 4;
    this.mesh.name = 'readout';
  }

  /** `kcal` so far; the corner it hangs in, top right as in the game (m), and how far from the edges */
  show(kcal: number, compact: boolean, right: number, top: number, off: number) {
    const text = kcal.toFixed(1);
    const now = `${text}${compact}`;
    if (now === this.shown) return;
    this.shown = now;
    const size = compact ? SHORT : WIDE;
    const print = compact ? this.short : this.wide;
    print.draw((g, w, h) => {
      g.beginPath();
      g.roundRect(1, 1, w - 2, h - 2, 20);
      g.fillStyle = 'rgba(6, 9, 12, 0.8)';
      g.fill();
      g.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      g.lineWidth = 2;
      g.stroke();
      const tall = compact ? 82 : 62;
      const k = tall / 21;
      g.save();
      g.translate(compact ? 16 : 14, (compact ? h / 2 : 50) - tall / 2);
      g.scale(k, k);
      g.translate(-4, -1.5);
      g.fillStyle = TECH_ACTIVE;
      g.fill(new Path2D(FLAME));
      g.fillStyle = 'rgba(6, 9, 12, 0.82)';
      g.fill(new Path2D(HEART));
      g.restore();
      g.textBaseline = 'alphabetic';
      g.fillStyle = '#F6F6F2';
      g.font = this.fonts.sans(700, compact ? 76 : 55);
      g.fillText(`${text} kcal`, compact ? 92 : 74, compact ? h / 2 + 27 : 68);
      if (compact) return;
      g.fillStyle = 'rgba(246, 246, 242, 0.78)';
      g.font = this.fonts.sans(500, 36);
      g.fillText('Calories burned', 74, 112);
    });
    this.mesh.material.map = print.texture;
    this.mesh.material.needsUpdate = true;
    this.mesh.scale.set(size.w / 1000, size.h / 1000, 1);
    this.mesh.position.set(right - off - size.w / 2000, top - off - size.h / 2000, -0.006);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.wide.texture.dispose();
    this.short.texture.dispose();
  }
}
