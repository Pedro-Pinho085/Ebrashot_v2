import * as THREE from 'three';
import { gpuInfo } from '../gpuTier';

/**
 * Medição de desempenho: tempo de quadro (média, p95, pior), tempo de CPU do quadro,
 * tempo de GPU (EXT_disjoint_timer_query_webgl2, quando o navegador expõe), draw calls,
 * triângulos, programas, geometrias, texturas e memória JS (só Chrome).
 * O painel é opcional; a coleta é barata e também alimenta a resolução dinâmica e o teste de desempenho.
 */

const WINDOW = 240; // quadros na janela de estatística (~4 s a 60 FPS)

interface TimerExt { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

export interface PerfStats {
  fps: number; avg: number; p95: number; worst: number; cpu: number;
  gpu: number | null; calls: number; tris: number; programs: number; geos: number; texs: number;
  heapMB: number | null; w: number; h: number; dpr: number;
}

export class PerfMonitor {
  private frames = new Float32Array(WINDOW);
  private cpu = new Float32Array(WINDOW);
  private n = 0;
  private i = 0;
  private gl: WebGL2RenderingContext | null;
  private ext: TimerExt | null = null;
  private pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;
  private gpuAvg = -1;
  /** soma de GPU desde o último reset (para o teste de desempenho) */
  gpuSamples: number[] = [];
  /** consulta de tempo de GPU (uma por quadro, custo desprezível; alimenta a resolução dinâmica) */
  gpuTiming = true;
  private el: HTMLDivElement | null = null;
  private uiT = 0;
  private calls = 0;
  private tris = 0;
  private cpuStart = 0;

  constructor(private renderer: THREE.WebGLRenderer) {
    renderer.info.autoReset = false; // 2 cenas por quadro (mapa + arma): zera uma vez por quadro
    const gl = renderer.getContext();
    this.gl = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? gl : null;
    this.ext = (this.gl?.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null) ?? null;
  }

  get hasGpuTimer() { return !!this.ext; }

  /** Início do quadro: `dtMs` = intervalo desde o quadro anterior (rAF). */
  begin(dtMs: number) {
    this.cpuStart = performance.now();
    this.frames[this.i] = Math.min(250, Math.max(0, dtMs));
    this.renderer.info.reset();
    this.poll();
  }

