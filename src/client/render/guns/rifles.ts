import { FIN } from '../models';
import type { BuildCtx } from '../weaponCatalog';
import { anchors } from './pistols';
import { B, MM, P, T, TX, TY, curvedMag, guard, muzzleBore, pins, pistolGrip, rail, scopeMM, slots } from './kit';
import { suppressorOn } from '../weaponCatalog';

const DARK = 0x0e0f10;

// ------------------------------------------------------------------ AKM (AK-47 do jogo), 7,62×39
// 880 mm, cano de 415 mm. Receptor estampado com tampa nervurada, bloco da alça de mira no munhão,
// guarda-mãos de madeira laminada (inferior com apoios, superior sobre o tubo de gases), bloco de gases a 45°,
// massa de mira com orelhas, freio de boca de corte oblíquo, vareta sob o cano, coronha de madeira e
// carregador de aço nervurado.
export function ak47(c: BuildCtx) {
  const { g, sg, mg } = c;
  const R = FIN.blued, W = FIN.birch, by = 40;
  // receptor
  P(g, [[-182, 0, 2], [66, 0, 2], [70, 6], [70, 48], [-182, 48]], 36, R, { bevel: 1.2 });
  // tampa com nervuras e trava traseira
  P(g, [[-170, 46], [72, 46], [74, 54, 3], [62, 62, 6], [-150, 62, 6], [-170, 54, 3]], 34, R, { crown: { y: 54, s: 0.82 }, bevel: 1 });
  for (const z of [-60, -20, 20]) P(g, [[z, 60], [z + 6, 60], [z + 6, 63.5], [z, 63.5]], 22, R, { bevel: 0.5 });
  B(g, 8, 52, 60, 70, 78, R, 0, 1);
  // janela de ejeção e fenda do ferrolho (lado direito)
  B(g, 1, 30, 46, -120, -30, DARK, 17.6, 0.1);
  B(g, 1, 36, 40, -30, 50, DARK, 17.6, 0);
  // seletor longo à direita
  P(g, [[-110, 40], [40, 32, 2], [54, 30, 3], [54, 22, 3], [44, 24], [-110, 36, 2]], 2.4, FIN.bluedLight, { x: 19, bevel: 0.5 });
  // rebites e recortes da chapa (munhão dianteiro / traseiro)
  pins(g, 36, [[-170, 10, 2.2], [-158, 10, 2.2], [-170, 34, 2.2], [-158, 34, 2.2], [52, 18, 2], [52, 34, 2], [-10, 30, 1.8], [-36, 30, 1.8]], R);
  P(g, [[-150, 18], [-128, 18, 3], [-128, 30, 3], [-150, 30, 3]], 37, FIN.bluedLight, { bevel: 0.6 }); // rebaixo do carregador
  // alavanca de manejo no transportador (anima)
  P(sg, [[-8, -5], [8, -5, 2], [10, 5, 3], [-8, 5, 2]], 14, R, { bevel: 1 });
  TX(sg, 5, 12, 6, 0, R, 6, 12);
  c.setSlide([20 * MM, 38 * MM, -150 * MM]);
  // empunhadura de baquelite com sulcos e guarda-mato estampado
  pistolGrip(g, FIN.plum, { z: 2, y: 0, h: 100, d: 40, k: 0.34, w: 30, grooves: 3 });
  for (let i = 0; i < 6; i++) B(g, 31, -30 - i * 11, -27 - i * 11, 22 + i * 4, 42 + i * 4, 0x3e1610, 0, 0.3);
  guard(g, R, -70, 2, 0, 32, 12);
  B(g, 12, -6, 0, -80, -66, R, 0, 0.8); // retém do carregador
  // carregador
  curvedMag(mg, R, { d: 66, len: 205, curve: 62, w: 28, ribs: 3 });
  c.setMag([0, 0, -102 * MM]);
  // bloco da alça de mira e alça tangente
  P(g, [[-238, 22], [-182, 22], [-182, 60], [-196, 72, 2], [-232, 68, 2], [-238, 60]], 30, R, { bevel: 1 });
  P(g, [[-232, 68], [-188, 70], [-190, 75, 1], [-230, 73, 1]], 20, R, { bevel: 0.6 });
  B(g, 18, 72, 80, -200, -192, R, 0, 0.6);
  // guarda-mão inferior com apoios para os dedos e superior sobre o tubo
  P(g, [[-238, 50], [-402, 50], [-404, 30, 4], [-396, 12, 6], [-380, 8, 8], [-330, 12, 10], [-300, 6, 12], [-260, 10, 8], [-238, 16, 4]], 46, W,
    { keel: { y: 24, s: 0.84 }, bevel: 2.2 });
  for (const z of [-245, -398]) P(g, [[z - 4, 8], [z + 4, 8], [z + 4, 52], [z - 4, 52]], 48, R, { bevel: 0.8 });
  P(g, [[-246, 52], [-396, 52], [-394, 64, 6], [-376, 72, 8], [-264, 72, 8], [-248, 64, 6]], 32, W, { crown: { y: 62, s: 0.82 }, bevel: 1.6 });
  slots(g, -360, -280, 54, 60, 3, 30, 0.35);
  // tubo e bloco de gases, cano, massa de mira, freio e vareta
  T(g, 9, -440, -396, 63, R, 16);
  P(g, [[-404, 28], [-440, 28], [-452, 52, 6], [-450, 72, 6], [-430, 74, 4], [-404, 70]], 26, R, { bevel: 1.4 });
  T(g, 10.5, -540, -182, by, R, 18);
  T(g, 9, -555, -540, by, R, 18);
  P(g, [[-500, 28], [-532, 28], [-536, 50, 4], [-528, 56], [-504, 56]], 24, R, { bevel: 1.2 });
  for (const x of [-9, 9]) P(g, [[-512, 54], [-528, 54], [-526, 84, 3], [-514, 84, 3]], 4, R, { x, bevel: 0.6 });
  TY(g, 1.8, 54, 82, -520, R, 8);
  P(g, [[-580, 28], [-555, 28], [-555, 52], [-588, 52, 3]], 22, R, { bevel: 1.2, keel: { y: 34, s: 0.8 } });
  muzzleBore(g, 4, -588, by, R);
  T(g, 3, -548, -410, 24, R, 8);
  P(g, [[-480, 22], [-500, 22], [-500, 12, 2], [-480, 12, 2]], 10, R, { bevel: 0.8 }); // ressalto da baioneta
  // coronha de madeira com soleira de aço
  P(g, [[70, 48], [300, 22, 2], [302, -112, 4], [270, -100, 16], [150, -44, 30], [100, -22, 14], [70, -2, 2]], 40, W,
    { bevel: 2.6, crown: { y: 10, s: 0.9 } });
  P(g, [[298, 24], [306, 24, 2], [308, -114, 3], [300, -114]], 44, R, { bevel: 1 });
  TX(g, 3.4, 41, 286, -20, R, 0, 10);
  anchors(c, [-590, by], [34, -45], [-320, 12]);
}

