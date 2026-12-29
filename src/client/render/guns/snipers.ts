import { FIN } from '../models';
import type { BuildCtx } from '../weaponCatalog';
import { anchors } from './pistols';
import { B, MM, P, T, TX, TY, guard, muzzleBore, pins, pistolGrip, rail, scopeMM, slots } from './kit';

const DARK = 0x0e0f10;

/** Freio de boca com janelas laterais. */
function brake(g: BuildCtx['g'], z0: number, z1: number, y: number, r: number, col: number, ports = 3) {
  T(g, r, z1, z0, y, col, 18);
  slots(g, z1 + 6, z0 - 6, y - r * 0.45, y + r * 0.45, ports, r * 2, 0.45);
  muzzleBore(g, r * 0.4, z1, y, col);
}

// ------------------------------------------------------------------ Accuracy International AW (AWP), .338 LM
// Coronha de polímero verde com furo para o polegar e soleira ajustável, chassi de alumínio, ferrolho com
// bola grande, carregador de 10, cano grosso com freio de boca e luneta de 50 mm.
export function awp(c: BuildCtx) {
  const { g, sg, mg } = c;
  const S = FIN.od, M = FIN.blued, by = 44;
  // coronha (uma peça): guarda-mão, poço, guarda-mato, empunhadura com furo do polegar e soleira
  P(g, [[-480, 34, 6], [-170, 34], [-170, 26], [80, 26], [150, 50, 8], [392, 52, 6], [400, 40], [402, -112, 4], [380, -118, 4], [300, -104], [140, -96, 10],
    [64, -112, 6], [26, -112, 6], [8, -40, 10], [-6, -26], [-46, -26, 4], [-60, -36], [-140, -36], [-160, -24, 6], [-440, -24, 12], [-480, -6, 12]], 46, S,
    { bevel: 3, crown: { y: 30, s: 0.84 }, holes: [[[66, 10], [140, 34, 8], [300, 38, 6], [300, -80, 8], [150, -78, 10], [84, -88, 8], [58, -30, 10]]] });
  // guarda-mato da própria coronha
  P(g, [[-50, -26], [6, -26], [2, -56, 6], [-44, -58, 6], [-54, -40, 4]], 14, S, { bevel: 1.6, holes: [[[-42, -30], [-2, -30], [-4, -50, 4], [-38, -52, 4]]] });
  P(g, [[-26, -26], [-19, -26], [-16, -38, 3], [-19, -48, 2], [-23, -47], [-24, -36, 3]], 6, M, { bevel: 0.6 });
  // soleira de borracha com espaçadores e monópode recolhido
  P(g, [[400, 50], [414, 50, 4], [414, -116, 4], [400, -118]], 48, FIN.rubber, { bevel: 2 });
  for (const z of [372, 382]) B(g, 47, -116, 48, z, z + 3, M, 0, 0.4);
  // chassi e receptor cilíndrico
  P(g, [[-176, 26], [70, 26], [70, 58, 4], [-176, 58, 4]], 34, FIN.anod, { bevel: 1.6, crown: { y: 44, s: 0.85 } });
  rail(g, -170, 64, 58, FIN.anod, 22);
  B(g, 1, 36, 52, -110, -40, DARK, 17.4, 0.1);
  // ferrolho com cabo e bola (anima)
  T(sg, 9, -24, 46, 0, FIN.polish, 14);
  P(sg, [[18, 0], [28, 0, 2], [30, -26, 3], [22, -30, 2]], 8, FIN.polish, { x: 18, bevel: 1 });
  TX(sg, 9, 14, 24, -32, FIN.blued, 24, 14); // bola do ferrolho
  c.setSlide([0, by * MM, 0]);
  // carregador de 10
  P(mg, [[-40, 0], [40, 0], [40, -50, 2], [-40, -50, 2]], 26, M, { bevel: 1.2 });
  B(mg, 30, -56, -48, -44, 44, M, 0, 1);
  c.setMag([0, -36 * MM, -100 * MM]);
  // cano pesado e freio
  T(g, 13, -760, -176, by, M, 18, 14);
  brake(g, -760, -830, by, 15, M, 3);
  // luneta 5-25×56
  scopeMM(g, -60, 112, 380, 64, FIN.anod, { r: 17, obj: 31 });
  TX(g, 2, 48, 120, -40, M, 0, 8); // pino da coronha
  anchors(c, [-832, by], [44, -60], [-330, -20]);
}

