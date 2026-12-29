import { FIN } from '../models';
import type { BuildCtx } from '../weaponCatalog';
import { anchors } from './pistols';
import { B, MM, P, T, TX, TY, curvedMag, guard, muzzleBore, pins, pistolGrip, rail, slots } from './kit';

const DARK = 0x0e0f10;

/** Cano roscado com anéis da rosca. */
function thread(g: BuildCtx['g'], z0: number, z1: number, y: number, r: number, col: number) {
  T(g, r, z1, z0, y, col, 14);
  for (let z = z1 + 1; z < z0 - 1; z += 2.4) T(g, r + 0.6, z, z + 1, y, col, 14);
  muzzleBore(g, r * 0.55, z1, y, col);
}

// ------------------------------------------------------------------ Ingram MAC-10 (.45 ACP)
// Receptor de chapa em caixa, ferrolho aberto com o botão de manejo em cima (com fenda), carregador dentro da
// empunhadura, cano roscado curto, alça de nylon na frente para a outra mão e coronha de arame recolhida.
export function mac10(c: BuildCtx) {
  const { g, sg, mg } = c;
  const R = FIN.park, by = 42;
  P(g, [[-150, 4, 3], [104, 4, 3], [104, 64, 4], [-150, 64, 4]], 50, R, { bevel: 1.8, crown: { y: 56, s: 0.88 } });
  // fenda do botão de manejo, alça e massa de mira com orelhas
  B(g, 8, 63, 65.4, -110, 20, DARK, 0, 0);
  for (const x of [-9, 9]) { P(g, [[70, 62], [92, 62], [92, 80, 2], [74, 80, 2]], 4, R, { x, bevel: 0.6 }); P(g, [[-140, 62], [-124, 62], [-124, 80, 2], [-138, 80, 2]], 4, R, { x, bevel: 0.6 }); }
  TY(g, 2, 62, 78, -132, R, 8);
  B(g, 1, 30, 52, -90, -40, DARK, 25.6, 0.1);
  pins(g, 50, [[-130, 18, 2.4], [80, 18, 2.4], [-30, 18, 2]], R);
  // botão de manejo (anima)
  TY(sg, 7, 0, 14, 0, FIN.blued, 14);
  TY(sg, 8, 12, 16, 0, FIN.blued, 14);
  c.setSlide([0, 62 * MM, -80 * MM]);
  // empunhadura-poço com o carregador
  P(g, [[-14, 4], [40, 4], [46, -112, 4], [-2, -112, 4]], 40, R, { bevel: 2 });
  for (let y = -20; y > -110; y -= 9) B(g, 41, y - 3, y, -6, 40, FIN.parkDark, 0, 0.3);
  guard(g, R, -82, -16, 4, 34, 12, FIN.blued);
  P(mg, [[-8, 0], [36, 0], [40, -132, 2], [-4, -132, 2]], 30, FIN.blued, { bevel: 1.2 });
  P(mg, [[-6, -132], [42, -132], [42, -142, 2], [-6, -142, 2]], 40, FIN.blued, { bevel: 1.2 });
  c.setMag([0, -14 * MM, 6 * MM]);
  // alça de nylon dianteira
  P(g, [[-150, 4], [-132, 4], [-132, -30, 4], [-150, -30, 4]], 24, FIN.rubber, { bevel: 1, holes: [[[-147, 0], [-135, 0], [-135, -26, 3], [-147, -26, 3]]] });
  thread(g, -150, -206, by, 8.5, FIN.blued);
  // coronha de arame recolhida: hastes dos lados e soleira
  for (const x of [-22, 22]) T(g, 3.2, 60, 124, 30, FIN.blued, 8, 3.2, x);
  P(g, [[118, 12], [128, 12, 3], [128, 46, 3], [118, 46]], 50, FIN.blued, { bevel: 1.2, holes: [[[120.5, 18], [125.5, 18], [125.5, 40], [120.5, 40]]] });
  anchors(c, [-208, by], [20, -50], [-142, -16]);
}

