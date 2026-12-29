import * as THREE from 'three';
import { FIN } from '../models';
import type { BuildCtx, Geo } from '../weaponCatalog';
import { B, MM, P, T, TX, type Pt } from './kit';

// Facas cosméticas. Todas no mesmo referencial da faca padrão: cabo em +Z (empunhadura em z = 32 mm),
// lâmina para -Z, fio para baixo (-Y) e dorso para cima. Medidas em mm.
// Lâmina e peças metálicas claras recebem a pintura do item; cabos ficam com o material original.

const DARK = 0x0e0f10;
// literais (FIN vem de models.ts, que importa este módulo: não dá para ler no carregamento)
const STEEL = 0xb2b6ba, STEEL_D = 0x8d9196;

/** Lâmina: fio afinando para baixo, dorso levemente afinado. */
function blade(g: Geo, pts: Pt[], thick = 5.4, col = STEEL, edgeY = -4, holes?: Pt[][]) {
  P(g, pts, thick, col, { bevel: 0.6, keel: { y: edgeY, s: 0.16 }, crown: { y: 6, s: 0.6 }, holes });
}
/** Chanfro do fio (faixa mais clara rente ao gume). */
function bevelLine(g: Geo, z0: number, z1: number, y: number, thick = 5.8) { B(g, thick, y - 1.2, y + 1.2, z0, z1, FIN.polish, 0, 0.2); }
function fuller(g: Geo, z0: number, z1: number, y0: number, y1: number, thick = 5.8) { B(g, thick, y0, y1, z0, z1, STEEL_D, 0, 0.4); }
function teethTop(g: Geo, z0: number, z1: number, y: number, step = 5, thick = 5.6) {
  for (let z = z0; z < z1; z += step) B(g, thick, y - 1.5, y + 2.2, z, z + step * 0.45, STEEL_D, 0, 0);
}
/** Argola no plano do perfil (Z-Y). */
function ring(g: Geo, z: number, y: number, r: number, tube: number, col: number) {
  g.add(new THREE.TorusGeometry(r * MM, tube * MM, 6, 18), col, [0, y * MM, z * MM], [0, Math.PI / 2, 0]);
}
/** Cabo simples com cantos arredondados. */
function handle(g: Geo, z0: number, z1: number, y0: number, y1: number, w: number, col: number, swell = 2) {
  P(g, [[z0, y1], [(z0 + z1) / 2, y1 + swell, 30], [z1, y1 - 1, 6], [z1, y0 + 1, 6], [(z0 + z1) / 2, y0 - swell, 30], [z0, y0]], w, col, { bevel: 2.2, segs: 3 });
}
/** Faixas alternadas (cordão/paracord/fita) ao redor do cabo. */
function wraps(g: Geo, z0: number, z1: number, y0: number, y1: number, w: number, a: number, b: number, step = 4.5) {
  let i = 0;
  for (let z = z0; z < z1; z += step, i++) B(g, w, y0, y1, z, z + step * 0.92, i % 2 ? a : b, 0, 0.8);
}
function crossGuard(g: Geo, z: number, y0: number, y1: number, w: number, col = FIN.blued, depth = 7) { B(g, w, y0, y1, z - depth, z, col, 0, 1); }
function pivot(g: Geo, z: number, y: number, w: number, col = FIN.polish) { TX(g, 4, w + 1.5, z, y, col, 0, 12); }
const end = (c: BuildCtx, tip: number) => { c.grip.set(0, 0, 32 * MM); c.muzzle.position.set(0, 0, tip * MM); };

export function baioneta(c: BuildCtx) {
  const { g } = c;
  handle(g, -20, 100, -14, 13, 24, FIN.grip);
  for (let z = -8; z < 90; z += 7) B(g, 24.6, -12, 11, z, z + 2.4, DARK, 0, 0.3);
  B(g, 26, -15, 14, 96, 104, FIN.blued, 0, 1);
  crossGuard(g, -20, -18, 26, 22);
  ring(g, -24, 28, 9, 2.6, FIN.blued);
  blade(g, [[-26, 12], [-170, 12], [-206, -1], [-172, -15], [-26, -15]]);
  fuller(g, -150, -40, 1, 6);
  bevelLine(g, -170, -30, -12);
  end(c, -206);
}