// ------------------------------------------------------------------ Steyr SSG 08 (.308)
// Chassi de alumínio com trilho de comprimento total, coronha esqueleto rebatível com apoio de bochecha e
// soleira ajustáveis, empunhadura quase vertical, cano canelado com freio, luneta.
export function ssg08(c: BuildCtx) {
  const { g, sg, mg } = c;
  const A = FIN.anodGray, D = FIN.anod, by = 44;
  // guarda-mão do chassi (octogonal) com fendas e trilho em cima
  P(g, [[-470, 20, 6], [-470, 60, 6], [60, 60, 4], [60, 26], [-40, 26], [-60, 6, 6], [-160, 6, 6], [-180, 20]], 46, A,
    { bevel: 2.4, crown: { y: 48, s: 0.8 }, keel: { y: 20, s: 0.8 } });
  slots(g, -450, -200, 30, 50, 8, 46, 0.5);
  rail(g, -466, 56, 60, D, 22);
  B(g, 1, 38, 54, -120, -50, DARK, 23.4, 0.1);
  // poço do carregador e guarda-mato
  P(g, [[-150, 6], [-60, 6], [-62, -16, 3], [-148, -16, 3]], 40, A, { bevel: 1.6 });
  guard(g, A, -46, 4, 26, 32, 12, FIN.blued);
  pistolGrip(g, FIN.grip, { z: 8, y: 26, h: 110, d: 40, k: 0.18, w: 32, grooves: 3 });
  // ferrolho (anima)
  T(sg, 9, -20, 50, 0, FIN.blued, 14);
  P(sg, [[18, 0], [28, 0, 2], [32, -28, 3], [24, -32, 2]], 7, FIN.blued, { x: 22, bevel: 1 });
  TX(sg, 8, 14, 28, -34, FIN.grip, 28, 14);
  c.setSlide([0, by * MM, 0]);
  // carregador
  P(mg, [[-42, 0], [42, 0], [42, -40, 2], [-42, -40, 2]], 30, FIN.poly, { bevel: 1.2 });
  c.setMag([0, -14 * MM, -104 * MM]);
  // coronha esqueleto: dobradiça, barra superior, apoio de bochecha, soleira e monópode
  B(g, 36, 24, 58, 60, 84, D, 0, 2);
  P(g, [[84, 56], [360, 56, 4], [362, 30], [84, 34]], 22, D, { bevel: 1.4 });
  P(g, [[150, 56], [330, 56], [326, 78, 6], [160, 78, 6]], 30, FIN.grip, { bevel: 2.4 });
  for (const z of [180, 300]) TY(g, 4, 56, 60, z, D, 10);
  P(g, [[340, 56], [380, 56, 4], [384, -100, 6], [370, -108, 4], [344, -100], [346, 30]], 26, D, { bevel: 1.6 });
  P(g, [[380, 50], [392, 50, 4], [392, -104, 4], [380, -108]], 42, FIN.rubber, { bevel: 2 });
  P(g, [[84, 34], [340, -20], [342, -40], [84, 8]], 16, D, { bevel: 1.2 });
  // cano canelado e freio
  T(g, 11, -760, -470, by, FIN.blued, 16, 12);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; P(g, [[-740, by - 0.8], [-490, by - 0.8], [-490, by + 0.8], [-740, by + 0.8]], 1.2, DARK, { x: Math.cos(a) * 11.4, bevel: 0 }); }
  brake(g, -760, -820, by, 14, FIN.blued, 3);
  scopeMM(g, -80, 108, 340, 64, FIN.anod, { r: 15, obj: 26 });
  anchors(c, [-822, by], [44, -40], [-300, 0]);
}

