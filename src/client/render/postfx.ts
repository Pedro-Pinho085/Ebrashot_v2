import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

/**
 * Pós-processamento, criado só quando algum efeito pede (GTAO ou antialiasing em tela).
 * Cena → alvo HDR (half float, MSAA opcional) → GTAO em meia resolução → arma em primeira pessoa (sem AO)
 * → saída (tone mapping + gradação + sRGB) → FXAA ou SMAA → tela. O antialiasing pega a arma também.
 * Sem efeito ligado, o jogo desenha direto na tela e nada disto existe.
 */

export type PostAA = 'off' | 'fxaa' | 'smaa';
export interface PostOpts { ao: boolean; aa: PostAA }

/** Saída que também aceita o tone mapping customizado (ACES + gradação do mapa, `grade.ts`). */
class GradeOutputPass extends OutputPass {
  constructor() {
    super();
    this.material.fragmentShader = this.material.fragmentShader.replace(
      '#elif defined( NEUTRAL_TONE_MAPPING )',
      '#elif defined( CUSTOM_TONE_MAPPING )\n\t\t\t\tgl_FragColor.rgb = CustomToneMapping( gl_FragColor.rgb );\n\t\t\t#elif defined( NEUTRAL_TONE_MAPPING )');
  }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, dt: number, mask: boolean) {
    const self = this as unknown as { _outputColorSpace: string | null; _toneMapping: THREE.ToneMapping | null };
    if (renderer.toneMapping === THREE.CustomToneMapping && (self._toneMapping !== THREE.CustomToneMapping || self._outputColorSpace !== renderer.outputColorSpace)) {
      self._toneMapping = renderer.toneMapping;
      self._outputColorSpace = renderer.outputColorSpace;
      this.material.defines = { CUSTOM_TONE_MAPPING: '' };
      if (THREE.ColorManagement.getTransfer(renderer.outputColorSpace) === THREE.SRGBTransfer) this.material.defines.SRGB_TRANSFER = '';
      this.material.needsUpdate = true;
    }
    super.render(renderer, writeBuffer, readBuffer, dt, mask);
  }
}

/** Arma em primeira pessoa por cima da cena, dentro da cadeia (o antialiasing em tela pega ela também). */
class OverlayPass extends Pass {
  scene: THREE.Scene | null = null;
  camera: THREE.Camera | null = null;
  constructor() { super(); this.needsSwap = false; }
  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    if (!this.scene || !this.camera) return;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
}

/** GTAO em meia resolução; sprites, linhas e transparentes (fumaça, decals, vidro) ficam fora do passe de normais. */
class HalfGTAOPass extends GTAOPass {
  override setSize(width: number, height: number) {
    super.setSize(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2)));
  }
  override overrideVisibility() {
    const cache = (this as unknown as { _visibilityCache: Map<THREE.Object3D, boolean> })._visibilityCache;
    this.scene.traverse((o) => {
      cache.set(o, o.visible);
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      const transp = !!m && (Array.isArray(m) ? m.some((x) => x.transparent) : m.transparent);
      if ((o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite || transp) o.visible = false;
    });
  }
}

export class PostFX {
  readonly composer: EffectComposer;
  private gtao: HalfGTAOPass | null = null;
  private overlay = new OverlayPass();
  private out = new GradeOutputPass();
  private fxaa: ShaderPass | null = null;
  private smaa: SMAAPass | null = null;
  private target: THREE.WebGLRenderTarget;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, msaa: boolean, readonly opts: PostOpts) {
    const size = renderer.getSize(new THREE.Vector2());
    const dpr = renderer.getPixelRatio();
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: msaa ? 4 : 0 });
    this.composer = new EffectComposer(renderer, this.target);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(size.x, size.y);
    this.composer.addPass(new RenderPass(scene, camera));
    if (opts.ao) {
      this.gtao = new HalfGTAOPass(scene, camera, size.x * dpr, size.y * dpr);
      // raio em metros (mundo): contato entre personagens, caixotes e chão; a AO de escala de prédio já vem pronta
      this.gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 8, distanceFallOff: 1, screenSpaceRadius: false });
      this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
      this.gtao.blendIntensity = 0.75;
      this.composer.addPass(this.gtao);
    }
    this.composer.addPass(this.overlay);
    this.composer.addPass(this.out);
    // antialiasing em tela depois da saída: os dois esperam cor já em sRGB
    if (opts.aa === 'fxaa') {
      this.fxaa = new ShaderPass(FXAAShader);
      this.composer.addPass(this.fxaa);
    } else if (opts.aa === 'smaa') {
      this.smaa = new SMAAPass(size.x * dpr, size.y * dpr);
      this.composer.addPass(this.smaa);
    }
    this.setSize(size.x, size.y, dpr);
  }

  same(o: PostOpts) { return o.ao === this.opts.ao && o.aa === this.opts.aa; }

  setSize(w: number, h: number, dpr: number) {
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.fxaa?.material.uniforms.resolution.value.set(1 / Math.max(1, w * dpr), 1 / Math.max(1, h * dpr));
  }

  render(vm?: { scene: THREE.Scene; camera: THREE.Camera } | null) {
    this.overlay.scene = vm?.scene ?? null;
    this.overlay.camera = vm?.camera ?? null;
    this.composer.render();
    this.renderer.setRenderTarget(null);
  }

  /** Pré-compila os shaders na variante "desenhando em alvo" (sem tone mapping no material). */
  compile(scene: THREE.Scene, camera: THREE.Camera) {
    const r = this.renderer;
    r.setRenderTarget(this.composer.readBuffer);
    r.compile(scene, camera);
    r.setRenderTarget(null);
  }

  dispose() {
    this.gtao?.dispose();
    this.out.dispose();
    this.fxaa?.dispose();
    this.smaa?.dispose();
    this.composer.dispose();
    this.target.dispose();
  }
}