// ------------------------------------------------------------------ plataforma AR-15 (M4A4 e M4A1-S)
// Inferior de alumínio com poço do carregador alargado, superior flat-top com trilho, assistente de
// fechamento, janela de ejeção com tampa, alavanca T, tubo do amortecedor e coronha retrátil de 6 posições.
function arLower(c: BuildCtx, col: number) {
  const { g, sg, mg } = c;
  const A = FIN.anod;
  // inferior
  P(g, [[-104, 32], [62, 32], [62, 14, 3], [50, 0], [8, 0], [-28, 0], [-36, -30, 2], [-98, -30, 2], [-104, -4, 3]], 22, A, { bevel: 1.2 });
  P(g, [[-102, -24], [-32, -24], [-30, -32, 1], [-100, -32, 1]], 26, A, { bevel: 1 }); // boca do poço alargada
  B(g, 25, 4, 20, -100, -86, A, 0, 1); // ressalto do pino frontal
  TX(g, 2.6, 24, -95, 25, FIN.blued, 0, 10); TX(g, 2.6, 24, 46, 25, FIN.blued, 0, 10);
  TX(g, 5, 4, -18, 17, A, 12.5, 12); // botão do retém (direita)
  P(g, [[-14, 18], [2, 18, 2], [4, 26, 2], [-12, 28, 2]], 3, A, { x: -12.5, bevel: 0.6 }); // retém do ferrolho (esq.)
  P(g, [[16, 18], [30, 14, 2], [32, 22, 2], [18, 24]], 3, FIN.bluedLight, { x: -12, bevel: 0.5 }); // seletor
  pistolGrip(g, FIN.poly, { z: 8, y: 0, h: 98, d: 34, k: 0.44, w: 28, nub: true });
  guard(g, A, -30, 8, 0, 26, 10, FIN.blued);
  // superior
  P(g, [[-112, 32], [62, 32], [62, 58], [-112, 58]], 24, col, { bevel: 1.4, crown: { y: 50, s: 0.92 } });
  rail(g, -110, 58, 58, col, 21);
  B(g, 1, 38, 52, -60, -4, DARK, 12.2, 0.1); // janela de ejeção
  B(g, 1.2, 37, 53, -62, -2, A, 12.6, 0.3); // tampa aberta? (fechada, rebaixada)
  B(g, 1, 52, 55, -62, -2, DARK, 12.9, 0);
  // assistente de fechamento (direita, inclinado) e protuberância da tampa
  P(g, [[10, 40], [40, 40, 3], [52, 56, 4], [22, 56, 2]], 10, col, { x: 14, bevel: 1 });
  TX(g, 6, 10, 46, 50, A, 20, 14);
  // alavanca de manejo em T (anima)
  P(sg, [[-4, -3], [16, -3, 2], [16, 3, 2], [-4, 3]], 34, A, { bevel: 1 });
  c.setSlide([0, 55 * MM, 62 * MM]);
  // tubo do amortecedor e coronha retrátil
  T(g, 15, 60, 228, 47, A, 18);
  B(g, 6, 22, 32, 60, 120, A, 0, 1); // trilho da alavanca de ajuste
  // coronha M4: corpo em cunha sobre o tubo, alavanca de ajuste embaixo e soleira de borracha
  P(g, [[160, 64, 3], [288, 66, 3], [296, 58, 3], [298, -36, 3], [286, -40, 2], [272, -32], [214, 6, 10], [176, 28, 6], [160, 30, 4]], 36, FIN.poly,
    { bevel: 2.2, crown: { y: 50, s: 0.84 } });
  P(g, [[230, 16], [250, 4, 3], [256, 8, 2], [238, 20]], 30, FIN.poly, { bevel: 1 });
  P(g, [[294, 64], [308, 64, 4], [308, -38, 4], [294, -42]], 40, FIN.rubber, { bevel: 2 });
  // carregador STANAG de alumínio, levemente curvo
  curvedMag(mg, FIN.anodGray, { d: 62, len: 178, curve: 18, w: 23 });
  c.setMag([0, -2 * MM, -66 * MM]);
}

