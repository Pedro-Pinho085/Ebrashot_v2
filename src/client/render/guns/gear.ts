import * as THREE from 'three';
import { FIN } from '../models';
import type { BuildCtx, Geo } from '../weaponCatalog';
import { B, MM, P, T, TX, TY } from './kit';

/**
 * Equipamento extra (Lote B): armas brancas alternativas, escudo balístico e itens do slot de granadas.
 * Mesma convenção das armas: perfis em mm, frente = -Z, cima = +Y, cabo em +Z.
 * Nas armas brancas o "fio" fica do lado -Y, como na faca (é o lado que o viewmodel vira para a frente).
 */

const DARK = 0x0e0f10;
const SNOW = 0xe9eef3;
const TAPE = 0x2b2c2f;

/** Cabo de madeira oval com fita de borracha na pegada. */
function woodHandle(g: Geo, z0: number, z1: number, col = FIN.birch) {
  T(g, 15, z1, z0, 0, col, 12, 17);
  for (let z = 20; z < 95; z += 9) T(g, 17.4, z, z + 6, 0, TAPE, 12);
  TY(g, 18, -2, 2, 100, col, 12); // calço no fim do cabo
}

// ------------------------------------------------------------------ machado (machadinha de cabo longo)
export function axe(c: BuildCtx) {
  const { g } = c;
  woodHandle(g, 100, -262);
  // cabeça: olho em volta do cabo, martelo (poll) em cima e lâmina com barba descendo para o fio
  P(g, [[-190, 40, 4], [-258, 40, 4], [-262, 8], [-296, -86, 10], [-290, -104, 3], [-168, -104, 3], [-160, -88, 10], [-192, -14]], 16, FIN.anodGray,
    { bevel: 1.2, keel: { y: -40, s: 0.3 } });
  // fio polido (faixa clara na borda)
  P(g, [[-170, -92], [-292, -92], [-290, -104, 2], [-168, -104, 2]], 5.2, FIN.polish, { bevel: 0.4 });
  TX(g, 4, 18, -224, 22, FIN.bluedLight, 0, 8); // cunha do olho
  c.grip.set(0, 0, 60 * MM);
  c.muzzle.position.set(0, -0.06, -0.28);
}

// ------------------------------------------------------------------ martelo (marreta curta de cabo de fibra)
export function hammer(c: BuildCtx) {
  const { g } = c;
  // cabo de fibra amarela com empunhadura emborrachada preta
  T(g, 14, -270, 40, 0, 0xc9a227, 12, 15);
  T(g, 17, 0, 104, 0, FIN.rubber, 12, 18);
  for (let z = 10; z < 96; z += 10) T(g, 18.2, z, z + 4, 0, FIN.grip, 12);
  // cabeça de aço atravessada (faces de bater em cima e embaixo)
  B(g, 44, -64, 64, -300, -248, FIN.park, 0, 3);
  TY(g, 25, -76, -62, -274, FIN.stain, 18); // face de bater (lado do golpe)
  TY(g, 25, 62, 72, -274, FIN.parkDark, 18);
  B(g, 46, -12, 12, -304, -244, FIN.parkDark, 0, 1); // colar
  c.grip.set(0, 0, 60 * MM);
  c.muzzle.position.set(0, -0.07, -0.27);
}

// ------------------------------------------------------------------ chave inglesa grande (chave ajustável)
export function wrench(c: BuildCtx) {
  const { g } = c;
  // cabo chato, mais largo no fim, com furo de pendurar
  P(g, [[110, 15, 12], [-170, 11], [-170, -11], [110, -15, 12]], 11, FIN.stain,
    { bevel: 1.6, holes: [[[96, 5, 4], [82, 5, 4], [82, -5, 4], [96, -5, 4]]] });
  B(g, 11.6, -6, 6, -150, 60, FIN.stainDark, 0, 0.4); // rebaixo do cabo
  // cabeça com boca aberta para a frente (mandíbula fixa em cima, móvel embaixo)
  P(g, [[-160, 26, 6], [-210, 38, 10], [-252, 34, 8], [-272, 16, 3], [-238, 10], [-238, -8], [-268, -14, 3], [-256, -32, 6], [-212, -36, 10], [-160, -22, 6]], 15, FIN.stain,
    { bevel: 1.4 });
  B(g, 15.4, -36, -8, -258, -214, FIN.stainDark, 0, 0.6); // mandíbula móvel
  TX(g, 9, 16.2, -196, -18, FIN.bluedLight, 0, 12); // rosca sem fim
  for (let i = -2; i <= 2; i++) B(g, 16.6, -27, -9, -196 + i * 4, -195 + i * 4, FIN.blued, 0, 0);
  c.grip.set(0, 0, 50 * MM);
  c.muzzle.position.set(0, 0, -0.26);
}

// ------------------------------------------------------------------ punhos: só a faixa de pano na mão
export function fists(c: BuildCtx) {
  const { g } = c;
  T(g, 19, -16, 16, 0, 0xd8d2c0, 10);
  c.grip.set(0, 0, 0);
  c.muzzle.position.set(0, 0, -0.08);
}

