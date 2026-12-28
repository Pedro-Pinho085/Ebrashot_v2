import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';

/**
 * Pós-processamento, criado só quando algum efeito pede (hoje: GTAO).
 * Cena → alvo HDR (half float, MSAA opcional) → GTAO em meia resolução → saída (ACES + sRGB) → tela.
 * A arma em primeira pessoa é desenhada depois, direto na tela, sem AO (como no jogo sem pós).
 * Sem efeito ligado, o jogo desenha direto na tela e nada disto existe.
 */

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
  private gtao: HalfGTAOPass;
  private out: OutputPass;
  private target: THREE.WebGLRenderTarget;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, msaa: boolean) {
    const size = renderer.getSize(new THREE.Vector2());
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: msaa ? 4 : 0 });
    this.composer = new EffectComposer(renderer, this.target);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(size.x, size.y);
    this.composer.addPass(new RenderPass(scene, camera));
    this.gtao = new HalfGTAOPass(scene, camera, size.x * renderer.getPixelRatio(), size.y * renderer.getPixelRatio());
    // raio em metros (mundo): contato entre personagens, caixotes e chão; a AO de escala de prédio já vem pronta
    this.gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 8, distanceFallOff: 1, screenSpaceRadius: false });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
    this.gtao.blendIntensity = 0.75;
    this.composer.addPass(this.gtao);
    this.out = new OutputPass();
    this.composer.addPass(this.out);
  }

  setSize(w: number, h: number, dpr: number) {
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
  }

  render() {
    this.composer.render();
    this.renderer.setRenderTarget(null);
  }

  /** Pré-compila os shaders da cena na variante "desenhando em alvo" (sem tone mapping no material). */
  compile(scene: THREE.Scene, camera: THREE.Camera) {
    const r = this.renderer;
    r.setRenderTarget(this.composer.readBuffer);
    r.compile(scene, camera);
    r.setRenderTarget(null);
  }

  dispose() {
    this.gtao.dispose();
    this.out.dispose();
    this.composer.dispose();
    this.target.dispose();
  }
}