/** M4A4: carabina com guarda-mão de 4 trilhos, massa de mira em A, quebra-chamas de gaiola. */
export function m4a1(c: BuildCtx) {
  const { g } = c;
  const A = FIN.anod, by = 46;
  arLower(c, A);
  // guarda-mão quadrado de 4 trilhos e anel delta
  T(g, 21, -124, -112, by, A, 20);
  P(g, [[-124, 24], [-300, 24], [-300, 70], [-124, 70]], 40, A, { bevel: 2.4, crown: { y: 64, s: 0.8 }, keel: { y: 30, s: 0.8 } });
  rail(g, -296, -128, 70, A, 21);
  for (const x of [-1, 1]) for (let z = -290; z < -134; z += 10) B(g, 3, 38, 56, z, z + 5, A, x * 21.5, 0.4);
  for (let z = -290; z < -134; z += 10) B(g, 21, 18, 22.5, z, z + 5, A, 0, 0.4);
  // alça rebatível no trilho
  P(g, [[30, 65], [52, 65], [50, 82, 2], [36, 84, 2]], 18, A, { bevel: 1 });
  TX(g, 4, 12, 44, 80, FIN.blued, 0, 10);
  // massa de mira em A e cano com degrau do lança-granadas
  P(g, [[-304, 34], [-336, 34], [-336, 54], [-330, 98, 3], [-322, 104, 2], [-312, 104, 2], [-306, 98, 3], [-304, 58]], 18, FIN.blued, { bevel: 1, holes: [[[-314, 62], [-326, 62], [-326, 94, 3], [-314, 94, 3]]] });
  B(g, 22, 34, 46, -310, -330, FIN.blued, 0, 1);
  TY(g, 1.6, 90, 104, -320, FIN.blued, 8);
  T(g, 8, -440, -300, by, FIN.blued, 16);
  T(g, 7, -380, -372, by, FIN.blued, 14, 8);
  // quebra-chamas A2 (gaiola)
  T(g, 11, -480, -440, by, FIN.blued, 16);
  for (const a of [0, 1, 2, 3, 4]) {
    const ang = (a / 5) * Math.PI * 2 - Math.PI / 2;
    if (a === 0) continue;
    P(g, [[-474, by - 2], [-450, by - 2], [-450, by + 2], [-474, by + 2]], 2, DARK, { x: Math.cos(ang) * 11, bevel: 0 });
  }
  muzzleBore(g, 4, -482, by, FIN.blued);
  anchors(c, [-484, by], [40, -45], [-230, 22]);
}