export function combate(c: BuildCtx) {
  const { g } = c;
  handle(g, -20, 102, -15, 14, 25, FIN.rubber, 3);
  for (let z = -6; z < 92; z += 6) { B(g, 25.6, 2, 4, z, z + 3, DARK, 0, 0.2); B(g, 25.6, -9, -7, z + 3, z + 6, DARK, 0, 0.2); }
  B(g, 27, -16, 15, 98, 106, FIN.blued, 0, 1.4);
  crossGuard(g, -20, -26, 18, 24, FIN.blued, 6);
  blade(g, [[-26, 14], [-140, 14], [-160, 8], [-212, -2], [-186, -13], [-140, -17], [-26, -16]], 5.6, STEEL, -4,
    [[[-34, 7], [-50, 7], [-50, -3], [-34, -3]]]);
  teethTop(g, -125, -62, 13);
  fuller(g, -130, -60, 2, 6);
  bevelLine(g, -175, -30, -13);
  end(c, -212);
}

export function canivete(c: BuildCtx) {
  const { g } = c;
  P(g, [[-12, 11], [40, 12, 20], [96, 9, 6], [98, -8, 6], [60, -11, 14], [10, -10], [-12, -10]], 12, FIN.polyGray, { bevel: 1.6 });
  for (let z = 0; z < 88; z += 5) B(g, 12.6, -6, 6, z, z + 1.6, FIN.poly, 0, 0.1);
  B(g, 13.4, 6, 9, 20, 80, FIN.polish, 0, 0.3); // trava
  pivot(g, -6, 2, 12);
  P(g, [[-6, -10], [4, -10], [6, -20, 3], [-2, -22, 3]], 3.4, STEEL_D, { bevel: 0.6 }); // aba de abertura
  blade(g, [[-10, 10], [-130, 10], [-162, 0], [-140, -10], [-10, -10]], 3.4);
  bevelLine(g, -140, -20, -8, 3.6);
  end(c, -162);
}

export function gancho(c: BuildCtx) {
  const { g } = c;
  handle(g, -22, 100, -15, 13, 24, FIN.walnut, 2.5);
  for (const z of [10, 50, 88]) TX(g, 3, 25.5, z, -1, FIN.brass, 0, 10);
  crossGuard(g, -22, -20, 16, 22, FIN.brass, 5);
  blade(g, [[-26, 13], [-96, 14], [-104, 6, 3], [-118, 5, 4], [-126, 13], [-150, 10], [-182, -2], [-152, -16], [-26, -16]]);
  bevelLine(g, -160, -30, -13);
  end(c, -182);
}

export function karambit(c: BuildCtx) {
  const { g } = c;
  P(g, [[-4, 11], [40, 13, 14], [88, 10, 8], [96, -2, 6], [86, -14, 8], [40, -12, 14], [-4, -12]], 22, FIN.rubber, { bevel: 2 });
  for (let z = 8; z < 84; z += 6) B(g, 22.6, -9, 8, z, z + 2, DARK, 0, 0.2);
  ring(g, 108, -2, 15, 4.2, FIN.blued);
  B(g, 23, -12, 11, -6, 0, FIN.blued, 0, 1);
  // lâmina em garra curvando para baixo
  blade(g, [[-6, 11], [-50, 9, 10], [-96, -6, 18], [-126, -34, 14], [-142, -56], [-130, -54, 3], [-104, -30, 16], [-68, -16, 12], [-6, -12]], 5, STEEL, -20);
  end(c, -140);
}