// ------------------------------------------------------------------ B&T MP9 (9×19)
// Armação de polímero com punho vertical dianteiro integrado, superior de aço com trilho, alavanca em T atrás,
// carregador longo pela empunhadura e coronha rebatível (aberta).
export function mp9(c: BuildCtx) {
  const { g, sg, mg } = c;
  const PO = FIN.poly, by = 40;
  P(g, [[-176, 22, 3], [82, 22, 3], [82, 60, 4], [-168, 60, 4], [-176, 52, 4]], 34, FIN.anod, { bevel: 1.6, crown: { y: 52, s: 0.85 } });
  rail(g, -160, 74, 60, FIN.anod, 21);
  B(g, 1, 32, 52, -110, -50, DARK, 17.2, 0.1);
  // armação com punho vertical, guarda-mato e empunhadura
  P(g, [[-180, 24], [82, 24], [82, 2, 4], [60, -4], [-10, -4], [-124, -4], [-130, -100, 8], [-150, -106, 6], [-164, -96, 6], [-158, -4, 6], [-180, 4, 4]], 36, PO, { bevel: 2 });
  for (let y = -24; y > -94; y -= 12) B(g, 37, y - 3, y, -160, -128, FIN.polyGray, 0, 0.3);
  P(g, [[-124, -8], [-10, -8], [-10, -40, 6], [-114, -40, 6]], 14, PO, { bevel: 1.4, holes: [[[-118, -12], [-16, -12], [-16, -34, 5], [-116, -34, 5]]] });
  P(g, [[-70, -4], [-62, -4], [-58, -16, 3], [-61, -28, 2], [-66, -27], [-68, -14, 3]], 6, FIN.blued, { bevel: 0.6 });
  pistolGrip(g, FIN.grip, { z: -12, y: -4, h: 104, d: 46, k: 0.14, w: 32, grooves: 3 });
  // alavanca em T (anima)
  P(sg, [[-4, -3], [14, -3, 2], [14, 3, 2], [-4, 3]], 32, FIN.anod, { bevel: 1 });
  c.setSlide([0, 52 * MM, 82 * MM]);
  // carregador longo
  P(mg, [[-16, 0], [26, 0], [32, -170, 2], [-10, -170, 2]], 24, FIN.blued, { bevel: 1.2 });
  P(mg, [[-12, -170], [36, -170], [36, -178, 2], [-12, -178, 2]], 30, FIN.blued, { bevel: 1 });
  c.setMag([0, -6 * MM, 4 * MM]);
  thread(g, -176, -214, by, 8, FIN.blued);
  // coronha aberta (tubo esqueleto com soleira)
  P(g, [[82, 52], [300, 46, 4], [304, -40, 4], [290, -44, 3], [282, -10], [100, 20, 4], [82, 26]], 20, PO,
    { bevel: 1.8, holes: [[[110, 40], [276, 36, 4], [276, -6, 4], [110, 26, 4]]] });
  P(g, [[296, 48], [310, 48, 4], [310, -44, 4], [296, -46]], 34, FIN.rubber, { bevel: 2 });
  anchors(c, [-216, by], [16, -50], [-146, -56]);
}