/** M4A1-S: cano mais longo, guarda-mão de trilho fino, bloco de gases baixo e silenciador. */
export function m4a1s(c: BuildCtx) {
  const { g } = c;
  const A = FIN.anod, by = 46;
  arLower(c, A);
  T(g, 21, -124, -112, by, A, 20);
  // guarda-mão longo de trilho livre (seção octogonal) com fendas
  P(g, [[-124, 22], [-350, 22], [-350, 70], [-124, 70]], 38, A, { bevel: 3, crown: { y: 60, s: 0.78 }, keel: { y: 32, s: 0.78 } });
  rail(g, -346, -128, 70, A, 21);
  slots(g, -330, -150, 34, 54, 7, 38, 0.5);
  // miras rebatíveis
  P(g, [[30, 65], [52, 65], [50, 82, 2], [36, 84, 2]], 18, A, { bevel: 1 });
  P(g, [[-330, 75], [-344, 75], [-342, 94, 2], [-334, 96, 2]], 14, A, { bevel: 1 });
  T(g, 8.5, -400, -350, by, FIN.blued, 16);
  if (suppressorOn()) {
    // silenciador de 38 mm com acoplador
    T(g, 12, -415, -396, by, FIN.blued, 16);
    T(g, 19, -600, -415, by, FIN.anod, 26);
    T(g, 17.5, -608, -600, by, FIN.anod, 26, 19);
    for (const z of [-430, -436]) T(g, 19.4, z - 1.5, z, by, FIN.anodGray, 26);
    muzzleBore(g, 5, -608, by, FIN.anod);
    anchors(c, [-610, by], [40, -45], [-240, 22]);
  } else {
    T(g, 9.5, -414, -400, by, FIN.blued, 14);
    for (let z = -412; z < -402; z += 2.4) T(g, 10, z, z + 1, by, FIN.blued, 14);
    muzzleBore(g, 4, -414, by, FIN.blued);
    anchors(c, [-416, by], [40, -45], [-240, 22]);
  }
}

