import { FIN } from '../models';
import { type BuildCtx, suppressorOn } from '../weaponCatalog';
import { B, MM, P, T, TX, muzzleBore, pins, rail, serrations, shear, shear2, sightDot } from './kit';

/** Converte (mm) e grava boca, mão direita e mão esquerda. */
export function anchors(c: BuildCtx, muzzle: [number, number], grip: [number, number], support: [number, number]) {
  c.muzzle.position.set(0, muzzle[1] * MM, muzzle[0] * MM);
  c.grip.set(0, grip[1] * MM, grip[0] * MM);
  c.support.set(0, support[1] * MM, support[0] * MM);
}

const DARK = 0x0e0f10;

// ------------------------------------------------------------------ Desert Eagle Mark XIX .50 AE (cano de 6")
// 269 mm × 149 mm. Cano fixo com seção trapezoidal e trilho no topo; ferrolho curto atrás do cano;
// armação de inox com guarda-mato de gancho; cão externo; travas ambidestras no ferrolho.
export function deagle(c: BuildCtx) {
  const { g, sg, mg } = c;
  const S = FIN.stain, SD = FIN.stainDark;
  // cano (fixo): perfil com a base subindo depois da armação
  P(g, [[-221, 13, 3], [-221, 41, 1.2], [-86, 41], [-86, 6], [-148, 6], [-160, 13, 5]], 26, S,
    { crown: { y: 36, s: 0.86 }, keel: { y: 30, s: 0.58 }, bevel: 1.1 });
  rail(g, -214, -92, 41, S, 15.5);
  muzzleBore(g, 6.5, -221, 27, S);
  // massa de mira com ponto
  P(g, [[-213, 47], [-203, 47], [-204.5, 53, 1], [-211, 53, 1]], 4, FIN.blued, { bevel: 0.3 });
  sightDot(g, -203.6, 50.5, FIN.sight);
  // ferrolho (anima no tiro)
  P(sg, [[-86, 6], [40, 6, 1], [40, 37, 2.5], [36, 42, 2.5], [-82, 42, 1.5], [-86, 38, 1.5]], 32, S, { crown: { y: 33, s: 0.8 }, bevel: 1.2 });
  serrations(sg, 6, 34, 11, 37, 9, 32, SD, 1.3, 1.5);
  // janela de ejeção (lado direito) com o ferrolho-culatra aparecendo
  B(sg, 1.2, 21, 37, -80, -40, DARK, 15.6, 0.2);
  B(sg, 1.4, 23, 35, -46, -41, SD, 15.7, 0.2);
  // alça de mira (dois montantes com pontos brancos)
  for (const x of [-6.5, 6.5]) { B(sg, 8, 41.5, 47.5, 25, 35, FIN.blued, x, 0.4); sightDot(sg, 35.3, 45, FIN.sight, x, 0.85); }
  // travas ambidestras
  for (const x of [-17, 17]) P(sg, [[16, 26], [32, 26, 1], [37, 31, 2.5], [30, 35, 1.5], [16, 33]], 3, SD, { x, bevel: 0.6 });
  c.setSlide([0, 0, 0]);
  // armação: tampa sob o cano até a frente inclinada, cauda de castor atrás
  P(g, [[-148, 6, 1], [40, 6], [48, 0, 4], [44, -9], [-152, -9, 2.5], [-157, -2, 2]], 30, S, { bevel: 1 });
  // alavanca do retém (esquerda) e desmontagem (direita)
  P(g, [[-32, 1], [-4, 1, 2], [-1, 7, 2], [-30, 6, 1]], 2.6, SD, { x: -15.6, bevel: 0.5 });
  TX(g, 4, 2.4, -126, -1, SD, 15.4, 12);
  // guarda-mato com gancho na frente
  P(g, [[-77, -9], [-12, -9], [-12, -16], [-17, -38, 7], [-73, -39, 3], [-79, -46, 2], [-86, -44, 1.5], [-81, -30, 6]], 12, S,
    { holes: [[[-71, -14], [-20, -14], [-22, -33, 6], [-70, -34, 5]]] });
  // gatilho
  P(g, [[-47, -9], [-40, -9], [-38, -19, 4], [-41, -31, 2], [-45, -30, 1], [-45.5, -20, 4]], 6, FIN.blued, { bevel: 0.6 });
  // empunhadura envolvente (borracha) com dedeira suave
  P(g, shear([[-10, -9], [44, -9], [48, -22, 8], [59, -100, 3], [55, -106, 2], [20, -108, 2], [13, -80, 14], [5, -46, 16], [-8, -20, 5]], 0.12), 34, FIN.rubber,
    { crown: { y: -30, s: 0.97 }, bevel: 2.2 });
  // parafuso da placa e pinos da armação
  pins(g, 34, [[38, -58, 2.6]], FIN.blued);
  pins(g, 30, [[-40, -2, 1.7], [-20, -2, 1.7], [36, 1, 1.7]], SD);
  // cão externo com espora redonda
  P(g, [[34, 14], [42, 10, 2], [53, 24, 3], [56, 36, 4], [48, 39, 2], [43, 28, 2]], 7, FIN.blued, { bevel: 0.6 });
  // carregador (corpo escondido + base)
  P(mg, shear([[17, -103], [58, -100], [60, -112, 2], [16, -113, 2]], 0.12), 31, FIN.blued, { bevel: 1 });
  c.setMag([0, 0, 0]);
  anchors(c, [-223, 27], [30, -44], [25, -70]);
}