// ------------------------------------------------------------------ HK MP7A1 (4,6×30)
// Corpo de polímero compacto, trilho em cima e dos lados, punho dianteiro rebatível aberto, alavanca em T,
// carregador pela empunhadura, cano curto com quebra-chamas e coronha retrátil.
export function mp7(c: BuildCtx) {
  const { g, sg, mg } = c;
  const PO = FIN.poly, by = 36;
  P(g, [[-190, 10, 6], [-190, 48, 6], [-150, 66, 4], [92, 66, 4], [96, 56, 4], [96, 10, 4], [60, 2], [-110, 2, 6], [-150, 6, 6]], 44, PO,
    { bevel: 2.6, crown: { y: 56, s: 0.8 }, keel: { y: 14, s: 0.86 } });
  rail(g, -140, 90, 66, FIN.anod, 21);
  for (const x of [-1, 1]) rail(g, -180, -130, 28, FIN.anod, 14, x * 22);
  B(g, 1, 28, 46, -60, -10, DARK, 22.4, 0.1);
  // punho dianteiro rebatível (aberto)
  P(g, [[-150, 4], [-124, 4], [-126, -72, 6], [-150, -80, 6]], 28, PO, { bevel: 2 });
  for (let y = -20; y > -76; y -= 12) B(g, 29, y - 3, y, -148, -126, FIN.polyGray, 0, 0.3);
  pistolGrip(g, FIN.grip, { z: 0, y: 2, h: 100, d: 44, k: 0.2, w: 32, grooves: 2 });
  guard(g, PO, -60, 0, 2, 30, 14, FIN.blued);
  // alavanca em T (anima)
  P(sg, [[-4, -3], [14, -3, 2], [14, 3, 2], [-4, 3]], 36, FIN.anod, { bevel: 1 });
  c.setSlide([0, 60 * MM, 92 * MM]);
  // carregador
  P(mg, [[-12, 0], [26, 0], [30, -150, 2], [-8, -150, 2]], 22, FIN.blued, { bevel: 1.2 });
  P(mg, [[-10, -150], [34, -150], [34, -158, 2], [-10, -158, 2]], 28, FIN.blued, { bevel: 1 });
  c.setMag([0, -4 * MM, 10 * MM]);
  // cano e quebra-chamas
  T(g, 8, -224, -190, by, FIN.blued, 14);
  T(g, 10, -246, -224, by, FIN.blued, 14);
  slots(g, -242, -228, by - 2.5, by + 2.5, 3, 20, 0.4);
  muzzleBore(g, 3.4, -248, by, FIN.blued);
  // coronha retrátil (hastes + soleira)
  for (const x of [-17, 17]) T(g, 4, 96, 230, 34, FIN.anod, 8, 4, x);
  P(g, [[226, 66], [244, 66, 4], [244, -24, 6], [226, -18]], 46, PO, { bevel: 2 });
  P(g, [[240, 62], [250, 62, 3], [250, -22, 3], [240, -24]], 48, FIN.rubber, { bevel: 1.6 });
  anchors(c, [-250, by], [24, -50], [-138, -40]);
}