// ------------------------------------------------------------------ IWI Galil ARM/AR (5,56)
// Receptor fresado alto, alavanca de manejo dobrada para cima, alça em L, guarda-mão de polímero com fendas,
// bloco de gases com massa de mira alta, coronha esqueleto rebatível, carregador curvo de 35.
export function galil(c: BuildCtx) {
  const { g, sg, mg } = c;
  const R = FIN.park, by = 44;
  P(g, [[-232, 0, 2], [68, 0, 2], [74, 8], [74, 62], [-232, 62]], 38, R, { bevel: 1.4 });
  P(g, [[-210, 60], [76, 60], [76, 68, 3], [64, 74, 4], [-190, 74, 4], [-210, 66, 2]], 34, R, { crown: { y: 66, s: 0.85 }, bevel: 1 });
  B(g, 1, 32, 54, -140, -60, DARK, 18.6, 0.1);
  P(g, [[60, 74], [76, 74], [74, 96, 2], [62, 96, 2]], 16, R, { bevel: 1 }); // alça em L
  P(g, [[-110, 42], [36, 34, 2], [50, 32, 3], [50, 24, 3], [40, 26], [-110, 38, 2]], 2.4, FIN.bluedLight, { x: 19.6, bevel: 0.5 });
  pins(g, 38, [[-218, 14, 2.2], [-218, 44, 2.2], [56, 16, 2], [56, 44, 2]], R);
  // alavanca de manejo dobrada para cima (anima)
  P(sg, [[-6, -4], [6, -4, 2], [6, 4, 2], [-6, 4]], 12, R, { bevel: 1 });
  P(sg, [[-4, 2], [4, 2], [6, 30, 3], [-2, 32, 3]], 8, R, { x: 8, bevel: 1 });
  c.setSlide([22 * MM, 44 * MM, -120 * MM]);
  pistolGrip(g, FIN.poly, { z: 4, y: 0, h: 100, d: 38, k: 0.38, w: 30, grooves: 2 });
  guard(g, R, -64, 4, 0, 32, 12);
  curvedMag(mg, FIN.park, { d: 66, len: 196, curve: 50, w: 28, ribs: 2 });
  c.setMag([0, 0, -104 * MM]);
  // guarda-mão de polímero com fendas e tampa superior
  P(g, [[-232, 62], [-430, 62], [-436, 50, 4], [-432, 14, 8], [-412, 6, 6], [-252, 6, 6], [-232, 14, 4]], 50, FIN.poly, { bevel: 2.4, keel: { y: 24, s: 0.84 }, crown: { y: 52, s: 0.82 } });
  slots(g, -410, -260, 22, 42, 6, 50, 0.45);
  // bloco de gases, massa de mira alta com proteção, cano e quebra-chamas
  T(g, 9, -470, -430, 66, R, 14);
  P(g, [[-436, 26], [-472, 26], [-476, 72, 4], [-440, 74, 4]], 28, R, { bevel: 1.4 });
  for (const x of [-9, 9]) P(g, [[-450, 72], [-470, 72], [-468, 108, 3], [-452, 108, 3]], 4, R, { x, bevel: 0.6 });
  TY(g, 1.8, 72, 104, -460, R, 8);
  T(g, 9.5, -640, -232, by, R, 16);
  T(g, 11.5, -678, -640, by, R, 16);
  slots(g, -672, -646, by - 3, by + 3, 3, 23, 0.4);
  muzzleBore(g, 4, -680, by, R);
  // coronha esqueleto rebatível
  B(g, 30, 10, 50, 74, 96, R, 0, 2);
  P(g, [[96, 46], [330, 34, 6], [334, -96, 6], [320, -100, 4], [296, -92], [96, 4, 4]], 20, R,
    { bevel: 1.6, holes: [[[118, 34], [312, 24, 6], [314, -82, 6], [300, -84, 4], [118, 14, 4]]] });
  P(g, [[324, 36], [340, 36, 4], [340, -100, 4], [324, -104]], 34, FIN.rubber, { bevel: 2 });
  anchors(c, [-682, by], [38, -45], [-330, 6]);
}