export function borboleta(c: BuildCtx) {
  const { g } = c;
  // dois cabos vazados lado a lado, pinos de giro e trava
  const holes: Pt[][] = [[[14, 4], [34, 4], [34, -4], [14, -4]], [[44, 4], [64, 4], [64, -4], [44, -4]], [[74, 3], [88, 3], [88, -3], [74, -3]]];
  for (const x of [-7.5, 7.5]) P(g, [[-6, 11], [96, 10, 6], [102, 0, 5], [96, -11, 6], [-6, -11]], 6, FIN.polish, { holes, x });
  B(g, 21, -4, 4, 100, 106, FIN.blued, 0, 1); // trava
  for (const z of [-2, 4]) pivot(g, z, z < 0 ? 6 : -6, 18, FIN.blued);
  blade(g, [[-10, 9], [-140, 9], [-168, -1], [-146, -10], [-10, -10]], 3.6);
  bevelLine(g, -148, -16, -8, 3.8);
  end(c, -168);
}

export function caca(c: BuildCtx) {
  const { g } = c;
  P(g, [[-26, 14], [60, 13, 8], [88, 11, 6], [96, 2, 4], [90, -13, 6], [72, -18, 4], [58, -14, 5], [46, -20, 5], [34, -14, 5], [22, -20, 5], [10, -14, 5], [-26, -18]],
    25, FIN.walnut, { bevel: 2.4, segs: 4 });
  B(g, 27, -16, 14, 92, 100, FIN.brass, 0, 1.2);
  crossGuard(g, -26, -30, 26, 26, FIN.blued, 7);
  blade(g, [[-30, 15], [-60, 16], [-140, 14], [-160, 9], [-218, -1], [-194, -13], [-150, -20], [-30, -18]], 6);
  teethTop(g, -130, -68, 15, 5.5, 6.2);
  fuller(g, -140, -60, 2, 7, 6.4);
  bevelLine(g, -190, -34, -15, 6.4);
  end(c, -218);
}

export function falcata(c: BuildCtx) {
  const { g } = c;
  P(g, [[-22, 12], [40, 14, 20], [92, 9, 10], [100, -6, 6], [86, -15, 10], [40, -13, 20], [-22, -14]], 24, FIN.grip, { bevel: 2.4 });
  for (let z = 4; z < 84; z += 9) B(g, 24.6, -11, 10, z, z + 3, FIN.rubber, 0, 0.2);
  B(g, 25, -14, 12, -24, -16, FIN.blued, 0, 1);
  blade(g, [[-24, 12], [-90, 8, 20], [-150, 6, 20], [-192, 2], [-204, -6], [-186, -20, 8], [-130, -24, 24], [-60, -20, 16], [-24, -15]], 5.4, STEEL, -8);
  bevelLine(g, -180, -40, -19);
  end(c, -204);
}

export function bowie(c: BuildCtx) {
  const { g } = c;
  handle(g, -24, 104, -16, 14, 26, FIN.walnutLight, 3);
  for (const z of [16, 46, 76]) TX(g, 3, 27, z, -1, FIN.brass, 0, 10);
  P(g, [[100, 16], [112, 14, 6], [114, -14, 6], [100, -16]], 28, FIN.brass, { bevel: 1.6 }); // pomo
  P(g, [[-24, 26], [-16, 26], [-16, -30], [-24, -30]], 34, FIN.brass, { bevel: 1.4 }); // guarda
  blade(g, [[-28, 16], [-150, 16], [-172, 10], [-228, 0], [-202, -14], [-150, -22], [-28, -20]], 6.4);
  P(g, [[-150, 16], [-172, 10], [-226, 0.5], [-222, 3], [-172, 13.5], [-150, 13.5]], 6.8, FIN.polish, { bevel: 0.2 }); // falso fio (segue o recorte do dorso)
  bevelLine(g, -200, -34, -17, 6.8);
  end(c, -228);
}

export function adaga(c: BuildCtx) {
  const { g } = c;
  // cabo curto e grosso (fica no punho fechado) e lâmina larga em losango
  P(g, [[-4, 18], [30, 20, 14], [66, 16, 10], [70, -16, 10], [30, -20, 14], [-4, -18]], 28, FIN.rubber, { bevel: 3 });
  for (let z = 6; z < 60; z += 8) B(g, 28.6, -15, 15, z, z + 2.6, DARK, 0, 0.2);
  B(g, 30, -20, 20, -8, 0, FIN.blued, 0, 1.4);
  P(g, [[-8, 20], [-110, 1], [-118, 0], [-110, -1], [-8, -20]], 6.4, STEEL, { bevel: 0.8, crown: { y: 4, s: 0.3 }, keel: { y: -4, s: 0.3 } });
  B(g, 6.6, -1.2, 1.2, -104, -10, FIN.polish, 0, 0.2); // nervura central
  end(c, -118);
}

