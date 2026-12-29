import { FIN } from '../models';
import type { BuildCtx } from '../weaponCatalog';
import { anchors } from './pistols';
import { B, MM, P, T, TX, TY, guard, muzzleBore, pins, pistolGrip, rail, slots } from './kit';

const DARK = 0x0e0f10;

/** Telha (pump) com sulcos, em torno do tubo do depósito; geometria centrada no zero do grupo `sg`. */
function pump(sg: BuildCtx['g'], len: number, yTop: number, yBot: number, w: number, col: number, groove: number) {
  const h = len / 2;
  P(sg, [[-h, yTop, 4], [h, yTop, 4], [h + 4, (yTop + yBot) / 2, 6], [h, yBot, 6], [-h, yBot, 6], [-h - 4, (yTop + yBot) / 2, 6]], w, col,
    { bevel: 2.4, keel: { y: (yTop + yBot) / 2, s: 0.86 } });
  for (let z = -h + 14; z < h - 10; z += 16) B(sg, w + 1, yBot + 6, yTop - 8, z, z + 5, groove, 0, 0.4);
}

// ------------------------------------------------------------------ Benelli Nova (calibre 12, pump)
// Receptor e coronha numa peça de polímero com painéis texturizados, cano liso com massa de mira de bolinha,
// tubo do depósito com tampa, telha nervurada.
export function nova(c: BuildCtx) {
  const { g, sg } = c;
  const PO = FIN.poly, by = 50;
  // receptor + coronha (uma peça)
  P(g, [[-136, 4, 4], [-136, 60, 6], [70, 66, 6], [110, 58], [394, 46, 6], [400, 36], [402, -110, 6], [384, -116, 4], [300, -90, 20], [160, -44, 18],
    [100, -40, 14], [76, -86, 10], [56, -96, 8], [32, -90, 6], [24, -34, 10], [6, -4], [-110, 0, 6]], 44, PO,
    { bevel: 2.8, crown: { y: 50, s: 0.84 }, keel: { y: -20, s: 0.9 } });
  for (const x of [-1, 1]) P(g, [[30, -14], [68, -14], [66, -74, 6], [44, -82, 6], [34, -40, 6]], 3, FIN.grip, { x: x * 21.6, bevel: 0.6 });
  for (const x of [-1, 1]) P(g, [[-110, 12], [40, 12], [40, 44, 4], [-110, 44, 4]], 2, FIN.grip, { x: x * 21.6, bevel: 0.6 });
  B(g, 1, 20, 44, -120, -60, DARK, 22.2, 0.1);
  P(g, [[396, 44], [410, 44, 4], [410, -112, 4], [396, -116]], 46, FIN.rubber, { bevel: 2 });
  guard(g, PO, -40, 18, 4, 30, 14, FIN.blued);
  // cano, depósito, massa de mira e tampa
  T(g, 11, -600, -136, by, FIN.blued, 16);
  muzzleBore(g, 9, -602, by, FIN.blued);
  TY(g, 2.2, by + 10, by + 15, -592, FIN.polish, 10);
  T(g, 13, -500, -136, 22, FIN.blued, 16);
  T(g, 14, -520, -500, 22, PO, 16);
  B(g, 10, 22, 44, -508, -496, FIN.blued, 0, 1); // braçadeira cano–depósito
  // telha (anima)
  pump(sg, 180, 44, -4, 50, PO, FIN.polyGray);
  c.setSlide([0, 0, -300 * MM]);
  anchors(c, [-604, by], [50, -50], [-300, 0]);
}