// ------------------------------------------------------------------ FAMAS F1 (5,56, bullpup)
// Alça de transporte longa com as miras, corpo de polímero, guarda-mato que cobre a mão inteira, carregador
// reto atrás da empunhadura, bipé rebatido, coronha com soleira de borracha.
export function famas(c: BuildCtx) {
  const { g, sg, mg } = c;
  const PO = FIN.poly, M = FIN.blued, by = 36;
  // corpo: da frente do guarda-mão até a soleira
  P(g, [[-300, 18, 6], [-300, 58, 6], [-120, 62], [380, 62, 4], [388, 50, 2], [392, -88, 4], [378, -96, 4], [320, -60, 10], [200, -10, 8], [80, 0], [-70, 0], [-110, 10, 8], [-250, 10, 6]], 50, PO,
    { bevel: 2.6, crown: { y: 50, s: 0.85 }, keel: { y: -20, s: 0.86 } });
  slots(g, -280, -140, 22, 44, 5, 50, 0.5);
  // alça de transporte com fendas e as miras
  P(g, [[-282, 60], [-250, 60], [-230, 96, 8], [90, 96, 6], [120, 60], [160, 60], [150, 112, 6], [100, 124, 6], [-246, 124, 6], [-286, 92, 8]], 30, PO,
    { bevel: 2.2, holes: [[[-210, 72], [100, 72], [100, 102, 6], [-210, 102, 6]]] });
  P(g, [[-270, 124], [-250, 124], [-252, 138, 2], [-268, 138, 2]], 14, PO, { bevel: 1 });
  P(g, [[110, 124], [140, 124], [138, 140, 2], [114, 140, 2]], 20, PO, { bevel: 1 });
  // alavanca de manejo sob a alça (anima)
  P(sg, [[-14, -4], [14, -4, 3], [14, 4, 3], [-14, 4]], 10, M, { bevel: 1 });
  c.setSlide([0, 70 * MM, -40 * MM]);
  // empunhadura, guarda-mato longo e gatilho
  pistolGrip(g, PO, { z: -10, y: 0, h: 96, d: 40, k: 0.25, w: 30, grooves: 2 });
  P(g, [[-118, 6], [-104, 6], [-96, -78, 10], [0, -96, 6], [34, -96, 4], [30, -86], [-2, -86, 4], [-86, -70, 8], [-94, 4]], 12, PO, { bevel: 1.2 });
  P(g, [[-50, 0], [-40, 0], [-34, -18, 4], [-38, -30, 2], [-44, -28], [-46, -14, 4]], 6, M, { bevel: 0.6 });
  // poço e carregador atrás da empunhadura (reto, 25 tiros)
  B(g, 30, -10, 0, 90, 170, PO, 0, 2);
  P(mg, [[-34, 4], [34, 4], [32, -120, 2], [-34, -120, 2]], 23, FIN.anodGray, { bevel: 1.4 });
  P(mg, [[-36, -120], [36, -120], [36, -128, 2], [-36, -128, 2]], 26, FIN.anodGray, { bevel: 1 });
  c.setMag([0, -6 * MM, 130 * MM]);
  // bipé rebatido junto ao corpo
  for (const x of [-27, 27]) P(g, [[-290, 30], [-110, 22], [-110, 16, 2], [-290, 24, 2]], 3, M, { x, bevel: 0.6 });
  // cano e quebra-chamas com anéis do lança-granadas
  T(g, 9, -440, -300, by, M, 16);
  T(g, 12, -420, -340, by, M, 16);
  for (let z = -410; z < -350; z += 12) T(g, 12.6, z, z + 3, by, M, 16);
  T(g, 10, -470, -440, by, M, 16);
  slots(g, -466, -446, by - 3, by + 3, 2, 20, 0.5);
  muzzleBore(g, 4, -472, by, M);
  anchors(c, [-474, by], [20, -45], [-60, -80]);
}

