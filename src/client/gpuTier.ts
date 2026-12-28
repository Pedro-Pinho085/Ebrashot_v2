/**
 * Classificação da GPU pela string do driver (WEBGL_debug_renderer_info), feita uma vez.
 * 0 = software / muito fraca, 1 = integrada antiga ou celular de entrada,
 * 2 = integrada moderna (Iris Xe, Radeon Vega/680M, Apple M) ou celular topo, 3 = dedicada.
 * É só o palpite inicial: a recalibração depois da 1ª partida corrige pelo tempo de quadro medido.
 */

export type GpuTier = 0 | 1 | 2 | 3;

let cached: { tier: GpuTier; renderer: string } | null = null;

export function gpuInfo(): { tier: GpuTier; renderer: string } {
  if (cached) return cached;
  let renderer = '';
  try {
    if (typeof document !== 'undefined') {
      const cv = document.createElement('canvas');
      const gl = cv.getContext('webgl2') ?? cv.getContext('webgl');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
        gl.getExtension('WEBGL_lose_context')?.loseContext(); // não deixa um contexto extra vivo
      }
    }
  } catch { /* sem WebGL: fica no palpite pelo aparelho */ }
  cached = { tier: classify(renderer), renderer };
  return cached;
}

export const gpuTier = () => gpuInfo().tier;

export function classify(r: string): GpuTier {
  const s = r.toLowerCase();
  if (!s) return 1;
  if (/swiftshader|llvmpipe|softpipe|software|microsoft basic/.test(s)) return 0;
  if (/nvidia|geforce|quadro|rtx|gtx/.test(s) && !/mx ?1\d0|mx ?2\d0|gt ?[0-9]{3}\b/.test(s)) return 3;
  if (/radeon (rx|pro)|\brx ?[4-9]\d{2,3}\b|arc\(tm\)|intel\(r\) arc|\barc a\d/.test(s)) return 3;
  if (/apple m\d|apple gpu/.test(s)) return 2; // "Apple GPU" = Mac/iPhone mascarado: trata como médio-alto
  if (/iris\(r\) xe|iris xe|radeon\(tm\) (\d{3}m|graphics)|radeon vega|680m|780m|890m/.test(s)) return 2;
  if (/adreno \(tm\) (7\d\d|8\d\d)|adreno 7\d\d|mali-g7[1-9]|mali-g[6-9]\d{2}|immortalis|xclipse/.test(s)) return 2;
  if (/intel|uhd|hd graphics|iris|mali|adreno|powervr|vivante|videocore/.test(s)) return 1;
  return 2;
}

/** Predefinição sugerida para o tier (celular fica um degrau abaixo: tela menor, limite térmico). */
export function presetForTier(t: GpuTier, touch: boolean): 'low' | 'medium' | 'high' | 'ultra' {
  if (touch) return t >= 2 ? 'medium' : 'low';
  return (['low', 'medium', 'high', 'high'] as const)[t];
}