/** Face frontal da empunhadura com dedeiras: pontos do topo (zt, yt) até a base (zb, yb). */
function strap(zt: number, yt: number, zb: number, yb: number, n: number, amp: number, r = 5): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 1; i < n * 2; i++) {
    const t = i / (n * 2);
    const bump = i % 2 === 1 ? -amp : 0;
    out.push([zt + (zb - zt) * t + bump, yt + (yb - yt) * t, r]);
  }
  return out;
}

interface Pistol {
  /** ferrolho: perfil, largura, cor, afinamento no topo */
  slide: Pt[]; sw: number; scol: number; crown?: { y: number; s: number };
  /** serrilhas traseiras [z0, z1, y0, y1, n] e dianteiras (opcional) */
  serr: [number, number, number, number, number]; serrF?: [number, number, number, number, number];
  /** janela de ejeção [z0, z1, y0, y1] */
  port: [number, number, number, number];
  /** miras: z da alça, z da massa, topo do ferrolho nesses pontos */
  rearZ: number; frontZ: number; topY: number; frontTopY?: number;
  /** alça em U com contorno branco (Glock) em vez de dois pontos */
  rearU?: boolean;
  /** boca: z e y do eixo do cano, raio do furo */
  mz: number; by: number; bore: number;
  /** armação (tampa sob o cano), largura, cor, trilho [z0, z1] */
  frame: Pt[]; fw: number; fcol: number; railZ?: [number, number]; railY?: number;
  /** guarda-mato: contorno e furo */
  guard: Pt[]; hole: Pt[];
  /** gatilho */
  trig: Pt[];
  /** empunhadura e cor (acabamento texturizado) */
  grip: Pt[]; gw: number; gcol: number; gripCrown?: number;
  /** placas laterais (opcional) */
  panel?: Pt[]; pcol?: number;
  /** cão (opcional), retém do ferrolho (lado esquerdo) */
  hammer?: Pt[]; stop?: Pt[];
  /** base do carregador */
  magBase: Pt[]; magW: number; mcol: number;
  grip3: [number, number]; support: [number, number];
  metal?: number;
  /** inclinação extra da empunhadura (Glock ≈ 22°) */
  slant?: number;
}
type Pt = [number, number] | [number, number, number];

function pistol(c: BuildCtx, o: Pistol) {
  const { g, sg, mg } = c;
  const k = o.slant ?? 0.13;
  o = { ...o, grip: shear(o.grip, k), panel: o.panel && shear(o.panel, k), magBase: shear(o.magBase, k), grip3: shear2(o.grip3, k), support: shear2(o.support, k) };
  const M = o.metal ?? FIN.blued;
  P(sg, o.slide, o.sw, o.scol, { crown: o.crown, bevel: 1.1 });
  serrations(sg, o.serr[0], o.serr[1], o.serr[2], o.serr[3], o.serr[4], o.sw * (o.crown ? 0.96 : 1), DARK, 1.15, 1.2);
  if (o.serrF) serrations(sg, o.serrF[0], o.serrF[1], o.serrF[2], o.serrF[3], o.serrF[4], o.sw * 0.96, DARK, 1.15, -1.2);
  B(sg, 1.2, o.port[2], o.port[3], o.port[0], o.port[1], DARK, o.sw / 2 - 0.2, 0.2);
  B(sg, o.sw * 0.42, o.port[3] - 0.6, o.port[3] + 0.4, o.port[0] + 2, o.port[1] - 6, M, o.sw * 0.12, 0.3); // capuz do cano aparecendo
  // alça com entalhe e dois pontos; massa com um ponto
  if (o.rearU) {
    for (const x of [-3.9, 3.9]) B(sg, 3.6, o.topY - 0.5, o.topY + 5.6, o.rearZ - 6, o.rearZ, M, x, 0.3);
    B(sg, 11.4, o.topY - 0.5, o.topY + 2, o.rearZ - 6, o.rearZ, M, 0, 0.3);
    for (const x of [-2.6, 2.6]) B(sg, 0.8, o.topY + 2, o.topY + 5.2, o.rearZ, o.rearZ + 0.4, FIN.sight, x, 0);
    B(sg, 6, o.topY + 1.6, o.topY + 2.4, o.rearZ, o.rearZ + 0.4, FIN.sight, 0, 0);
  } else for (const x of [-4.6, 4.6]) { B(sg, 6, o.topY - 0.5, o.topY + 5, o.rearZ - 7, o.rearZ, M, x, 0.4); sightDot(sg, o.rearZ + 0.3, o.topY + 3, FIN.sight, x, 0.75); }
  const fy = o.frontTopY ?? o.topY;
  P(sg, [[o.frontZ - 3.5, fy - 0.5], [o.frontZ + 3.5, fy - 0.5], [o.frontZ + 2.5, fy + 5.2, 0.8], [o.frontZ - 3, fy + 5.2, 0.8]], 3.2, M, { bevel: 0.3 });
  sightDot(sg, o.frontZ + 3.2, fy + 3, FIN.sight, 0, 0.75);
  muzzleBore(sg, o.bore, o.mz, o.by, M);
  c.setSlide([0, 0, 0]);
  P(g, o.frame, o.fw, o.fcol, { bevel: 1 });
  if (o.railZ) for (let z = o.railZ[0]; z < o.railZ[1] - 4; z += 10) B(g, o.fw + 0.6, (o.railY ?? -8) - 0.2, (o.railY ?? -8) + 2.2, z, z + 3.5, DARK, 0, 0);
  P(g, o.guard, Math.min(11, o.fw * 0.45), o.fcol, { holes: [o.hole] });
  P(g, o.trig, 6, M, { bevel: 0.6 });
  P(g, o.grip, o.gw, o.gcol, { bevel: 2, crown: o.gripCrown ? { y: o.grip[0][1] - 4, s: o.gripCrown } : undefined });
  if (o.panel) P(g, o.panel, o.gw + 1.4, o.pcol ?? FIN.grip, { bevel: 1.4 });
  if (o.hammer) P(g, o.hammer, 7, M, { bevel: 0.6 });
  if (o.stop) P(g, o.stop, 2.4, M, { x: -o.fw / 2 - 0.9, bevel: 0.5 });
  pins(g, o.fw, [[-30, -1, 1.4], [-12, -2, 1.4], [o.grip[1][0] - 6, 0, 1.4]], M);
  P(mg, o.magBase, o.magW, o.mcol, { bevel: 1 });
  c.setMag([0, 0, 0]);
  anchors(c, [o.mz - 2, o.by], o.grip3, o.support);
}