// ------------------------------------------------------------------ SIG SG 553 (5,56)
// Receptor de aço com ranhura do pistão, alavanca de manejo à direita, guarda-mão de polímero alto,
// luneta compacta sobre o receptor, coronha esqueleto rebatível, carregador curvo.
export function sg553(c: BuildCtx) {
  const { g, sg, mg } = c;
  const R = FIN.blued, PO = FIN.poly, by = 42;
  P(g, [[-200, 0, 2], [60, 0, 2], [66, 8], [66, 58, 2], [-200, 58]], 34, R, { bevel: 1.4, crown: { y: 50, s: 0.86 } });
  B(g, 1, 32, 52, -150, -60, DARK, 16.6, 0.1);
  B(g, 1.2, 46, 52, -170, 40, DARK, 16.8, 0);
  P(g, [[-100, 40], [30, 34, 2], [44, 32, 3], [44, 24, 3], [34, 26], [-100, 36, 2]], 2.4, FIN.bluedLight, { x: 17.6, bevel: 0.5 });
  pins(g, 34, [[-190, 12, 2], [-190, 40, 2], [52, 14, 2], [52, 40, 2]], R);
  // alavanca de manejo do pistão à direita (anima)
  P(sg, [[-6, -4], [8, -4, 2], [10, 6, 3], [-6, 6, 2]], 16, R, { bevel: 1 });
  c.setSlide([24 * MM, 46 * MM, -190 * MM]);
  pistolGrip(g, PO, { z: 4, y: 0, h: 98, d: 38, k: 0.4, w: 29, grooves: 2 });
  guard(g, R, -62, 4, 0, 30, 12);
  curvedMag(mg, FIN.polyGray, { d: 64, len: 178, curve: 34, w: 26 });
  c.setMag([0, 0, -100 * MM]);
  // trilho e luneta compacta (tipo Aimpoint/acog)
  rail(g, -150, 50, 58, R, 21);
  P(g, [[-130, 64], [10, 64], [12, 74, 2], [-132, 74, 2]], 24, R, { bevel: 1 });
  scopeMM(g, -60, 100, 150, 74, FIN.blued, { r: 15, obj: 21 });
  // guarda-mão alto de polímero, tubo de gases e cano
  P(g, [[-200, 58], [-380, 58], [-388, 46, 6], [-384, 6, 8], [-210, 6, 6], [-200, 14, 4]], 48, PO, { bevel: 2.6, keel: { y: 24, s: 0.8 }, crown: { y: 48, s: 0.85 } });
  slots(g, -370, -220, 18, 40, 5, 48, 0.5);
  T(g, 8, -430, -380, 60, R, 14);
  P(g, [[-384, 26], [-420, 26], [-424, 70, 4], [-390, 70, 4]], 24, R, { bevel: 1.2 });
  P(g, [[-404, 70], [-418, 70], [-416, 96, 3], [-406, 96, 3]], 14, R, { bevel: 0.8 });
  T(g, 9, -520, -200, by, R, 16);
  T(g, 11, -556, -520, by, R, 16);
  slots(g, -550, -526, by - 3, by + 3, 3, 22, 0.4);
  muzzleBore(g, 4, -558, by, R);
  // coronha esqueleto
  B(g, 30, 10, 50, 66, 86, R, 0, 2);
  P(g, [[86, 50], [300, 42, 6], [304, -88, 6], [288, -92, 4], [270, -86], [86, 6, 4]], 22, PO,
    { bevel: 1.8, holes: [[[108, 38], [284, 30, 6], [286, -72, 6], [272, -74, 4], [108, 16, 4]]] });
  P(g, [[296, 44], [312, 44, 4], [312, -92, 4], [296, -96]], 34, FIN.rubber, { bevel: 2 });
  anchors(c, [-560, by], [38, -45], [-300, 8]);
}

