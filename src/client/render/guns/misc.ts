import * as THREE from 'three';
import { FIN } from '../models';
import type { BuildCtx, Geo } from '../weaponCatalog';
import { anchors } from './pistols';
import { B, MM, P, T, TX, TY, guard, pistolGrip, pins } from './kit';

const DARK = 0x0e0f10;

// ------------------------------------------------------------------ faca tática (ponta clip, guarda com espora)
// Cabo de borracha com dedeiras, guarda e pomo de aço, lâmina de inox com fio chanfrado, falso fio na ponta,
// sulco (fuller) e serrilha de apoio do polegar no dorso.
export function knife(c: BuildCtx) {
  const { g } = c;
  P(g, [[-26, 14], [60, 13, 8], [86, 11, 6], [94, 3, 4], [90, -12, 6], [72, -17, 4], [58, -14, 5], [48, -20, 5], [36, -14, 5], [26, -20, 5], [14, -14, 5], [2, -20, 5], [-12, -16, 4], [-26, -18]],
    25, FIN.rubber, { bevel: 2.4, crown: { y: 4, s: 0.86 }, keel: { y: -6, s: 0.86 }, segs: 4 });
  for (let z = -10; z < 80; z += 6) B(g, 25.6, -2, 2, z, z + 2, FIN.grip, 0, 0.2);
  P(g, [[88, 12], [100, 10, 4], [102, -6, 4], [92, -14, 3], [88, -12]], 27, FIN.blued, { bevel: 1.4 });
  TX(g, 3.4, 28, 96, -1, DARK, 0, 10);
  // guarda com espora para baixo
  P(g, [[-34, 22, 2], [-26, 22, 2], [-26, -26], [-28, -38, 4], [-38, -36, 3], [-36, -22], [-34, 14]], 30, FIN.blued, { bevel: 1.2 });
  // lâmina: corpo (fio fino embaixo, ponta clip afinando em cima)
  P(g, [[-30, 14], [-148, 13], [-166, 9, 6], [-210, -1], [-190, -10, 10], [-150, -17, 12], [-60, -17], [-30, -15]], 5.6, FIN.stain,
    { bevel: 0.6, keel: { y: -4, s: 0.18 }, crown: { y: 6, s: 0.55 } });
  B(g, 6, 2, 5, -140, -46, FIN.stainDark, 0, 0.4); // sulco
  for (let z = -60; z < -34; z += 4.5) B(g, 6, 12.5, 15, z, z + 2, FIN.stainDark, 0, 0); // serrilha do dorso
  c.grip.set(0, 0, 32 * MM);
  c.muzzle.position.set(0, 0, -0.212);
}

/** Espoleta de granada (cabeça, alavanca curvada pela lateral e argola do pino) sobre o topo em y0. */
function fuze(g: Geo, y0: number, rBody: number, col = FIN.parkGreen) {
  TY(g, 9, y0 - 4, y0 + 12, 0, col, 16);
  TY(g, 11, y0 + 10, y0 + 18, 0, col, 16, 0, 10);
  // alavanca: tampo sobre a cabeça e descida pela lateral (+X), afastando do corpo
  g.box(24 * MM, 2 * MM, 9 * MM, col, [6 * MM, (y0 + 19) * MM, 0]);
  g.box(2 * MM, 16 * MM, 9 * MM, col, [19 * MM, (y0 + 12) * MM, 0], [0, 0, -0.35]);
  g.box(2 * MM, (rBody + 30) * MM, 9 * MM, col, [(rBody + 2) * MM, (y0 - rBody * 0.55) * MM, 0], [0, 0, 0.06]);
  // pino e argola (do lado oposto)
  TX(g, 1.4, 26, 0, y0 + 6, FIN.stain, 0, 8);
  g.add(new THREE.TorusGeometry(10 * MM, 1.3 * MM, 6, 16), FIN.stain, [-16 * MM, (y0 + 8) * MM, 0], [0, Math.PI / 2, 0]);
}

// ------------------------------------------------------------------ granada de fragmentação (tipo M67)
export function he(c: BuildCtx) {
  const { g } = c;
  g.add(new THREE.SphereGeometry(32 * MM, 18, 12), FIN.od, [0, 0, 0], undefined, [1, 1.06, 1]);
  TY(g, 32.4, -4, 4, 0, 0xc9a227, 18); // faixa amarela de explosivo
  TY(g, 12, 28, 36, 0, FIN.od, 14);
  fuze(g, 36, 32);
  c.muzzle.position.set(0, 0, -0.05);
}

/** Furos radiais (discos escuros) num cilindro vertical de raio r. */
function radialHoles(g: Geo, r: number, ys: number[], n: number, hole: number) {
  for (const y of ys) for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (ys.indexOf(y) % 2) * (Math.PI / n);
    g.add(new THREE.CylinderGeometry(hole * MM, hole * MM, 2 * MM, 10), DARK, [Math.cos(a) * r * MM, y * MM, Math.sin(a) * r * MM], [0, Math.PI - a, Math.PI / 2]);
  }
}

// ------------------------------------------------------------------ granada de luz (tipo M84): tubo perfurado
export function flash(c: BuildCtx) {
  const { g } = c;
  TY(g, 23, -50, 44, 0, FIN.anodGray, 20);
  TY(g, 25, -56, -48, 0, FIN.anod, 20);
  TY(g, 25, 42, 50, 0, FIN.anod, 20);
  radialHoles(g, 23, [-30, -12, 6, 24], 8, 4.4);
  fuze(g, 50, 24, FIN.anodGray);
  c.muzzle.position.set(0, 0, -0.05);
}