// ------------------------------------------------------------------ Benelli M4 Super 90 (XM1014), calibre 12 semi
// Receptor de alumínio com trilho, alça em anel e massa com orelhas, dois pistões de gases sob o cano,
// telha de polímero, depósito tubular, empunhadura de pistola e coronha retrátil.
export function xm1014(c: BuildCtx) {
  const { g, sg } = c;
  const A = FIN.anod, PO = FIN.poly, by = 48;
  P(g, [[-152, 4, 4], [-152, 60, 6], [72, 60, 6], [76, 50], [76, 4]], 40, A, { bevel: 2, crown: { y: 50, s: 0.84 } });
  rail(g, -140, 64, 60, A, 21);
  B(g, 1, 20, 46, -120, -60, DARK, 20.2, 0.1);
  // alça em anel com orelhas
  for (const x of [-9, 9]) P(g, [[30, 66], [50, 66], [50, 90, 3], [32, 90, 3]], 4, A, { x, bevel: 0.6 });
  TX(g, 7, 6, 42, 84, A, 0, 14); TX(g, 3.4, 7, 42, 84, DARK, 0, 12);
  // alavanca de manejo (direita, anima)
  P(sg, [[-8, -6], [8, -6, 3], [8, 6, 3], [-8, 6]], 16, FIN.bluedLight, { bevel: 1.4 });
  c.setSlide([28 * MM, 34 * MM, -90 * MM]);
  // grupo do gatilho, empunhadura e guarda-mato
  P(g, [[-60, 4], [76, 4], [76, -10, 3], [-56, -12, 3]], 32, PO, { bevel: 1.6 });
  pistolGrip(g, PO, { z: 8, y: -8, h: 100, d: 42, k: 0.34, w: 30, grooves: 2 });
  guard(g, PO, -42, 8, -8, 26, 12, FIN.blued);
  // telha, pistões, cano, depósito
  P(g, [[-152, 6], [-340, 6], [-346, 20, 6], [-340, 42, 6], [-152, 42]], 46, PO, { bevel: 2.4, keel: { y: 20, s: 0.84 }, crown: { y: 34, s: 0.84 } });
  slots(g, -330, -170, 14, 34, 6, 46, 0.4);
  for (const x of [-12, 12]) T(g, 5, -380, -340, 30, A, 10, 5, x);
  T(g, 11, -560, -152, by, FIN.blued, 16);
  muzzleBore(g, 9, -562, by, FIN.blued);
  T(g, 13, -520, -340, 22, FIN.blued, 16);
  T(g, 14, -536, -520, 22, A, 16);
  P(g, [[-530, 56], [-552, 56], [-550, 74, 3], [-532, 74, 3]], 18, A, { bevel: 1, holes: [[[-535, 62], [-547, 62], [-547, 72], [-535, 72]]] });
  TY(g, 1.6, 58, 72, -541, FIN.dotRed, 8);
  // tubo e coronha retrátil
  T(g, 15, 76, 240, 44, A, 18);
  P(g, [[150, 62, 3], [356, 60, 3], [366, 50, 3], [366, -66, 4], [352, -72, 3], [330, -60], [260, -10, 10], [190, 24, 8], [150, 26, 4]], 40, PO,
    { bevel: 2.4, crown: { y: 40, s: 0.84 } });
  P(g, [[362, 58], [378, 58, 4], [378, -70, 4], [362, -74]], 44, FIN.rubber, { bevel: 2 });
  anchors(c, [-564, by], [44, -50], [-250, 10]);
}