// ------------------------------------------------------------------ escudo balístico (placa com visor)
export function shield(c: BuildCtx) {
  const { g } = c;
  // placa levemente curva (painel central + abas dobradas para trás), com visor vazado para enxergar
  const W = 540, H0 = -420, H1 = 400, col = 0x2a2c30;
  const hw = W * 0.23, ww = W * 0.3, a = 0.35;
  const V0 = 170, V1 = 300, VX = 104; // visor: altura e meia largura
  B(g, hw * 2, H0, V0, -16, 4, col, 0, 6);
  B(g, hw * 2, V1, H1, -16, 4, col, 0, 6);
  for (const sx of [-1, 1]) B(g, hw - VX, V0, V1, -16, 4, col, sx * (VX + (hw - VX) / 2), 1);
  for (const sx of [-1, 1]) {
    g.add(new THREE.BoxGeometry(ww * MM, (H1 - H0) * MM, 20 * MM), col,
      [sx * (hw + (ww / 2) * Math.cos(a)) * MM, ((H0 + H1) / 2) * MM, (-6 + (ww / 2) * Math.sin(a)) * MM], [0, -sx * a, 0]);
  }
  // moldura do visor
  B(g, VX * 2 + 16, V1, V1 + 10, -22, 8, FIN.anodGray, 0, 1);
  B(g, VX * 2 + 16, V0 - 10, V0, -22, 8, FIN.anodGray, 0, 1);
  for (const sx of [-1, 1]) B(g, 8, V0, V1, -22, 8, FIN.anodGray, sx * (VX + 4), 0.5);
  // faixa refletiva e borda emborrachada
  B(g, hw * 2 + 2, -60, -20, -18, -14, 0xd8d8d0, 0, 0.4);
  B(g, hw * 2 + 4, H1 - 14, H1, -20, 8, FIN.rubber, 0, 2);
  B(g, hw * 2 + 4, H0, H0 + 14, -20, 8, FIN.rubber, 0, 2);
  // alça de antebraço e punho atrás
  B(g, 120, -30, 30, 20, 48, FIN.grip, 0, 4);
  T(g, 14, 30, 70, -120, FIN.rubber, 10);
  c.grip.set(0, -120 * MM, 50 * MM);
  c.support.set(0, -10 * MM, 40 * MM);
  c.muzzle.position.set(0, 0, -0.03);
}

// ------------------------------------------------------------------ bola de neve
export function snowball(c: BuildCtx) {
  const { g } = c;
  g.add(new THREE.SphereGeometry(36 * MM, 14, 10), SNOW, [0, 0, 0], undefined, [1, 0.94, 1.03]);
  for (const [x, y, z, r] of [[22, 14, -10, 16], [-18, 20, 8, 14], [4, -24, 18, 15], [-20, -10, -20, 13]]) g.add(new THREE.SphereGeometry(r * MM, 8, 6), 0xdfe6ec, [x * MM, y * MM, z * MM]);
  c.muzzle.position.set(0, 0, -0.04);
}

// ------------------------------------------------------------------ granada de rastreio (sensor que gruda)
export function tag(c: BuildCtx) {
  const { g } = c;
  TY(g, 26, -44, 34, 0, FIN.polyGray, 16);
  TY(g, 26.6, -10, 4, 0, 0x2d6fb3, 16); // faixa azul
  TY(g, 18, 34, 46, 0, FIN.poly, 14, 0, 14);
  TY(g, 9, 46, 52, 0, 0x7bd35a, 12); // lente do sensor
  TY(g, 1.2, 46, 90, 10, FIN.stain, 6); // antena
  TY(g, 22, -52, -44, 0, FIN.rubber, 14); // ventosa/adesivo
  c.muzzle.position.set(0, 0, -0.04);
}

// ------------------------------------------------------------------ mina de impulso (disco com mola)
export function bump(c: BuildCtx) {
  const { g } = c;
  TY(g, 56, -10, 2, 0, 0xd9b200, 24);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.box(18 * MM, 13 * MM, 20 * MM, DARK, [Math.cos(a) * 46 * MM, -4 * MM, Math.sin(a) * 46 * MM], [0, -a, 0]);
  }
  TY(g, 38, 2, 14, 0, FIN.poly, 20, 0, 32);
  g.add(new THREE.TorusGeometry(24 * MM, 3 * MM, 6, 18), FIN.stain, [0, 18 * MM, 0], [Math.PI / 2, 0, 0]);
  TY(g, 10, 14, 24, 0, 0xff3b30, 12); // gatilho
  c.muzzle.position.set(0, 0, -0.06);
}

// ------------------------------------------------------------------ carga de demolição (massa, detonador e fios)
export function breach(c: BuildCtx) {
  const { g } = c;
  B(g, 72, -18, 18, -60, 60, 0xb7a27a, 0, 4); // massa explosiva embrulhada
  B(g, 74, -6, 6, -62, 62, FIN.od, 0, 0.6); // fita
  B(g, 34, 18, 34, -24, 12, FIN.poly, 0, 2); // detonador
  TY(g, 4, 34, 40, -14, 0xff3b30, 8); // led
  TX(g, 1.6, 40, 40, 22, 0xc9302c, 0, 6); // fios
  TX(g, 1.6, 40, 34, 26, 0x2d6fb3, 0, 6);
  c.muzzle.position.set(0, 0, -0.06);
}

// ------------------------------------------------------------------ injeção de cura (auto-injetor)
export function health(c: BuildCtx) {
  const { g } = c;
  TY(g, 13, -50, 50, 0, 0xd6dadf, 16); // corpo
  TY(g, 10, -36, 34, 0, 0x3fbf5a, 14); // líquido verde (aparece pela janela)
  B(g, 2, -30, 28, -14, -12, 0x9ee6a8, 0, 0); // janela
  TY(g, 14, 50, 66, 0, 0xc9a227, 16); // tampa de acionar
  TY(g, 8, -62, -50, 0, FIN.poly, 12); // ponta
  TY(g, 1, -80, -62, 0, FIN.polish, 6); // agulha
  c.muzzle.position.set(0, 0, -0.04);
}