// ------------------------------------------------------------------ Glock 18 (9×19, base Gen3)
// 186 × 138 mm. Ferrolho em bloco (laterais retas, topo quase sem chanfro, frente reta), empunhadura a 22°
// com dedeiras, "corcova" atrás e boca do carregador alargada; guarda-mato quadrado; alça em U;
// gatilho com lâmina de segurança; seletor de rajada atrás à esquerda.
export function glock(c: BuildCtx) {
  pistol(c, {
    slide: [[-154, 6], [33, 6, 0.8], [33, 34, 1.2], [-151, 34, 1.5], [-154, 31, 1.5]], sw: 25.5, scol: FIN.parkDark, crown: { y: 31, s: 0.88 },
    serr: [8, 30, 9, 32, 11], port: [-82, -44, 22, 34], rearZ: 27, frontZ: -147, topY: 34, rearU: true,
    mz: -154.2, by: 20, bore: 4.6,
    frame: [[-146, 6, 1], [35, 6], [42, 1, 2], [40, -7], [-14, -7], [-136, -9], [-146, -9, 1.5], [-150, -2, 3]], fw: 24, fcol: FIN.poly,
    railZ: [-136, -114], railY: -10.5,
    guard: [[-71, -7], [-10, -7], [-10, -12], [-14, -34, 2.5], [-64, -35, 2], [-74, -10, 1.5]],
    hole: [[-63, -11], [-17, -11], [-19, -30, 2], [-61, -31, 1.5], [-67, -13, 1]],
    trig: [[-44, -7], [-38, -7], [-36, -16, 3], [-39, -28, 2], [-43, -27], [-43, -18, 3]],
    grip: [[-14, -7], [40, -7], [48, -3, 2], [51, -9, 3], [45, -17, 4], [51, -90, 4], [56, -97, 2], [55, -103, 1.5], [14, -103, 1.5],
      ...strap(14, -100, -14, -7, 4, 3.4).reverse(), [-13, -10, 2]],
    gw: 28, gcol: FIN.poly,
    panel: [[-2, -24], [38, -24], [45, -86, 3], [14, -90, 3], [6, -62, 8]], pcol: FIN.grip,
    stop: [[-32, 3], [-12, 3, 1], [-10, 8, 1], [-30, 7]],
    magBase: [[13, -101], [57, -97], [58, -107, 1.5], [11, -107, 1.5]], magW: 27, mcol: FIN.poly,
    grip3: [20, -42], support: [12, -66], slant: 0.2,
  });
  // seletor de rajada (Glock 18), lâmina de segurança do gatilho, trava de desmontagem e tampa traseira do ferrolho
  P(c.sg, [[14, 18], [23, 18, 1], [23, 25, 1], [14, 25]], 3, FIN.bluedLight, { x: -13.6, bevel: 0.4 });
  P(c.g, [[-44.6, -9], [-42.6, -9], [-42.4, -19, 1], [-44.6, -19]], 2, DARK, { bevel: 0.2 });
  B(c.g, 26.5, -3, 1.5, -60, -53, FIN.blued, 0, 0.5);
  B(c.sg, 17, 10, 27, 33, 33.6, FIN.poly, 0, 0.3);
}