// ------------------------------------------------------------------ HK G3SG/1 (7,62×51)
// Receptor estampado com o tubo de manejo sobre o cano, alavanca à esquerda, garras da luneta, guarda-mão
// largo, grupo do gatilho de polímero, coronha com apoio de bochecha, bipé rebatido, carregador reto de 20.
export function g3sg1(c: BuildCtx) {
  const { g, sg, mg } = c;
  const R = FIN.park, PO = FIN.poly, by = 40;
  // receptor e tubo de manejo
  P(g, [[-180, 0, 2], [92, 0, 2], [92, 52, 4], [-180, 52, 4]], 34, R, { bevel: 1.4, crown: { y: 44, s: 0.86 } });
  B(g, 1, 26, 44, -110, -40, DARK, 17.2, 0.1);
  for (const z of [-170, 60]) TX(g, 2.4, 36, z, 20, R, 0, 10);
  T(g, 13, -440, -180, 62, R, 16);
  // alavanca de manejo (esquerda, anima)
  P(sg, [[-4, -4], [6, -4, 2], [6, 4, 2], [-4, 4]], 30, R, { bevel: 1 });
  TX(sg, 6, 10, 2, 0, PO, -22, 12);
  c.setSlide([-8 * MM, 62 * MM, -400 * MM]);
  // bloco de mira dianteira com capuz
  P(g, [[-440, 50], [-470, 50], [-470, 90, 3], [-440, 90, 3]], 24, R, { bevel: 1.2, holes: [[[-444, 62], [-466, 62], [-466, 84, 3], [-444, 84, 3]]] });
  // guarda-mão largo (polímero) com furos
  P(g, [[-186, 52], [-410, 52], [-414, 40, 6], [-410, 4, 8], [-392, -4, 6], [-200, -4, 6], [-186, 4, 4]], 52, PO,
    { bevel: 2.6, keel: { y: 18, s: 0.8 }, crown: { y: 44, s: 0.82 } });
  for (let z = -390; z < -210; z += 22) TX(g, 4, 53, z, 24, DARK, 0, 10);
  // bipé rebatido
  for (const x of [-30, 30]) P(g, [[-390, 30], [-230, 18], [-230, 12, 2], [-390, 24, 2]], 4, R, { x, bevel: 0.6 });
  // grupo do gatilho e empunhadura com apoio da palma
  P(g, [[-70, 0], [96, 0], [96, -14, 3], [60, -20], [-60, -20, 3]], 30, PO, { bevel: 1.6 });
  pistolGrip(g, PO, { z: 8, y: -14, h: 100, d: 42, k: 0.3, w: 32, grooves: 3 });
  P(g, [[44, -60], [70, -60], [76, -104, 4], [56, -112, 4], [46, -96]], 36, PO, { bevel: 2 });
  guard(g, PO, -50, 8, -14, 26, 12, FIN.blued);
  P(g, [[30, -6], [44, -10, 2], [46, -4, 2], [32, 0]], 3, FIN.bluedLight, { x: -16, bevel: 0.5 });
  // carregador reto de 20
  P(mg, [[-36, 4], [36, 4], [34, -128, 2], [-36, -128, 2]], 26, R, { bevel: 1.4 });
  for (const y of [-40, -80]) B(mg, 27.4, y - 10, y, -30, 30, R, 0, 0.8);
  P(mg, [[-38, -128], [38, -128], [38, -136, 2], [-38, -136, 2]], 29, R, { bevel: 1 });
  c.setMag([0, 0, -96 * MM]);
  // coronha com apoio de bochecha ajustável
  P(g, [[92, 52], [410, 40, 4], [414, -104, 6], [396, -110, 4], [260, -70, 20], [140, -30, 16], [92, -14]], 40, PO,
    { bevel: 2.6, crown: { y: 10, s: 0.9 } });
  P(g, [[170, 52], [380, 44], [378, 70, 6], [190, 74, 6]], 30, PO, { bevel: 2.4 });
  for (const z of [210, 350]) TY(g, 3.4, 44, 52, z, R, 8);
  P(g, [[408, 42], [420, 42, 4], [420, -108, 4], [408, -112]], 44, FIN.rubber, { bevel: 2 });
  // garras da luneta e luneta
  P(g, [[-110, 52], [40, 52], [40, 72, 3], [-110, 72, 3]], 26, R, { bevel: 1.4 });
  scopeMM(g, -40, 108, 300, 72, FIN.blued, { r: 15, obj: 22 });
  // cano e quebra-chamas
  T(g, 10, -650, -410, by, FIN.blued, 16);
  T(g, 12, -700, -650, by, FIN.blued, 16);
  slots(g, -694, -656, by - 4, by + 4, 4, 24, 0.4);
  muzzleBore(g, 4, -702, by, FIN.blued);
  pins(g, 34, [[-30, 26, 2.2], [-6, 26, 2.2]], R);
  anchors(c, [-704, by], [44, -60], [-300, -6]);
}