// ------------------------------------------------------------------ HK MP5SD6 (9×19)
// Receptor estampado, tubo de manejo com alavanca à esquerda, silenciador integral largo, alça em tambor,
// grupo do gatilho de polímero, carregador curvo e coronha retrátil (A3).
export function mp5sd(c: BuildCtx) {
  const { g, sg, mg } = c;
  const R = FIN.park, by = 40;
  P(g, [[-160, 0, 2], [120, 0, 2], [120, 50, 4], [-160, 50, 4]], 32, R, { bevel: 1.4, crown: { y: 42, s: 0.86 } });
  B(g, 1, 26, 44, -90, -30, DARK, 16.2, 0.1);
  for (const z of [-150, 100]) TX(g, 2.2, 34, z, 22, R, 0, 10);
  // alça em tambor e garras
  P(g, [[60, 50], [110, 50], [110, 60, 3], [60, 60, 3]], 26, R, { bevel: 1 });
  TX(g, 11, 26, 96, 70, R, 0, 14);
  // tubo de manejo e capuz da massa de mira
  T(g, 11, -330, -160, 62, R, 14);
  P(g, [[-310, 56], [-334, 56], [-334, 88, 3], [-310, 88, 3]], 22, R, { bevel: 1.2, holes: [[[-314, 66], [-330, 66], [-330, 84, 2], [-314, 84, 2]]] });
  // alavanca de manejo (esquerda, anima)
  P(sg, [[-4, -3], [6, -3, 2], [6, 3, 2], [-4, 3]], 26, R, { bevel: 1 });
  TX(sg, 5, 10, 1, 0, FIN.poly, -18, 12);
  c.setSlide([-6 * MM, 62 * MM, -290 * MM]);
  // silenciador integral (com guarda-mão de polímero na parte de trás)
  T(g, 25, -300, -160, by, FIN.poly, 22);
  for (let z = -290; z < -170; z += 20) B(g, 51, by - 20, by - 17, z, z + 8, FIN.polyGray, 0, 0.3);
  T(g, 24, -500, -300, by, FIN.anod, 24);
  T(g, 21, -510, -500, by, FIN.anod, 24, 24);
  muzzleBore(g, 5, -510, by, FIN.anod);
  // grupo do gatilho, empunhadura e seletor
  P(g, [[-70, 0], [96, 0], [96, -14, 3], [60, -18], [-60, -18, 3]], 30, FIN.poly, { bevel: 1.6 });
  pistolGrip(g, FIN.poly, { z: 6, y: -12, h: 96, d: 42, k: 0.3, w: 32, grooves: 3 });
  guard(g, FIN.poly, -50, 6, -12, 26, 12, FIN.blued);
  P(g, [[28, -4], [42, -8, 2], [44, -2, 2], [30, 2]], 3, FIN.bluedLight, { x: -16, bevel: 0.5 });
  // carregador curvo de 30
  curvedMag(mg, FIN.blued, { d: 40, len: 170, curve: 36, w: 22 });
  c.setMag([0, 0, -104 * MM]);
  // coronha retrátil A3
  for (const x of [-12, 12]) T(g, 4.4, 120, 300, 30, R, 8, 4.4, x);
  P(g, [[290, 52], [310, 52, 4], [310, -60, 6], [290, -56]], 40, FIN.rubber, { bevel: 2 });
  anchors(c, [-512, by], [40, -56], [-240, 14]);
}

// ------------------------------------------------------------------ HK UMP45 (.45 ACP)
// Corpo de polímero em caixa com trilhos, alavanca de manejo à esquerda na frente, carregador reto de 25,
// cano curto e coronha esqueleto rebatível (aberta).
export function ump45(c: BuildCtx) {
  const { g, sg, mg } = c;
  const PO = FIN.poly, by = 40;
  P(g, [[-236, 8, 6], [-236, 58, 6], [110, 62, 4], [116, 52, 4], [116, 8, 4], [60, 0], [-160, 0, 6], [-200, 6]], 48, PO,
    { bevel: 2.6, crown: { y: 52, s: 0.82 }, keel: { y: 14, s: 0.84 } });
  rail(g, -120, 100, 62, FIN.anod, 21);
  for (const x of [-1, 1]) rail(g, -226, -170, 30, FIN.anod, 14, x * 24.5);
  rail(g, -226, -170, 0, FIN.anod, 14);
  slots(g, -226, -170, 14, 46, 2, 48, 0.3);
  B(g, 1, 30, 48, -90, -40, DARK, 24.2, 0.1);
  // alavanca de manejo (esquerda, anima)
  P(sg, [[-4, -3], [8, -3, 2], [8, 3, 2], [-4, 3]], 30, PO, { bevel: 1 });
  c.setSlide([-12 * MM, 52 * MM, -200 * MM]);
  pistolGrip(g, PO, { z: 6, y: 0, h: 100, d: 44, k: 0.24, w: 32, grooves: 2 });
  guard(g, PO, -54, 6, 0, 30, 14, FIN.blued);
  // carregador reto de 25 (.45)
  P(mg, [[-26, 4], [26, 4], [26, -150, 2], [-26, -150, 2]], 26, FIN.poly, { bevel: 1.4 });
  for (const y of [-40, -90]) B(mg, 27, y - 4, y, -20, 20, FIN.polyGray, 0, 0.4);
  P(mg, [[-28, -150], [28, -150], [28, -158, 2], [-28, -158, 2]], 28, FIN.poly, { bevel: 1 });
  c.setMag([0, 0, -100 * MM]);
  thread(g, -236, -272, by, 9, FIN.blued);
  // coronha esqueleto rebatível (aberta)
  B(g, 30, 14, 56, 116, 136, PO, 0, 2);
  P(g, [[136, 56], [390, 48, 6], [394, -80, 6], [378, -86, 4], [362, -70], [136, 14, 4]], 22, PO,
    { bevel: 1.8, holes: [[[160, 44], [372, 36, 6], [374, -60, 6], [362, -62, 4], [160, 22, 4]]] });
  P(g, [[386, 50], [402, 50, 4], [402, -84, 4], [386, -88]], 34, FIN.rubber, { bevel: 2 });
  anchors(c, [-274, by], [30, -50], [-170, 8]);
}