// ------------------------------------------------------------------ HK USP Tactical com silenciador (USP-S)
// 194 mm (sem silenciador). Frente do ferrolho arredondada, trilho próprio com sulcos, cão anelar,
// cano roscado saindo do ferrolho e silenciador de 34 mm.
export function usp(c: BuildCtx) {
  pistol(c, {
    slide: [[-160, 7, 2], [34, 7, 1], [34, 31, 2], [31, 35, 2], [-138, 35, 4], [-160, 24, 10]], sw: 27, scol: FIN.blued, crown: { y: 26, s: 0.7 },
    serr: [8, 30, 10, 32, 9], port: [-86, -46, 22, 34], rearZ: 27, frontZ: -134, topY: 35, frontTopY: 35,
    mz: -160.5, by: 21, bore: 4.6,
    frame: [[-152, 7, 1], [36, 7], [44, 1, 3], [40, -7], [-14, -7], [-150, -9, 3], [-156, -2, 3]], fw: 26, fcol: FIN.poly,
    guard: [[-74, -7], [-10, -7], [-10, -12], [-15, -36, 6], [-70, -37, 5], [-78, -24, 6], [-78, -12, 2]],
    hole: [[-68, -11], [-18, -11], [-20, -32, 5], [-66, -33, 5]],
    trig: [[-46, -7], [-40, -7], [-37, -17, 3], [-40, -29, 2], [-44, -28], [-45, -18, 3]],
    grip: [[-14, -7], [40, -7], [45, -20, 10], [53, -97, 3], [49, -103, 2], [14, -104, 2], [8, -60, 12], [-12, -12, 3]],
    gw: 30, gcol: FIN.poly, gripCrown: 0.95,
    panel: [[-6, -16], [36, -16], [44, -90, 3], [12, -92, 3], [4, -55, 10]], pcol: FIN.grip,
    hammer: [[34, 14], [41, 10, 2], [50, 22, 4], [48, 33, 4], [41, 31, 2]],
    stop: [[-34, 2], [-12, 2, 1], [-10, 8, 1], [-32, 7]],
    magBase: [[12, -102], [54, -98], [55, -108, 2], [11, -109, 2]], magW: 29, mcol: FIN.poly,
    grip3: [20, -42], support: [12, -68],
  });
  // sulcos do trilho próprio da USP e alavanca de trava/desarme
  for (const x of [-13.2, 13.2]) B(c.g, 0.8, -4.5, -2.5, -146, -80, DARK, x, 0);
  P(c.g, [[26, 2], [38, 2, 1], [40, 9, 2], [30, 9, 1]], 2.6, FIN.blued, { x: -13.8, bevel: 0.5 });
  // cano roscado e silenciador
  T(c.g, 6.4, -178, -159, 21, FIN.blued, 14);
  for (let z = -176; z < -162; z += 2.2) T(c.g, 6.9, z, z + 0.9, 21, FIN.blued, 14);
  if (suppressorOn()) {
    T(c.g, 16.5, -334, -182, 21, FIN.anod, 24);
    T(c.g, 15.2, -340, -334, 21, FIN.anod, 24, 16.5);
    T(c.g, 15.2, -182, -176, 21, FIN.anod, 24, 16.5);
    for (const z of [-200, -204]) T(c.g, 16.9, z, z + 1.6, 21, FIN.anodGray, 24);
    muzzleBore(c.g, 4.8, -340.2, 21, FIN.anod);
    c.muzzle.position.z = -0.342;
  } else c.muzzle.position.z = -0.18;
}

