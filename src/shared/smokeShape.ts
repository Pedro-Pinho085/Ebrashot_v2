/**
 * Forma da fumaça, compartilhada pelo servidor (bloqueio de visão) e pelo cliente (visual).
 * O visual nunca pode ser mais ralo que o bloqueio: quem enxergasse através teria vantagem.
 */

/** raio horizontal do elipsoide que bloqueia a visão (m) */
export const SMOKE_R = 3.9;
/** altura do centro acima do ponto onde a granada parou (m) */
export const SMOKE_CY = 1.6;
/** achatamento vertical: semi-eixo vertical = R / SMOKE_SQUASH */
export const SMOKE_SQUASH = 1.3;
/** a partir desta idade a fumaça já bloqueia com o raio cheio (s) */
export const SMOKE_BLOCK_AGE = 0.6;
/** abaixo deste raio o buraco aberto pela HE já não bloqueia */
export const SMOKE_MIN_R = 0.8;

/** Raio de bloqueio (0 = não bloqueia). `clear` = buraco aberto pela HE (0..1). */
export function smokeBlockRadius(age: number, clear: number): number {
  if (age < SMOKE_BLOCK_AGE) return 0;
  const R = SMOKE_R * (1 - 0.8 * clear);
  return R < SMOKE_MIN_R ? 0 : R;
}

const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Visual: raio (m) e opacidade (0..1). Cresce da granada até o raio cheio em 0,6 s (junto com o bloqueio),
 * fica opaco enquanto bloqueia e some só nos últimos 0,4 s de vida.
 */
export function smokeVisual(age: number, life: number, clear: number): { r: number; a: number } {
  const full = SMOKE_R * (1 - 0.8 * clear);
  const r = full * (0.25 + 0.75 * sstep(0, SMOKE_BLOCK_AGE, age));
  const a = sstep(0, 0.35, age) * sstep(0, 0.4, life - age) * sstep(SMOKE_MIN_R * 0.85, SMOKE_MIN_R * 1.1, full);
  return { r, a };
}