// ------------------------------------------------------------------ Remington 870 serrada (Sawed-Off)
// Receptor de aço oxidado, cano e depósito cortados curtos, telha de madeira com sulcos e a coronha
// serrada virando empunhadura de pistola de madeira.
export function sawedoff(c: BuildCtx) {
  const { g, sg } = c;
  const R = FIN.blued, W = FIN.walnutLight, by = 52;
  P(g, [[-150, 2, 3], [56, 2, 3], [60, 12], [60, 64, 4], [40, 72, 6], [-150, 72, 4]], 36, R, { bevel: 1.6, crown: { y: 60, s: 0.86 } });
  B(g, 1, 30, 58, -120, -50, DARK, 18.2, 0.1);
  B(g, 30, 0, 4, -120, -40, DARK, 0, 0.2); // janela de carregamento
  pins(g, 36, [[-10, 14, 2.4], [30, 14, 2.4]], R);
  // cano cortado com bolinha, depósito encurtado e braçadeira
  T(g, 14, -320, -150, by, R, 18);
  muzzleBore(g, 10.5, -322, by, R);
  TY(g, 2.4, by + 13, by + 18, -312, FIN.brass, 10);
  T(g, 13.5, -300, -150, 20, R, 16);
  T(g, 12, -308, -300, 20, R, 16, 13.5);
  // telha de madeira (anima)
  pump(sg, 150, 40, -6, 52, W, FIN.walnut);
  c.setSlide([0, 0, -238 * MM]);
  // empunhadura de madeira (coronha serrada) e guarda-mato
  P(g, [[56, 66], [82, 54, 6], [104, -26, 10], [100, -92, 8], [70, -100, 8], [46, -56, 12], [20, -6, 6], [56, 2]], 36, W, { bevel: 2.6, crown: { y: 20, s: 0.9 } });
  P(g, [[94, -26], [108, -26], [106, -94, 3], [96, -94]], 34, FIN.walnut, { bevel: 1.6 });
  guard(g, R, -54, 16, 2, 32, 12);
  anchors(c, [-324, by], [72, -50], [-238, -2]);
}

// ------------------------------------------------------------------ Techno Arms MAG-7 (calibre 12)
// Receptor compacto em caixa com trilho, carregador de cofre dentro da empunhadura, cano curto,
// telha sob o cano (sem coronha, como a versão compacta).
export function mag7(c: BuildCtx) {
  const { g, sg, mg } = c;
  const R = FIN.polyGray, M = FIN.blued, by = 52;
  P(g, [[-160, 2, 4], [90, 2, 4], [96, 12], [96, 82, 6], [-160, 82, 6]], 54, R, { bevel: 2.2, crown: { y: 72, s: 0.86 } });
  rail(g, -140, 70, 82, FIN.anod, 21);
  B(g, 1, 34, 62, -110, -40, DARK, 27.2, 0.1);
  // cano curto com braçadeira e capa perfurada
  T(g, 16, -316, -160, by, M, 18);
  muzzleBore(g, 11, -318, by, M);
  B(g, 40, 20, 70, -300, -286, M, 0, 1.4);
  // telha (anima)
  pump(sg, 120, 38, 0, 48, FIN.poly, FIN.polyGray);
  c.setSlide([0, 0, -224 * MM]);
  // empunhadura-poço grande e o carregador de cofre
  P(g, [[-6, 2], [70, 2], [80, -96, 6], [6, -96, 6]], 50, R, { bevel: 2.6 });
  for (let y = -16; y > -90; y -= 12) B(g, 51, y - 3, y, 0, 74, FIN.parkDark, 0, 0.3);
  guard(g, R, -64, -6, 2, 32, 14, M);
  P(mg, [[0, 0], [66, 0], [72, -110, 3], [6, -110, 3]], 42, FIN.anod, { bevel: 1.6 });
  P(mg, [[2, -110], [76, -110], [76, -120, 3], [2, -120, 3]], 48, FIN.anod, { bevel: 1.2 });
  c.setMag([0, -6 * MM, 2 * MM]);
  anchors(c, [-320, by], [40, -48], [-224, 14]);
}

/** Bipé rebatido sob o guarda-mão. */
function bipodFolded(g: BuildCtx['g'], z0: number, z1: number, y: number, col: number, x = 18) {
  B(g, 2 * x + 8, y - 6, y + 4, z0 - 6, z0 + 10, col, 0, 1);
  for (const s of [-1, 1]) {
    T(g, 4, z0, z1, y - 2, col, 8, 4, s * x);
    T(g, 6, z1 - 14, z1, y - 2, FIN.rubber, 8, 6, s * x);
  }
}