// ------------------------------------------------------------------ FN SCAR-20S (.308)
// Superior de alumínio com trilho contínuo e alavanca à esquerda, inferior de polímero, coronha lateral
// rebatível com apoio de bochecha, cano longo com freio de boca, carregador de 20 e luneta.
export function scar20(c: BuildCtx) {
  const { g, sg, mg } = c;
  const U = FIN.anod, L = FIN.polyFde, by = 46;
  // superior: receptor + guarda-mão numa peça, trilho contínuo e trilhos laterais curtos
  P(g, [[-410, 26, 6], [-410, 66, 4], [80, 66, 4], [80, 26]], 36, U, { bevel: 2, crown: { y: 56, s: 0.86 } });
  rail(g, -404, 76, 66, U, 22);
  for (const x of [-1, 1]) for (let z = -390; z < -250; z += 10) B(g, 3, 40, 52, z, z + 5, U, x * 19.5, 0.4);
  B(g, 1, 38, 56, -80, -16, DARK, 18.4, 0.1);
  // alavanca de manejo à esquerda (anima)
  P(sg, [[-6, -4], [6, -4, 2], [6, 4, 2], [-6, 4]], 18, U, { bevel: 1 });
  TX(sg, 5, 10, 0, 0, U, -12, 12);
  c.setSlide([-20 * MM, 52 * MM, -200 * MM]);
  // inferior de polímero com poço e guarda-mato
  P(g, [[-110, 26], [80, 26], [80, 4, 4], [56, 0], [-24, 0], [-30, -30, 2], [-100, -30, 2], [-110, 0, 3]], 32, L, { bevel: 1.6 });
  pistolGrip(g, FIN.poly, { z: 8, y: 0, h: 100, d: 40, k: 0.36, w: 30, grooves: 2 });
  guard(g, L, -24, 8, 0, 28, 12, FIN.blued);
  P(g, [[16, 14], [30, 10, 2], [32, 18, 2], [18, 20]], 3, FIN.bluedLight, { x: -16, bevel: 0.5 });
  // carregador de 20
  P(mg, [[-34, 4], [34, 4], [30, -96, 2], [-34, -96, 2]], 26, FIN.anodGray, { bevel: 1.4 });
  P(mg, [[-36, -96], [32, -96], [32, -104, 2], [-36, -104, 2]], 29, FIN.anodGray, { bevel: 1 });
  c.setMag([0, -2 * MM, -66 * MM]);
  // coronha lateral rebatível com apoio de bochecha e soleira
  B(g, 30, 30, 62, 80, 104, L, 0, 2);
  P(g, [[104, 62], [400, 56, 4], [404, -92, 6], [388, -100, 4], [370, -70], [300, -20, 10], [180, 20, 10], [104, 26]], 34, L,
    { bevel: 2.4, crown: { y: 30, s: 0.86 }, holes: [[[200, 30], [330, 28, 8], [350, -30, 10], [300, -10, 10], [210, 12]]] });
  P(g, [[200, 62], [380, 58], [378, 82, 6], [210, 84, 6]], 28, L, { bevel: 2.2 });
  P(g, [[398, 56], [412, 56, 4], [412, -98, 4], [398, -102]], 40, FIN.rubber, { bevel: 2 });
  // cano e freio
  T(g, 11, -720, -410, by, FIN.blued, 16);
  brake(g, -720, -786, by, 15, FIN.blued, 3);
  scopeMM(g, -60, 112, 330, 76, FIN.anod, { r: 15, obj: 26 });
  anchors(c, [-788, by], [44, -45], [-320, 18]);
}