// ------------------------------------------------------------------ HK P2000 (9×19)
// 173 × 127 mm, compacta. Ferrolho de frente bem arredondada, guarda-mato redondo, costas do cabo trocáveis
// (outra cor), alavanca de carregador em pá sob o guarda-mato, cão rebaixado e botão de desarme.
export function p2000(c: BuildCtx) {
  pistol(c, {
    slide: [[-142, 7, 3], [30, 7, 1], [30, 30, 3], [27, 34, 3], [-126, 34, 7], [-142, 22, 12]], sw: 26, scol: FIN.blued, crown: { y: 22, s: 0.62 },
    serr: [8, 27, 10, 31, 8], port: [-72, -38, 21, 33], rearZ: 24, frontZ: -122, topY: 34,
    mz: -142.4, by: 19, bore: 4.6,
    frame: [[-134, 7, 1], [32, 7], [40, 1, 3], [37, -7], [-14, -7], [-124, -9, 4], [-136, -2, 6]], fw: 25, fcol: FIN.poly,
    railZ: [-122, -98], railY: -10,
    guard: [[-70, -7], [-10, -7], [-10, -12], [-16, -37, 9], [-58, -40, 13], [-74, -18, 10], [-74, -12, 2]],
    hole: [[-63, -11], [-18, -11], [-21, -32, 8], [-56, -35, 10], [-66, -16, 6]],
    trig: [[-44, -7], [-38, -7], [-36, -16, 3], [-39, -28, 2], [-43, -27], [-43, -18, 3]],
    grip: [[-14, -7], [37, -7], [44, -16, 9], [49, -80, 3], [45, -86, 2], [12, -87, 2], [6, -52, 12], [-12, -12, 3]],
    gw: 29, gcol: FIN.grip,
    panel: [[30, -14], [43, -17], [48, -78, 2], [40, -80, 2], [34, -44, 6]], pcol: FIN.gripGray,
    hammer: [[32, 14], [38, 11, 2], [43, 18, 4], [42, 26, 4], [36, 25, 2]],
    stop: [[-30, 2], [-10, 2, 1], [-8, 8, 1], [-28, 7]],
    magBase: [[10, -85], [49, -81], [50, -91, 2], [9, -92, 2]], magW: 28, mcol: FIN.poly,
    grip3: [18, -38], support: [10, -60], slant: 0.12,
  });
  TX(c.g, 2.4, 26, 30, 3, FIN.blued, 0, 10); // desarme
  P(c.g, [[-13, -10], [-3, -10], [-3, -15, 1], [-11, -18, 1]], 30, FIN.poly, { bevel: 0.6 }); // pá do carregador
  for (const x of [-13.2, 13.2]) B(c.g, 0.8, -5, -3, -118, -76, DARK, x, 0); // sulcos do trilho
}

// ------------------------------------------------------------------ SIG Sauer P250 (9×19)
// 198 × 140 mm. Ferrolho alto de topo reto com a frente em rampa (marca da SIG), armação comprida até quase a
// boca com trilho de 3 encaixes, gatilho longo de ação dupla bem à frente, guarda-mato grande, sem cão exposto,
// alavanca de desmontagem redonda à esquerda.
export function p250(c: BuildCtx) {
  const { g } = c;
  pistol(c, {
    slide: [[-160, 7, 1], [32, 7, 1], [32, 33, 2], [29, 35, 1.5], [-138, 35, 1], [-160, 21, 2]], sw: 26.5, scol: FIN.park, crown: { y: 32, s: 0.9 },
    serr: [8, 28, 9, 32, 8], port: [-84, -44, 21, 34], rearZ: 25, frontZ: -131, topY: 35,
    mz: -160.3, by: 15, bore: 4.6,
    frame: [[-156, 7, 1], [34, 7], [41, 1, 3], [38, -7], [-14, -7], [-150, -10, 2], [-158, -3, 3]], fw: 25, fcol: FIN.poly,
    railZ: [-148, -112], railY: -11.5,
    guard: [[-78, -7], [-10, -7], [-10, -12], [-15, -38, 5], [-70, -40, 6], [-82, -16, 6]],
    hole: [[-71, -11], [-18, -11], [-20, -34, 4], [-66, -36, 5], [-74, -15, 3]],
    trig: [[-57, -7], [-49, -7], [-45, -18, 5], [-47, -32, 3], [-52, -31, 1], [-53, -18, 5]],
    grip: [[-14, -7], [38, -7], [45, -16, 10], [52, -96, 3], [48, -103, 2], [14, -104, 2], [7, -60, 12], [-12, -12, 3]],
    gw: 29, gcol: FIN.poly,
    panel: [[-4, -20], [36, -20], [44, -90, 3], [13, -94, 3], [5, -58, 10]], pcol: FIN.grip,
    stop: [[-32, 2], [-10, 2, 1], [-8, 8, 1], [-30, 7]],
    magBase: [[12, -101], [52, -97], [53, -107, 2], [11, -108, 2]], magW: 28, mcol: FIN.poly,
    grip3: [20, -42], support: [12, -66], slant: 0.11,
  });
  // alavanca de desmontagem SIG (disco + braço) e traseira do ferrolho arredondada sobre a armação
  TX(g, 6.5, 2.4, -68, 1, FIN.blued, -13.8, 16);
  P(g, [[-68, -2], [-52, -1, 1], [-52, 4, 1], [-68, 5]], 2.4, FIN.blued, { x: -13.8, bevel: 0.4 });
  B(c.sg, 18, 7, 20, 32, 34, FIN.park, 0, 1.2);
}