// ------------------------------------------------------------------ Steyr AUG A1 (5,56, bullpup)
// Corpo de polímero verde com alça-luneta 1,5× integrada, guarda-mato fechado de mão inteira,
// punho dianteiro rebatível, carregador translúcido atrás da empunhadura, cano com quebra-chamas.
export function aug(c: BuildCtx) {
  const { g, sg, mg } = c;
  const PO = FIN.polyOd, M = FIN.blued, by = 34;
  // corpo (coronha) — curva de baixo até a soleira
  P(g, [[-150, 10, 6], [-150, 56, 6], [380, 60, 6], [400, 44, 4], [404, -84, 6], [388, -96, 4], [330, -84, 10], [240, -40, 20], [120, -6, 10], [-20, 0, 4], [-130, 4, 6]], 52, PO,
    { bevel: 3, crown: { y: 44, s: 0.82 }, keel: { y: -10, s: 0.84 } });
  B(g, 54, 14, 20, 220, 330, FIN.blued, 0, 0); // emenda da tampa traseira
  // alça-luneta integrada
  P(g, [[-150, 56], [-110, 56], [-90, 70, 6], [60, 70, 6], [80, 56], [110, 56], [104, 92, 8], [-130, 92, 8]], 28, M, { bevel: 2.2, holes: [[[-80, 62], [56, 62], [56, 80, 4], [-80, 80, 4]]] });
  T(g, 20, -140, 100, 110, M, 22);
  T(g, 24, -160, -136, 110, M, 22, 20);
  T(g, 22, 96, 116, 110, M, 22);
  T(g, 20.5, -161.5, -160, 110, 0x1f4f86, 20);
  T(g, 18, 116, 117.5, 110, 0x1f4f86, 18);
  // alavanca de manejo (anima)
  P(sg, [[-8, -4], [8, -4, 2], [8, 4, 2], [-8, 4]], 16, M, { bevel: 1 });
  c.setSlide([-26 * MM, 44 * MM, -60 * MM]);
  // empunhadura e guarda-mato de mão inteira
  pistolGrip(g, PO, { z: -6, y: 4, h: 96, d: 42, k: 0.2, w: 32, grooves: 2 });
  // guarda-mato fechado: do punho dianteiro rebatível até a base da empunhadura
  P(g, [[-176, 10], [-128, 10], [-126, -64, 6], [10, -78, 8], [40, -84, 6], [44, -98, 6], [-150, -100, 10], [-178, -86, 8]], 16, PO,
    { bevel: 1.6, holes: [[[-118, -2], [-4, -2], [2, -66, 6], [-116, -56, 6]]] });
  P(g, [[-176, 10], [-136, 10], [-134, -40, 6], [-150, -98, 8], [-178, -86, 8]], 30, PO, { bevel: 2.2 });
  for (let y = -20; y > -80; y -= 12) B(g, 31, y - 3, y, -172, -140, 0x3d4230, 0, 0.3);
  P(g, [[-60, 4], [-50, 4], [-44, -14, 4], [-48, -26, 2], [-54, -24], [-56, -10, 4]], 6, M, { bevel: 0.6 });
  // carregador translúcido atrás da empunhadura
  P(mg, [[-34, 4], [34, 4], [28, -120, 2], [-36, -118, 2]], 22, 0x55595e, { bevel: 1.4 });
  P(mg, [[-38, -118], [30, -120], [30, -128, 2], [-38, -126, 2]], 26, PO, { bevel: 1 });
  c.setMag([0, -2 * MM, 120 * MM]);
  // cano com bloco de gases e quebra-chamas
  T(g, 12, -230, -150, by, M, 16);
  P(g, [[-150, 18], [-200, 18], [-210, 56, 4], [-150, 56]], 34, M, { bevel: 1.6 });
  T(g, 9, -430, -230, by, M, 16);
  T(g, 11, -470, -430, by, M, 16);
  slots(g, -464, -436, by - 3, by + 3, 3, 22, 0.4);
  muzzleBore(g, 4, -472, by, M);
  anchors(c, [-474, by], [18, -45], [-156, -40]);
}