// ------------------------------------------------------------------ FN M249 (5,56, metralhadora leve)
// Receptor de chapa com tampa de alimentação, alça de transporte, protetor térmico, cilindro de gases,
// bipé rebatido, coronha de polímero e caixa de 200 cartuchos com a fita entrando pela esquerda.
export function m249(c: BuildCtx) {
  const { g, mg } = c;
  const R = FIN.park, PO = FIN.poly, by = 46;
  P(g, [[-170, 0, 3], [160, 0, 3], [168, 10], [168, 70, 4], [-170, 70, 4]], 52, R, { bevel: 1.6, crown: { y: 62, s: 0.9 } });
  // tampa de alimentação com alça de mira e trilho
  P(g, [[-150, 68], [70, 68], [90, 78, 4], [90, 88, 4], [-130, 92, 6], [-150, 82, 4]], 54, R, { bevel: 1.6, crown: { y: 84, s: 0.86 } });
  rail(g, -120, 40, 90, R, 21);
  P(g, [[70, 88], [92, 88], [92, 108, 3], [72, 108, 3]], 18, R, { bevel: 1 });
  pins(g, 52, [[-160, 20, 2.6], [150, 20, 2.6], [120, 40, 2.2]], R);
  B(g, 1, 24, 50, -90, -10, DARK, 26.2, 0.1);
  // bandeja da fita (lado esquerdo) e fita com cartuchos de latão
  P(g, [[-120, 52], [-60, 52], [-60, 64], [-120, 64]], 14, R, { x: -32, bevel: 1 });
  for (let i = 0; i < 4; i++) T(g, 4.2, -104, -76, 56 - i * 14, FIN.brass, 10, 4.2, -36 - i * 4);
  // empunhadura, guarda-mato
  pistolGrip(g, PO, { z: 60, y: 0, h: 98, d: 44, k: 0.3, w: 32, grooves: 2 });
  guard(g, R, 14, 60, 0, 30, 14, FIN.blued);
  // alça de transporte e protetor térmico
  P(g, [[-250, 70], [-226, 70], [-220, 110, 6], [-150, 116, 6], [-140, 104, 6], [-200, 100], [-206, 70]], 16, PO, { bevel: 1.8 });
  P(g, [[-470, 58], [-180, 58], [-180, 68, 4], [-470, 66, 4]], 30, R, { bevel: 1, crown: { y: 62, s: 0.7 } });
  slots(g, -460, -190, 58, 64, 9, 30, 0.4);
  // cano, cilindro de gases, guarda-mão inferior, bipé, massa de mira e quebra-chamas
  T(g, 11.5, -630, -170, by, FIN.blued, 16);
  T(g, 10, -430, -170, 18, R, 14);
  P(g, [[-170, 4], [-340, 4], [-346, -10, 6], [-336, -26, 8], [-180, -26, 6], [-170, -16]], 52, PO, { bevel: 2.4, keel: { y: -10, s: 0.86 } });
  for (let z = -330; z < -190; z += 18) B(g, 53, -22, -2, z, z + 6, FIN.polyGray, 0, 0.3);
  bipodFolded(g, -440, -250, 10, R);
  P(g, [[-588, 30], [-608, 30], [-606, 92, 3], [-592, 92, 3]], 14, R, { bevel: 1 });
  T(g, 13, -670, -630, by, R, 16);
  slots(g, -664, -636, by - 4, by + 4, 3, 26, 0.4);
  muzzleBore(g, 4, -672, by, R);
  // coronha de polímero
  P(g, [[168, 66], [430, 52, 6], [436, -96, 6], [420, -104, 4], [330, -76, 16], [230, -40, 14], [168, -10]], 44, PO,
    { bevel: 2.6, crown: { y: 20, s: 0.88 }, holes: [[[230, 26], [380, 20, 8], [380, -50, 10], [250, -16, 10]]] });
  P(g, [[430, 54], [444, 54, 4], [444, -100, 4], [430, -104]], 48, FIN.rubber, { bevel: 2 });
  // caixa de 200 cartuchos (anima no recarregar)
  P(mg, [[-70, 0], [70, 0], [70, -110, 6], [-70, -110, 6]], 70, FIN.od, { bevel: 2.4 });
  B(mg, 72, -40, -30, -60, 60, FIN.odDark, 0, 0.4);
  TX(mg, 6, 74, -50, -70, FIN.odDark, 0, 10);
  c.setMag([-20 * MM, -2 * MM, -60 * MM]);
  anchors(c, [-674, by], [86, -48], [-260, -14]);
}