  /** Envolve as chamadas de render (uma consulta de GPU por quadro). */
  gpuBegin() {
    if (!this.gpuTiming || !this.ext || !this.gl || this.active || this.pending.length > 3) return;
    const q = this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  gpuEnd() {
    if (!this.active || !this.ext || !this.gl) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  /** Fim do quadro (depois do render). */
  end() {
    const info = this.renderer.info.render;
    this.calls = info.calls; this.tris = info.triangles;
    this.cpu[this.i] = performance.now() - this.cpuStart;
    this.i = (this.i + 1) % WINDOW;
    this.n = Math.min(WINDOW, this.n + 1);
    if (this.el) {
      this.uiT += this.frames[(this.i + WINDOW - 1) % WINDOW];
      if (this.uiT > 250) { this.uiT = 0; this.draw(); }
    }
  }

  private poll() {
    const gl = this.gl, ext = this.ext;
    if (!gl || !ext || !this.pending.length) return;
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
    while (this.pending.length) {
      const q = this.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
      this.pending.shift();
      gl.deleteQuery(q);
      if (disjoint) continue; // relógio da GPU pulou (troca de energia, etc.): descarta
      const ms = ns / 1e6;
      this.gpuAvg = this.gpuAvg < 0 ? ms : this.gpuAvg * 0.9 + ms * 0.1;
      if (this.gpuSamples.length < 20000) this.gpuSamples.push(ms);
    }
  }

  /** Tempo de GPU médio recente (ms) ou null se o navegador não expõe o timer. */
  get gpuMs(): number | null { return this.ext && this.gpuAvg >= 0 ? this.gpuAvg : null; }

  /** Zera a janela (troca de preset/mapa no teste). */
  reset() { this.n = 0; this.i = 0; this.gpuAvg = -1; this.gpuSamples = []; }

  stats(): PerfStats {
    const n = this.n;
    const a = Array.from(this.frames.subarray(0, n)).sort((x, y) => x - y);
    const sum = a.reduce((s, v) => s + v, 0);
    const avg = n ? sum / n : 0;
    let cs = 0; for (let k = 0; k < n; k++) cs += this.cpu[k];
    const mem = this.renderer.info.memory;
    const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    return {
      fps: avg ? 1000 / avg : 0, avg, p95: n ? a[Math.min(n - 1, Math.floor(n * 0.95))] : 0, worst: n ? a[n - 1] : 0,
      cpu: n ? cs / n : 0, gpu: this.gpuMs, calls: this.calls, tris: this.tris,
      programs: this.renderer.info.programs?.length ?? 0, geos: mem.geometries, texs: mem.textures,
      heapMB: heap ? heap.usedJSHeapSize / 1048576 : null, w: size.x, h: size.y, dpr: this.renderer.getPixelRatio(),
    };
  }

  /** Mostra/esconde o painel. */
  setVisible(on: boolean, parent: HTMLElement) {
    if (on && !this.el) {
      const el = document.createElement('div');
      el.className = 'perf-hud';
      el.style.cssText = 'position:fixed;left:8px;top:8px;z-index:60;pointer-events:none;font:11px/1.35 ui-monospace,Consolas,monospace;'
        + 'color:#e8f0e0;background:rgba(10,12,14,.72);padding:6px 8px;border-radius:4px;white-space:pre;';
      parent.appendChild(el);
      this.el = el;
      this.draw();
    } else if (!on && this.el) {
      this.el.remove();
      this.el = null;
    }
  }

  private draw() {
    if (!this.el) return;
    const s = this.stats();
    const f = (v: number) => v.toFixed(1).padStart(5);
    const gpu = s.gpu === null ? (this.ext ? '  ...' : '  n/d') : f(s.gpu);
    this.el.textContent =
      `FPS ${s.fps.toFixed(0).padStart(4)}   quadro ${f(s.avg)} ms  p95 ${f(s.p95)}  pior ${f(s.worst)}\n`
      + `CPU ${f(s.cpu)} ms   GPU ${gpu} ms\n`
      + `draw calls ${s.calls}   triângulos ${(s.tris / 1000).toFixed(0)}k   programas ${s.programs}\n`
      + `geometrias ${s.geos}   texturas ${s.texs}${s.heapMB !== null ? `   heap JS ${s.heapMB.toFixed(0)} MB` : ''}\n`
      + `${s.w}×${s.h} @ ${s.dpr.toFixed(2)}x   ${gpuInfo().renderer.slice(0, 48) || 'GPU desconhecida'}`;
  }

  /** Contexto perdido: as consultas pendentes morreram com ele (apagar daria erro no contexto novo). */
  abandon() {
    this.pending = [];
    this.active = null;
    this.dispose();
  }

  dispose() {
    this.setVisible(false, document.body);
    const gl = this.gl;
    if (gl) for (const q of this.pending) gl.deleteQuery(q);
    this.pending = [];
  }
}

/**
 * Resolução dinâmica com histerese, mirando um tempo de quadro alvo (60 FPS no PC, 30 no celular).
 * - Cai 10% quando a média passa 18% do alvo (e a GPU é o gargalo, quando dá para saber).
 * - Sobe: com timer de GPU, quando sobra folga (GPU < 60% do alvo). Sem timer (vsync esconde a folga),
 *   sonda: depois de 6 s estável sobe um degrau; se piorar em seguida, desfaz e espera o dobro.
 */
export class DynRes {
  private avg = 0;
  private t = 0;
  private stable = 0;
  private probeWait = 6;
  private probing = 0; // >0: segundos restantes de observação depois de uma subida por sonda
  private probeFrom = 0;
  /** conferência de uma descida: se o quadro não melhorou, a resolução não era o gargalo e volta */
  private checking = 0;
  private dropFrom = 0;
  private dropAvg = 0;
  /** >0: segundos sem tentar baixar a resolução (a última descida não adiantou) */
  private ineffective = 0;
  private cool = 0;

  constructor(public targetMs: number) {}

  /**
   * Retorna o novo pixelRatio, 'degrade' (o chamador deve desligar o próximo efeito caro) ou null.
   * Ordem quando o quadro está lento: primeiro os efeitos (se `canDegrade`), depois a resolução até `min`.
   * Sem medição de GPU (Brave, Firefox, Safari) a descida de resolução é conferida: se o quadro não
   * melhorou pelo menos 6%, ela é desfeita, porque a imagem piorava sem ganho nenhum.
   */
  update(dtMs: number, gpuMs: number | null, cur: number, max: number, min = 0.7, canDegrade = false): number | 'degrade' | null {
    if (!(dtMs > 0 && dtMs < 250)) return null;
    this.avg = this.avg ? this.avg * 0.93 + dtMs * 0.07 : dtMs;
    this.t += dtMs / 1000;
    if (this.t < 1) return null;
    const step = this.t; this.t = 0;
    const T = this.targetMs;
    const slow = this.avg > T * 1.18 && (gpuMs === null || gpuMs > T * 0.8);
    if (this.ineffective > 0) this.ineffective -= step;
    if (this.cool > 0) this.cool -= step;
    if (this.checking > 0) {
      this.checking -= step;
      if (this.checking > 0) return null;
      if ((this.dropAvg - this.avg) / this.dropAvg < 0.06) { this.ineffective = 45; this.stable = 0; this.cool = 2; return this.dropFrom; }
    }
    if (this.probing > 0) {
      this.probing -= step;
      if (slow) { this.probing = 0; this.probeWait = Math.min(60, this.probeWait * 2); this.stable = 0; return this.probeFrom; }
      if (this.probing <= 0) this.probeWait = 6;
    }
    if (slow) {
      this.stable = 0;
      if (this.cool > 0) return null;
      if (canDegrade) { this.cool = 3; return 'degrade'; }
      if (this.ineffective > 0 || cur <= min + 0.005) return null;
      const nd = Math.max(min, cur * 0.9);
      if (nd >= cur - 0.005) return null;
      this.dropFrom = cur; this.dropAvg = this.avg; this.checking = 2.5; this.cool = 1;
      return nd;
    }
    if (cur >= max - 0.005) { this.stable = 0; return null; }
    if (gpuMs !== null) {
      if (gpuMs < T * 0.6 && this.avg <= T * 1.06) return Math.min(max, cur + 0.08);
      return null;
    }
    if (this.avg <= T * 1.06) this.stable += step; else this.stable = 0;
    if (this.stable >= this.probeWait) {
      this.stable = 0;
      this.probing = 3;
      this.probeFrom = cur;
      return Math.min(max, cur + 0.08);
    }
    return null;
  }

  /** Média móvel do tempo de quadro (ms). */
  get frameAvg() { return this.avg; }
}