// ------------------------------------------------------------------ granada de fumaça (tipo M18)
export function smoke(c: BuildCtx) {
  const { g } = c;
  TY(g, 30, -58, 50, 0, FIN.anodGray, 22);
  TY(g, 30.4, 32, 40, 0, 0x8fb07a, 22); // faixa da cor da fumaça
  TY(g, 30.4, -46, -40, 0, FIN.anod, 22);
  TY(g, 30, 50, 56, 0, FIN.anod, 22, 0, 26);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.6; TY(g, 4, 55, 57, 0, DARK, 10, Math.cos(a) * 16); }
  fuze(g, 56, 30);
  c.muzzle.position.set(0, 0, -0.05);
}

// ------------------------------------------------------------------ coquetel molotov: garrafa, rótulo e pano
export function molotov(c: BuildCtx) {
  const { g } = c;
  TY(g, 33, -60, 40, 0, 0x5b7a3a, 22);
  TY(g, 33, 40, 66, 0, 0x5b7a3a, 22, 0, 14);
  TY(g, 13, 64, 102, 0, 0x5b7a3a, 18);
  TY(g, 15, 98, 104, 0, 0x5b7a3a, 18);
  TY(g, 33.6, -22, 12, 0, 0xd8c9a0, 22); // rótulo de papel
  TY(g, 33.8, -14, -10, 0, 0x8a3a20, 22);
  // pano enfiado no gargalo, com a ponta caída
  TY(g, 11, 96, 120, 0, 0xe2d6bb, 10, 0, 14);
  g.box(22 * MM, 50 * MM, 4 * MM, 0xe2d6bb, [16 * MM, 104 * MM, 0], [0, 0.3, -0.5]);
  g.box(18 * MM, 30 * MM, 4 * MM, 0xcabf9f, [-12 * MM, 118 * MM, 4 * MM], [0.2, -0.4, 0.6]);
  c.muzzle.position.set(0, 0, -0.05);
}

// ------------------------------------------------------------------ granada incendiária do CT (tipo AN-M14)
// Lata cilíndrica cinza com faixa roxa e letreiro, tampa rebaixada e a mesma espoleta de alavanca.
export function incendiary(c: BuildCtx) {
  const { g } = c;
  TY(g, 31, -58, 48, 0, FIN.anodGray, 22);
  TY(g, 31.4, 14, 30, 0, 0x6c3f86, 22); // faixa roxa (incendiária)
  TY(g, 31.4, -50, -44, 0, FIN.anod, 22);
  TY(g, 29, 48, 54, 0, FIN.anod, 22, 0, 31);
  B(g, 2, -24, 6, -14, 14, 0xd8d2c0, -31, 0.2); // letreiro (lado oposto à alavanca)
  fuze(g, 54, 31);
  c.muzzle.position.set(0, 0, -0.05);
}

// ------------------------------------------------------------------ granada chamariz (decoy)
export function decoy(c: BuildCtx) {
  const { g } = c;
  TY(g, 27, -52, 44, 0, FIN.polyGray, 20);
  for (const y of [-36, -6, 24]) TY(g, 28.4, y, y + 6, 0, FIN.poly, 20);
  TY(g, 25, 44, 52, 0, FIN.poly, 20);
  radialHoles(g, 27, [-22, 10], 10, 2.6);
  fuze(g, 52, 27, FIN.anodGray);
  c.muzzle.position.set(0, 0, -0.05);
}

// ------------------------------------------------------------------ Zeus x27 (taser)
// Corpo de polímero amarelo, cartucho preto na frente com portas das sondas, empunhadura preta,
// lanterna/laser sob a frente, chave de segurança e mostrador atrás.
export function zeus(c: BuildCtx) {
  const { g } = c;
  const Y = 0xd9b200, K = FIN.poly;
  P(g, [[-132, 4, 4], [-132, 56, 6], [20, 58, 8], [42, 46, 8], [44, 10, 4], [30, 2], [-120, 0, 4]], 36, Y, { bevel: 2.6, crown: { y: 46, s: 0.86 } });
  P(g, [[-176, -4, 4], [-176, 60, 4], [-132, 60], [-132, -4]], 40, K, { bevel: 2 });
  P(g, [[-178, 0], [-174, 0], [-174, 56], [-178, 56]], 36, Y, { bevel: 0.8 });
  for (const y of [16, 42]) TX(g, 5, 2, -178.4, y, DARK, 0, 12); // portas das sondas (vista frontal)
  for (const y of [16, 42]) T(g, 5, -179, -178, y, DARK, 12);
  B(g, 24, -12, 0, -150, -110, K, 0, 1.4); // lanterna/laser
  T(g, 5, -152, -150, -6, 0xf3f3e0, 12);
  P(g, [[-10, 52], [24, 52], [24, 60, 2], [-10, 60, 2]], 30, 0x1f4f86, { bevel: 1 }); // mostrador
  P(g, [[-40, 34], [-22, 34, 2], [-22, 42, 2], [-40, 42]], 3, K, { x: 19, bevel: 0.6 }); // segurança
  pistolGrip(g, K, { z: -10, y: 4, h: 96, d: 46, k: 0.26, w: 34, grooves: 2 });
  guard(g, K, -66, -10, 4, 30, 12, K);
  pins(g, 36, [[-100, 30, 1.6], [0, 30, 1.6]], K);
  anchors(c, [-180, 30], [26, -40], [14, -66]);
}