// ------------------------------------------------------------------ IWI Negev (5,56, metralhadora leve)
// Receptor com trilho longo, guarda-mão de polímero com fendas, alça de transporte rebatida, bipé rebatido,
// cano com quebra-chamas, coronha esqueleto rebatível e caixa de fita sob o receptor.
export function negev(c: BuildCtx) {
  const { g, mg } = c;
  const R = FIN.park, PO = FIN.poly, by = 44;
  P(g, [[-160, 0, 3], [120, 0, 3], [126, 10], [126, 80, 4], [-160, 80, 4]], 50, R, { bevel: 1.6, crown: { y: 72, s: 0.88 } });
  rail(g, -150, 110, 80, R, 21);
  B(g, 1, 24, 56, -90, -10, DARK, 25.2, 0.1);
  pins(g, 50, [[-150, 20, 2.6], [110, 20, 2.6]], R);
  // alavanca de manejo (direita)
  P(g, [[-60, 40], [-40, 40, 3], [-40, 52, 3], [-60, 52]], 14, R, { x: 30, bevel: 1 });
  pistolGrip(g, PO, { z: 30, y: 0, h: 98, d: 44, k: 0.3, w: 32, grooves: 3 });
  guard(g, R, -16, 30, 0, 30, 14, FIN.blued);
  // guarda-mão de polímero com fendas
  P(g, [[-160, 66], [-420, 66], [-428, 52, 6], [-422, 6, 8], [-400, -4, 6], [-180, -4, 6], [-160, 6]], 56, PO,
    { bevel: 2.6, crown: { y: 56, s: 0.84 }, keel: { y: 14, s: 0.84 } });
  slots(g, -400, -190, 20, 48, 8, 56, 0.45);
  // alça de transporte rebatida e bipé rebatido
  P(g, [[-360, 66], [-200, 66], [-206, 78, 4], [-354, 78, 4]], 14, R, { bevel: 1.4 });
  bipodFolded(g, -420, -240, -10, R, 22);
  // cano, massa de mira e quebra-chamas
  T(g, 11, -700, -420, by, FIN.blued, 16);
  P(g, [[-640, 30], [-660, 30], [-658, 84, 3], [-644, 84, 3]], 14, R, { bevel: 1 });
  T(g, 13, -740, -700, by, R, 16);
  slots(g, -734, -706, by - 4, by + 4, 3, 26, 0.4);
  muzzleBore(g, 4, -742, by, R);
  // coronha esqueleto rebatível
  B(g, 34, 20, 70, 126, 146, R, 0, 2);
  P(g, [[146, 70], [420, 56, 6], [424, -86, 6], [408, -94, 4], [392, -78], [146, 18, 4]], 24, PO,
    { bevel: 2, holes: [[[172, 58], [400, 44, 6], [404, -62, 6], [392, -66, 4], [172, 30, 4]]] });
  P(g, [[416, 58], [432, 58, 4], [432, -92, 4], [416, -96]], 40, FIN.rubber, { bevel: 2 });
  // caixa de fita (anima no recarregar)
  P(mg, [[-64, 0], [64, 0], [64, -100, 6], [-64, -100, 6]], 64, FIN.polyGray, { bevel: 2.4 });
  B(mg, 66, -34, -26, -54, 54, FIN.poly, 0, 0.4);
  c.setMag([-16 * MM, -2 * MM, -70 * MM]);
  anchors(c, [-744, by], [56, -48], [-300, -2]);
}