// ------------------------------------------------------------------ Beretta 92 (Dual Berettas)
// 217 × 137 mm. Ferrolho de topo aberto mostrando o cano, ponte da massa na frente, cão com espora,
// alavancas de desarme no ferrolho, armação de alumínio, placas pretas.
export function elite(c: BuildCtx) {
  const { g, sg } = c;
  pistol(c, {
    slide: [[-187, 7, 2], [30, 7, 1], [30, 31, 2], [27, 35, 2], [-36, 35, 1], [-44, 26, 3], [-168, 26, 2], [-174, 31, 2], [-187, 31, 3]], sw: 25, scol: FIN.stain, crown: { y: 28, s: 0.8 },
    serr: [8, 26, 10, 32, 9], port: [-36, -12, 26, 34], rearZ: 24, frontZ: -180, topY: 35, frontTopY: 31,
    mz: -187.5, by: 22, bore: 4.6,
    frame: [[-176, 7, 1], [32, 7], [40, 1, 3], [37, -7], [-14, -7], [-170, -8], [-178, -1, 3]], fw: 24, fcol: FIN.anod,
    guard: [[-74, -7], [-10, -7], [-10, -12], [-15, -35, 6], [-72, -36, 4], [-76, -30, 3], [-80, -14, 4]],
    hole: [[-68, -11], [-18, -11], [-20, -31, 5], [-66, -32, 4]],
    trig: [[-46, -7], [-40, -7], [-37, -17, 3], [-41, -29, 2], [-45, -28], [-45, -18, 3]],
    grip: [[-14, -7], [37, -7], [43, -20, 9], [50, -97, 4], [46, -103, 2], [10, -104, 2], [4, -60, 12], [-12, -12, 3]],
    gw: 26, gcol: FIN.anod,
    panel: [[-6, -14], [33, -14], [42, -92, 4], [10, -95, 3], [3, -55, 10]], pcol: FIN.grip,
    hammer: [[30, 14], [37, 10, 2], [48, 24, 3], [51, 34, 3], [44, 36, 2], [38, 26, 2]],
    stop: [[-32, 2], [-12, 2, 1], [-10, 8, 1], [-30, 7]],
    magBase: [[8, -102], [50, -98], [52, -108, 2], [7, -109, 2]], magW: 26, mcol: FIN.blued,
    grip3: [18, -42], support: [10, -66], metal: FIN.blued,
  });
  // cano aparente no vão do ferrolho, alavancas de desarme
  T(sg, 7.2, -168, -40, 22, FIN.blued, 16);
  for (const x of [-13.2, 13.2]) P(sg, [[12, 24], [24, 24, 1], [27, 30, 2], [14, 31]], 2.4, FIN.blued, { x, bevel: 0.5 });
  P(g, [[-60, 1], [-44, 1, 1], [-44, 5], [-60, 5]], 2.2, FIN.blued, { x: -12.6, bevel: 0.4 }); // trava de desmontagem
}

// ------------------------------------------------------------------ FN Five-seveN (5,7×28)
// 208 × 137 mm. Ferrolho revestido de polímero, tudo arredondado, guarda-mato grande, empunhadura longa e fina.
export function fiveseven(c: BuildCtx) {
  pistol(c, {
    slide: [[-172, 8, 5], [34, 8, 2], [34, 29, 5], [28, 34, 5], [-160, 34, 6], [-172, 24, 8]], sw: 27, scol: FIN.poly, crown: { y: 24, s: 0.74 },
    serr: [8, 30, 11, 31, 9], port: [-90, -54, 22, 33], rearZ: 26, frontZ: -158, topY: 34,
    mz: -172.3, by: 21, bore: 3.6,
    frame: [[-164, 8, 2], [36, 8], [44, 1, 4], [40, -7], [-14, -7], [-160, -9, 3], [-168, -1, 5]], fw: 25, fcol: FIN.polyTan,
    railZ: [-156, -110], railY: -10.5,
    guard: [[-80, -7], [-10, -7], [-10, -12], [-16, -36, 8], [-72, -38, 10], [-84, -18, 10]],
    hole: [[-72, -11], [-19, -11], [-21, -32, 6], [-68, -33, 8]],
    trig: [[-48, -7], [-42, -7], [-39, -17, 3], [-42, -29, 2], [-46, -28], [-47, -18, 3]],
    grip: [[-14, -7], [40, -7], [45, -20, 9], [52, -102, 4], [47, -108, 3], [10, -109, 3], [4, -62, 14], [-12, -12, 4]],
    gw: 28, gcol: FIN.polyTan, gripCrown: 0.95,
    panel: [[-4, -20], [36, -20], [44, -92, 4], [10, -96, 4], [3, -58, 12]], pcol: FIN.gripTan,
    stop: [[-34, 2], [-12, 2, 1], [-10, 8, 1], [-32, 7]],
    magBase: [[8, -106], [52, -102], [53, -112, 3], [7, -113, 3]], magW: 27, mcol: FIN.poly,
    grip3: [20, -44], support: [12, -70], metal: FIN.poly,
  });
  // trava ambidestra acima do gatilho
  for (const x of [-12.8, 12.8]) P(c.g, [[-30, -2], [-18, -2, 1], [-18, 3, 1], [-30, 3]], 2.2, FIN.poly, { x, bevel: 0.4 });
}