export function navalha(c: BuildCtx) {
  const { g } = c;
  P(g, [[-10, 10], [50, 11, 30], [104, 7, 6], [110, -2, 4], [104, -10, 6], [50, -11, 30], [-10, -10]], 12, FIN.walnut, { bevel: 2 });
  B(g, 13, -11, 11, -12, 4, FIN.brass, 0, 1);
  B(g, 13, -9, 9, 100, 110, FIN.brass, 0, 1);
  pivot(g, -4, 0, 12, FIN.brass);
  blade(g, [[-10, 9], [-150, 9], [-196, 3], [-172, -7], [-100, -10], [-10, -9]], 3.4);
  bevelLine(g, -176, -16, -7, 3.6);
  end(c, -196);
}

export function estilete(c: BuildCtx) {
  const { g } = c;
  P(g, [[-10, 9], [96, 9], [104, 5, 4], [104, -5, 4], [96, -9], [-10, -9]], 13, FIN.walnut, { bevel: 2 });
  B(g, 14, -9.5, 9.5, -14, 2, FIN.polish, 0, 1);
  B(g, 14, -9.5, 9.5, 96, 106, FIN.polish, 0, 1);
  B(g, 14.4, 7, 10, 30, 64, FIN.polish, 0, 0.3); // botão
  P(g, [[-12, 4], [-14, 8], [-20, 8], [-20, -8], [-14, -8], [-12, -4]], 15, FIN.polish, { bevel: 1 });
  P(g, [[-20, 7], [-186, 2], [-208, 0], [-186, -2], [-20, -7]], 4.2, STEEL, { bevel: 0.6, crown: { y: 1, s: 0.3 }, keel: { y: -1, s: 0.3 } });
  B(g, 4.4, -0.6, 0.6, -180, -26, FIN.polish, 0, 0.1);
  end(c, -208);
}

export function garra(c: BuildCtx) {
  const { g } = c;
  P(g, [[-4, 12], [50, 14, 18], [92, 11, 8], [100, 0, 6], [92, -13, 8], [50, -14, 18], [-4, -12]], 22, FIN.walnutLight, { bevel: 2.2 });
  for (const z of [20, 60]) TX(g, 3, 23, z, 0, FIN.polish, 0, 10);
  ring(g, 112, 0, 13, 3.6, FIN.polish);
  B(g, 23, -13, 12, -6, 0, FIN.polish, 0, 1);
  blade(g, [[-6, 12], [-72, 14, 14], [-130, 6, 20], [-166, -18, 12], [-184, -40], [-170, -40, 3], [-138, -20, 14], [-90, -14, 14], [-6, -12]], 5.6, STEEL, -12);
  end(c, -180);
}

export function classica(c: BuildCtx) {
  const { g } = c;
  P(g, [[-22, 12], [90, 12], [98, 8, 4], [98, -8, 4], [90, -14], [-22, -14]], 22, FIN.grip, { bevel: 2 });
  for (let z = -6; z < 86; z += 5) B(g, 22.6, -12, 10, z, z + 1.8, DARK, 0, 0.1);
  ring(g, 108, -2, 9, 3, FIN.blued);
  crossGuard(g, -22, -20, 16, 22, FIN.blued, 5);
  blade(g, [[-26, 13], [-160, 13], [-202, 2], [-182, -10], [-130, -15], [-26, -15]]);
  bevelLine(g, -180, -30, -12);
  fuller(g, -120, -50, 4, 8);
  end(c, -202);
}