// ------------------------------------------------------------------ FN P90 (5,7×28, bullpup)
// Corpo de polímero arredondado com o furo do polegar e o guarda-mão em gancho, carregador translúcido
// deitado em cima, mira reflexa integrada, cano curto com quebra-chamas.
export function p90(c: BuildCtx) {
  const { g, sg, mg } = c;
  const PO = FIN.poly, by = 30;
  // corpo em peças (sem furos, que a triangulação não aguenta bem): parte de cima, guarda-mato em C,
  // empunhadura, barra de baixo e bloco da coronha — os vãos formam o furo do gatilho e o do polegar
  const W = 54, o = { bevel: 3.2, crown: { y: 40, s: 0.86 }, segs: 4 };
  P(g, [[-230, 10, 10], [-230, 56, 10], [-120, 62], [200, 62, 10], [236, 40, 16], [238, -16], [-200, -16, 8], [-226, -4, 6]], W, PO, o);
  P(g, [[-170, -10], [-56, -10], [-56, -30], [-94, -30, 8], [-108, -50, 10], [-94, -68, 10], [-56, -68], [-56, -100], [-120, -100, 18], [-164, -62, 20], [-174, -22, 8]], W - 2, PO, { bevel: 2.8, segs: 4 });
  P(g, [[-58, -12], [2, -12], [8, -100, 6], [-58, -100]], W - 4, FIN.grip, { bevel: 2.4, segs: 4 });
  P(g, [[0, -70], [170, -70], [170, -100, 8], [0, -100, 6]], W - 2, PO, { bevel: 2.6 });
  P(g, [[140, -14], [238, -14], [234, -48, 22], [204, -92, 18], [150, -100, 8], [124, -64, 14]], W, PO, { bevel: 3, segs: 4 });
  // gatilho
  P(g, [[-86, -16], [-78, -16], [-74, -32, 4], [-78, -46, 2], [-84, -44], [-86, -30, 4]], 6, FIN.blued, { bevel: 0.6 });
  // mira reflexa integrada
  P(g, [[-150, 60], [-40, 60], [-30, 74, 6], [-40, 96, 8], [-140, 96, 8], [-150, 74, 6]], 34, PO, { bevel: 2.4, holes: [[[-128, 72], [-62, 72], [-62, 90, 4], [-128, 90, 4]]] });
  T(g, 10, -130, -60, 82, 0x1f4f86, 14);
  // carregador translúcido em cima (anima no recarregar)
  P(mg, [[-150, 0], [160, 0], [166, 6, 4], [166, 22, 4], [-150, 22, 4]], 50, 0x55595e, { bevel: 2 });
  B(mg, 52, 4, 18, -140, 150, 0xb08d3c, 0, 0.6); // cartuchos à vista
  c.setMag([0, 62 * MM, 0]);
  // alavanca de manejo (anima)
  P(sg, [[-6, -3], [6, -3, 2], [6, 3, 2], [-6, 3]], 8, FIN.blued, { bevel: 1 });
  c.setSlide([28 * MM, 30 * MM, -160 * MM]);
  T(g, 8, -270, -230, by, FIN.blued, 14);
  T(g, 10, -292, -270, by, FIN.blued, 14);
  slots(g, -288, -274, by - 2.5, by + 2.5, 3, 20, 0.4);
  muzzleBore(g, 3.4, -294, by, FIN.blued);
  anchors(c, [-296, by], [40, -48], [-120, -50]);
}