// ------------------------------------------------------------------ CZ 75 Automatic (9×19)
// 206 × 138 mm. Ferrolho baixo, correndo DENTRO dos trilhos da armação (a armação sobe pelos lados),
// cão com espora, placas de empunhadura e carregador reserva preso à frente como empunhadura.
export function cz75(c: BuildCtx) {
  const { g } = c;
  pistol(c, {
    slide: [[-162, 14, 2], [28, 14], [28, 31, 2], [25, 35, 3], [-150, 35, 3], [-162, 28, 4]], sw: 23, scol: FIN.blued, crown: { y: 28, s: 0.76 },
    serr: [6, 26, 21, 33, 9], port: [-78, -40, 24, 34], rearZ: 22, frontZ: -152, topY: 35,
    mz: -162.3, by: 25, bore: 4.6,
    frame: [[-150, 21, 2], [36, 21], [44, 12, 3], [40, -7], [-14, -7], [-146, -8], [-154, -2, 3]], fw: 27, fcol: FIN.blued,
    guard: [[-72, -7], [-10, -7], [-10, -12], [-15, -34, 6], [-68, -35, 5], [-76, -24, 7], [-76, -12, 2]],
    hole: [[-66, -11], [-18, -11], [-20, -30, 5], [-64, -31, 5]],
    trig: [[-45, -7], [-39, -7], [-37, -17, 3], [-40, -29, 2], [-44, -28], [-44, -18, 3]],
    grip: [[-14, -7], [40, -7], [45, -20, 10], [52, -97, 3], [48, -103, 2], [12, -104, 2], [6, -60, 12], [-12, -12, 3]],
    gw: 27, gcol: FIN.blued,
    panel: [[-5, -14], [36, -14], [44, -92, 3], [12, -95, 3], [4, -56, 10]], pcol: FIN.grip,
    hammer: [[34, 20], [41, 16, 2], [52, 30, 3], [55, 40, 3], [48, 42, 2], [42, 32, 2]],
    stop: [[-36, 8], [-12, 8, 1], [-10, 14, 1], [-34, 13]],
    magBase: [[10, -102], [52, -98], [53, -108, 2], [9, -109, 2]], magW: 27, mcol: FIN.blued,
    grip3: [20, -42], support: [-106, -60], metal: FIN.blued,
  });
  // carregador reserva preso sob a tampa do cano (empunhadura dianteira da versão Auto)
  B(g, 22, -18, -8, -128, -94, FIN.blued, 0, 1);
  P(g, [[-126, -18], [-98, -18], [-96, -116, 2], [-124, -116, 2]], 21, FIN.blued, { bevel: 0.8 });
  P(g, [[-128, -116], [-94, -116], [-92, -124, 2], [-130, -124, 2]], 25, FIN.poly, { bevel: 1 });
  for (const x of [-10.6, 10.6]) for (let y = -40; y > -110; y -= 14) TX(g, 1.4, 0.8, -110, y, DARK, x, 8);
}

// ------------------------------------------------------------------ Smith & Wesson 327 TRR8 (R8 Revolver)
// 8 tiros .357, cano de 5" com capa, trilho no topo e no prolongamento, tambor canelado, empunhadura de borracha.
export function r8(c: BuildCtx) {
  const { g, sg } = c;
  const F = FIN.blued, A = FIN.anod;
  // armação: ponte superior, janela do tambor, escudo traseiro
  P(g, [[-46, 4], [30, 4], [42, 18, 6], [36, 44, 3], [28, 50, 2], [-46, 50, 1]], 30, A,
    { holes: [[[-40, 8], [6, 8], [6, 44], [-40, 44]]] });
  // tambor (8 câmaras) com caneluras
  T(g, 20, -40, 4, 24, F, 32);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    T(g, 4.4, -40.6, -39.6, 24 + Math.sin(a) * 13.5, DARK, 10, 4.4, Math.cos(a) * 13.5);
    const b = a + Math.PI / 8;
    T(g, 2.6, -30, -6, 24 + Math.sin(b) * 19.6, FIN.bluedLight, 8, 2.6, Math.cos(b) * 19.6);
  }
  T(g, 4, -46, -40, 24, F, 12); // eixo
  // capa do cano com prolongamento inferior (underlug) e trilho no topo
  P(g, [[-172, 16, 3], [-172, 48, 2], [-46, 48], [-46, 16], [-60, 12, 4], [-160, 12, 4]], 22, A, { crown: { y: 42, s: 0.8 }, keel: { y: 20, s: 0.8 }, bevel: 1.2 });
  rail(g, -168, -60, 48, A, 15);
  rail(g, -40, 6, 50, A, 15);
  muzzleBore(g, 4.6, -172, 37, A);
  B(g, 3, 54, 59, -166, -160, F, 0, 0.3); sightDot(g, -159.7, 57, FIN.dotOrange);
  // alavanca de abertura do tambor (esquerda)
  P(g, [[0, 26], [14, 26, 2], [14, 32, 2], [0, 32]], 4, F, { x: -16, bevel: 0.6 });
  // guarda-mato redondo e gatilho largo
  P(g, [[-36, 4], [8, 4], [6, -20, 10], [-30, -24, 8], [-40, -10, 6]], 10, A, { holes: [[[-30, -1], [2, -1], [0, -16, 8], [-26, -19, 6]]] });
  P(g, [[-14, 4], [-6, 4], [-4, -6, 4], [-8, -17, 3], [-12, -16], [-13, -6, 3]], 7, F, { bevel: 0.6 });
  // empunhadura de borracha com dedeiras e base arredondada
  P(g, [[4, 4], [34, 4], [44, 2, 6], [50, -20, 10], [58, -84, 10], [50, -96, 8], [26, -96, 8], ...strap(22, -92, 6, 0, 3, 3.5, 6).reverse()], 34, FIN.rubber,
    { bevel: 2.4, crown: { y: 0, s: 0.95 } });
  // cão com espora (anima no tiro)
  P(sg, [[-4, -10], [6, -12, 2], [14, 2, 3], [22, 14, 3], [16, 18, 2], [6, 6, 2]], 7, F, { bevel: 0.6 });
  c.setSlide([0, 0, 0]);
  pins(g, 30, [[22, 10, 1.6], [-20, 0, 1.4]], F);
  anchors(c, [-174, 37], [28, -40], [20, -66]);
}

