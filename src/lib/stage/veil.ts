import * as THREE from 'three';

/**
 * What happens to the room when something is brought to the front of it: the
 * picture that was just drawn is taken off the canvas, blurred and dimmed, and
 * put back, and then whatever is on the FRONT layer is drawn over it. Copying
 * the finished picture instead of rendering into a texture keeps every shader
 * as it is (they draw the same colours in the same place), so nothing has to
 * be compiled again and nothing jumps when the veil comes down.
 */

/** objects on this layer are left out of the room and drawn in front of the veil */
export const FRONT = 1;

const VERT = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uFrame;
uniform vec2 uRes;
uniform float uRadius;
uniform float uDim;
uniform vec3 uDark;
void main() {
  // a disc of samples, each from a picture already small enough that nothing falls between them
  float level = max(0.0, log2(max(uRadius, 1.0) * 0.5));
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 18; i++) {
    float r = sqrt((float(i) + 0.5) / 18.0) * uRadius;
    float a = turn + float(i) * 2.39996323;
    sum += textureLod(uFrame, (gl_FragCoord.xy + vec2(cos(a), sin(a)) * r) / uRes, level).rgb;
  }
  gl_FragColor = vec4(mix(sum / 18.0, uDark, uDim), 1.0);
}
`;

export class Veil {
  /** 0 nothing .. 1 all the way */
  k = 0;
  /** something is on the FRONT layer */
  front = false;
  private prepared = false;
  private frame: THREE.FramebufferTexture | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        name: 'stage:veil',
        uniforms: {
          uFrame: { value: null },
          uRes: { value: new THREE.Vector2(1, 1) },
          uRadius: { value: 0 },
          uDim: { value: 0 },
          uDark: { value: new THREE.Color().setRGB(11 / 255, 13 / 255, 12 / 255, THREE.LinearSRGBColorSpace) },
        },
        vertexShader: VERT,
        fragmentShader: FRAG,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** have its shader ready before it is needed */
  prepare(r: THREE.WebGLRenderer) {
    if (this.prepared) return;
    this.prepared = true;
    if (r.extensions.has('KHR_parallel_shader_compile')) void r.compileAsync(this.scene, this.camera).catch(() => {});
    else r.compile(this.scene, this.camera);
  }

  get on() {
    return this.front || this.k > 0.002;
  }

  /** after the room has been drawn */
  draw(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, px: number) {
    const cleared = r.autoClear;
    r.autoClear = false;
    if (this.k > 0.002) {
      const { width, height } = r.domElement;
      if (!this.frame || this.frame.image.width !== width || this.frame.image.height !== height) {
        this.frame?.dispose();
        this.frame = new THREE.FramebufferTexture(width, height);
        // (three makes room for the smaller sizes because of this filter; they are drawn below)
        this.frame.minFilter = THREE.LinearMipmapLinearFilter;
        this.frame.magFilter = THREE.LinearFilter;
        r.initTexture(this.frame);
      }
      r.copyFramebufferToTexture(this.frame);
      const gl = r.getContext();
      r.state.bindTexture(gl.TEXTURE_2D, (r.properties.get(this.frame) as { __webglTexture: WebGLTexture }).__webglTexture);
      gl.generateMipmap(gl.TEXTURE_2D);
      r.state.unbindTexture();
      const u = this.quad.material.uniforms;
      u.uFrame.value = this.frame;
      u.uRes.value.set(width, height);
      u.uRadius.value = 13 * this.k * px;
      u.uDim.value = 0.32 * this.k;
      r.render(this.scene, this.camera);
    }
    if (this.front) {
      r.clearDepth();
      camera.layers.set(FRONT);
      r.render(scene, camera);
      camera.layers.set(0);
    }
    r.autoClear = cleared;
  }

  dispose() {
    this.frame?.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