// ------------------------------------------------------------------ PP-19 Bizon (9×18)
// Receptor de AK-74 encurtado, carregador helicoidal sob o cano servindo de guarda-mão, alça tangente,
// massa de mira com orelhas, freio de boca e coronha rebatível de AK-74M (aberta).
export function bizon(c: BuildCtx) {
  const { g, sg, mg } = c;
  const R = FIN.blued, by = 40;
  P(g, [[-160, 0, 2], [70, 0, 2], [74, 6], [74, 50], [-160, 50]], 34, R, { bevel: 1.2 });
  P(g, [[-150, 48], [76, 48], [78, 56, 3], [66, 62, 6], [-130, 62, 6], [-150, 56, 3]], 32, R, { crown: { y: 56, s: 0.82 }, bevel: 1 });
  B(g, 1, 28, 46, -110, -40, DARK, 16.6, 0.1);
  P(g, [[-110, 40], [40, 32, 2], [54, 30, 3], [54, 22, 3], [44, 24], [-110, 36, 2]], 2.4, FIN.bluedLight, { x: 18, bevel: 0.5 });
  pins(g, 34, [[-150, 10, 2.2], [-150, 34, 2.2], [56, 18, 2], [56, 34, 2]], R);
  P(sg, [[-8, -5], [8, -5, 2], [10, 5, 3], [-8, 5, 2]], 14, R, { bevel: 1 });
  TX(sg, 5, 12, 6, 0, R, 6, 12);
  c.setSlide([20 * MM, 38 * MM, -130 * MM]);
  // bloco da alça e alça
  P(g, [[-210, 22], [-160, 22], [-160, 60], [-172, 70, 2], [-206, 66, 2], [-210, 58]], 28, R, { bevel: 1 });
  B(g, 16, 70, 76, -190, -180, R, 0, 0.6);
  pistolGrip(g, FIN.poly, { z: 2, y: 0, h: 100, d: 40, k: 0.34, w: 30, grooves: 3 });
  guard(g, R, -60, 2, 0, 30, 12);
  // carregador helicoidal (cilindro sob o cano, com nervuras)
  T(mg, 30, -280, 0, 0, FIN.poly, 22);
  for (let z = -270; z < -10; z += 24) T(mg, 31.4, z, z + 6, 0, FIN.polyGray, 22);
  T(mg, 24, -290, -280, 0, FIN.poly, 20, 30);
  B(mg, 30, 22, 34, -30, 0, FIN.poly, 0, 1);
  c.setMag([0, -14 * MM, -90 * MM]);
  // cano, massa de mira e freio
  T(g, 9, -420, -210, by, R, 16);
  P(g, [[-370, 30], [-394, 30], [-396, 50, 3], [-372, 50]], 20, R, { bevel: 1 });
  for (const x of [-8, 8]) P(g, [[-378, 48], [-392, 48], [-390, 76, 3], [-380, 76, 3]], 4, R, { x, bevel: 0.6 });
  TY(g, 1.6, 48, 74, -385, R, 8);
  T(g, 11, -450, -420, by, R, 16);
  slots(g, -446, -426, by - 3, by + 3, 2, 22, 0.4);
  muzzleBore(g, 4, -452, by, R);
  // coronha rebatível (aberta) de AK-74M
  B(g, 30, 14, 50, 74, 92, R, 0, 2);
  P(g, [[92, 50], [330, 34, 6], [336, -100, 6], [320, -106, 4], [300, -92], [92, 10, 4]], 24, FIN.poly,
    { bevel: 2, holes: [[[118, 38], [310, 24, 6], [314, -78, 6], [300, -82, 4], [118, 18, 4]]] });
  P(g, [[326, 36], [342, 36, 4], [342, -104, 4], [326, -108]], 36, FIN.rubber, { bevel: 2 });
  anchors(c, [-454, by], [34, -45], [-180, -40]);
}