// ------------------------------------------------------------------ Intratec TEC-DC9 (Tec-9)
// 317 mm. Receptor quadrado, capa do cano perfurada, carregador à frente do guarda-mato, alavanca à esquerda.
export function tec9(c: BuildCtx) {
  const { g, sg, mg } = c;
  const R = FIN.park, PO = FIN.poly;
  P(g, [[-172, 6], [62, 6], [70, 14, 4], [70, 50, 4], [60, 62, 4], [-160, 62, 3], [-172, 52, 4]], 36, R, { crown: { y: 52, s: 0.82 }, bevel: 1.4 });
  // janela de ejeção (direita) e fenda da alavanca (esquerda)
  B(g, 1.2, 30, 54, -100, -50, DARK, 17.8, 0.2);
  B(g, 1.2, 44, 50, -150, 30, DARK, -17.8, 0);
  // capa do cano perfurada e cano roscado
  T(g, 17, -300, -168, 34, R, 20);
  for (let i = 0; i < 4; i++) for (const yo of [-6, 6]) TX(g, 3.2, 35, -286 + i * 28, 34 + yo, DARK, 0, 12);
  T(g, 7.5, -322, -300, 34, FIN.blued, 14);
  for (let z = -320; z < -302; z += 2.4) T(g, 8, z, z + 1, 34, FIN.blued, 14);
  muzzleBore(g, 4.6, -322, 34, FIN.blued);
  // miras
  B(g, 4, 51, 60, -292, -284, FIN.blued, 0, 0.4); sightDot(g, -283.7, 57, FIN.sight);
  for (const x of [-5, 5]) B(g, 6, 62, 68, 40, 50, FIN.blued, x, 0.4);
  // poço do carregador à frente do gatilho
  P(g, [[-134, 6], [-72, 6], [-74, -30, 2], [-132, -30, 2]], 30, R, { bevel: 1 });
  // empunhadura de polímero, guarda-mato e gatilho
  P(g, [[-6, 6], [46, 6], [52, -8, 6], [60, -96, 4], [54, -104, 3], [18, -104, 3], ...strap(14, -100, -6, -2, 3, 3, 5).reverse()], 32, PO,
    { bevel: 2, crown: { y: 0, s: 0.95 } });
  P(g, [[-70, 6], [-6, 6], [-8, -26, 6], [-62, -30, 4], [-70, -18, 3]], 10, PO, { holes: [[[-62, 1], [-14, 1], [-16, -22, 5], [-58, -25, 4]]] });
  P(g, [[-38, 6], [-32, 6], [-30, -4, 3], [-33, -18, 2], [-37, -17], [-37, -6, 3]], 6, FIN.blued, { bevel: 0.6 });
  // laço de bandoleira atrás
  P(g, [[64, 20], [82, 20, 3], [82, 40, 3], [64, 40]], 6, R, { holes: [[[68, 25], [77, 25], [77, 35], [68, 35]]] });
  // alavanca de manejo (anima)
  P(sg, [[-6, -4], [6, -4, 2], [6, 4, 2], [-6, 4]], 12, FIN.blued, { bevel: 1 });
  c.setSlide([-24 * MM, 47 * MM, 10 * MM]);
  // carregador reto longo
  P(mg, [[-30, 0], [28, 0], [26, -166, 2], [-28, -166, 2]], 24, FIN.blued, { bevel: 1 });
  P(mg, [[-32, -166], [30, -166], [30, -174, 2], [-32, -174, 2]], 27, FIN.blued, { bevel: 1 });
  c.setMag([0, -30 * MM, -103 * MM]);
  anchors(c, [-324, 34], [26, -44], [-100, -110]);
}