export function sobrevivencia(c: BuildCtx) {
  const { g } = c;
  P(g, [[-22, 14], [96, 13], [102, 6, 4], [102, -10, 4], [96, -16], [-22, -16]], 24, FIN.polyOd, { bevel: 2 });
  wraps(g, -10, 90, -15, 13, 24.6, FIN.odDark, FIN.od, 5);
  TX(g, 4, 25, 94, -2, DARK, 0, 10); // furo do cordão
  crossGuard(g, -22, -22, 18, 24, FIN.blued, 5);
  blade(g, [[-26, 14], [-150, 14], [-186, 6], [-198, -4], [-172, -16], [-26, -16]], 6);
  teethTop(g, -140, -40, 13.5, 6, 6.2);
  bevelLine(g, -176, -30, -13, 6.4);
  end(c, -198);
}

export function paracord(c: BuildCtx) {
  const { g } = c;
  P(g, [[-16, 9], [96, 9], [100, 4], [100, -4], [96, -9], [-16, -9]], 8, FIN.blued, { bevel: 1 }); // espiga
  wraps(g, -10, 96, -13, 13, 20, 0x2a3f5c, 0xc9a227, 4); // cordão trançado
  ring(g, 106, 0, 7, 2.4, FIN.blued);
  blade(g, [[-18, 12], [-150, 12], [-192, 1], [-170, -11], [-118, -15], [-18, -14]], 5);
  bevelLine(g, -170, -24, -12);
  end(c, -192);
}

export function esqueleto(c: BuildCtx) {
  const { g } = c;
  const holes: Pt[][] = [[[4, 6], [30, 6], [30, -7], [4, -7]], [[40, 6], [70, 6], [70, -7], [40, -7]]];
  P(g, [[-16, 12], [86, 11, 6], [92, 2, 4], [86, -14, 6], [-16, -14]], 8, FIN.blued, { holes });
  ring(g, 104, -1, 11, 3.2, FIN.blued);
  wraps(g, 74, 84, -12, 10, 10, 0x1b1c1e, 0x3a3d42, 3);
  blade(g, [[-18, 12], [-140, 12], [-186, 1], [-160, -12], [-110, -16], [-18, -14]], 5);
  bevelLine(g, -160, -24, -13);
  end(c, -186);
}

export function nomade(c: BuildCtx) {
  const { g } = c;
  P(g, [[-20, 13], [40, 17, 26], [96, 13, 12], [104, 0, 8], [96, -15, 12], [40, -18, 26], [-20, -15]], 26, FIN.walnut, { bevel: 3 });
  for (const z of [18, 70]) TX(g, 3.4, 27, z, -1, FIN.polish, 0, 10);
  B(g, 27, -16, 14, -24, -16, FIN.polish, 0, 1.2);
  blade(g, [[-24, 13], [-130, 13, 20], [-178, 2], [-158, -12], [-110, -16], [-24, -15]], 5.6);
  bevelLine(g, -160, -30, -13);
  end(c, -178);
}

export function tanto(c: BuildCtx) {
  const { g } = c;
  P(g, [[-16, 12], [96, 12], [104, 7, 4], [104, -9, 4], [96, -14], [-16, -14]], 22, 0x1c1c1f, { bevel: 2 });
  wraps(g, -10, 94, -13.5, 11.5, 22.6, 0x2b2b2e, 0x6b1a1a, 6);
  T(g, 22, -24, -16, -1, FIN.blued, 20); // guarda redonda
  blade(g, [[-26, 13], [-168, 13], [-194, 8], [-200, -3], [-182, -15], [-26, -15]], 5.8);
  B(g, 6, 7, 9.5, -194, -168, FIN.polish, 0, 0.2); // linha da ponta
  bevelLine(g, -182, -30, -12, 6.2);
  end(c, -200);
}

export const KNIFE_BUILDERS: Record<string, (c: BuildCtx) => void> = {
  'k-baioneta': baioneta, 'k-combate': combate, 'k-canivete': canivete, 'k-gancho': gancho, 'k-karambit': karambit,
  'k-borboleta': borboleta, 'k-caca': caca, 'k-falcata': falcata, 'k-bowie': bowie, 'k-adaga': adaga, 'k-navalha': navalha,
  'k-estilete': estilete, 'k-garra': garra, 'k-classica': classica, 'k-sobrevivencia': sobrevivencia, 'k-paracord': paracord,
  'k-esqueleto': esqueleto, 'k-nomade': nomade, 'k-tanto': tanto,
};
