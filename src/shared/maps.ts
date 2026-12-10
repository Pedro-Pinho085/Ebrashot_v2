import { type MapData, type MapSpec, R, buildFromSpec } from './map';
import { generateNav } from './navgen';
import { World } from './world';

export type MapId = 'sahel' | 'porto' | 'vila' | 'usina' | 'gelo' | 'templo';

export interface MapInfo { id: MapId; name: string; desc: string; tag: string; colors: [string, string] }

// ---------------------------------------------------------------------------------------------
// Sahel: deserto. TR ao sul, CT ao norte, A a leste, B a oeste, meio com portas, túnel e passarela.
const SAHEL: MapSpec = {
  id: 'sahel', name: 'Sahel',
  bounds: R(-48, -58, 48, 58),
  walkable: [
    R(-40, 42, 40, 56), R(34, -14, 46, 44), R(-46, -14, -34, 44), R(-6, -44, 6, 44), R(18, -40, 46, -14),
    R(-46, -40, -18, -14), R(-46, -56, 46, -44), R(20, -44, 28, -40), R(-28, -44, -20, -40), R(6, -22, 18, -16),
    R(-18, -22, -6, -16), R(-34, -2, -6, 4), R(6, 16, 34, 20),
  ],
  wallPalette: [['plaster', 0xe2cfa6], ['stone', 0xb9a47e], ['brick', 0xb2734c], ['plaster', 0xe2cfa6], ['sand', 0xd9b97c]],
  wallHeight: [4.6, 5, 0.8],
  floors: [
    { rect: R(-46, -56, 46, 56), mat: 'sand', color: 0xd6b67a },
    { rect: R(-6, -44, 6, 44), mat: 'stone', color: 0xc4ad84 },
    { rect: R(18, -40, 46, -14), mat: 'tile', color: 0xcdb48a },
    { rect: R(-46, -40, -18, -14), mat: 'tile', color: 0xc9b08a },
    { rect: R(-46, -56, 46, -44), mat: 'stone', color: 0xbfa985 },
    { rect: R(6, 16, 34, 20), mat: 'wood', color: 0xa77c4e },
    { rect: R(24, -36, 40, -22), mat: 'tile', color: 0xd4bc92 },
    { rect: R(-40, -36, -24, -22), mat: 'tile', color: 0xd1b98f },
  ],
  sites: { A: R(24, -36, 40, -22), B: R(-40, -36, -24, -22) },
  spawnZones: { T: R(-10, 46, 10, 54), CT: R(-10, -54, 10, -46) },
  buyZones: { T: R(-40, 42, 40, 56), CT: R(-46, -56, 46, -44) },
  theme: {
    skyTop: 0x5d9ad6, skyBottom: 0xf2d9b0, fog: 0xead7b4, ground: 0xc9a56c, hills: 0xc79a62,
    hemiSky: 0xfff3dd, hemiGround: 0x8a6c48, hemiIntensity: 1.55, sun: 0xfff0d2, sunIntensity: 2.1,
    cornice: 0xe8d6b0, windows: [0x3b2c20, 0x2f4a5a], sill: 0xd9c49c, windowRate: 0.55,
    look: {
      exposure: 1.0, sun: 0xffc690, sunIntensity: 3.0, sunElev: 36, sunAz: 218,
      fillSky: 0x9dbcf0, fillGround: 0xd29a66, fillIntensity: 1.55, envIntensity: 0.85,
      skyTop: 0x3c78c8, skyHorizon: 0xf4d3a2, haze: 0xe8c79a, shadow: 0.8,
    },
  },
  signs: [
    { letter: 'A', x: 45.9, y: 2.5, z: 34, size: 2.4, rotY: -Math.PI / 2 },
    { letter: 'B', x: -45.9, y: 2.5, z: 34, size: 2.4, rotY: Math.PI / 2 },
    { letter: 'A', x: 5.9, y: 2.4, z: -26, size: 2.2, rotY: -Math.PI / 2 },
    { letter: 'B', x: -5.9, y: 2.4, z: -26, size: 2.2, rotY: Math.PI / 2 },
  ],
  extra: (b) => {
    b.crate(-30, 52, 1.2); b.crate(30, 52, 1.2); b.crate(-8, 44.6, 1); b.crate(30, 52, 1.0, 1.2);
    b.crate(-4.5, 30, 1); b.crate(4.5, 10, 1); b.crate(4.5, 10, 1, 1); b.crate(-4.5, -6, 1.2); b.crate(4, -30, 1);
    b.crate(44.5, 30, 1.2); b.crate(35.5, 10, 1); b.crate(44.5, -5, 1); b.crate(44.5, -5, 1, 1);
    b.box(43.2, 0, 22, 46, 2.6, 28, 'metal', 0x5d7a6a);
    b.crate(-44.5, 25, 1); b.crate(-35.5, 12, 1.2); b.crate(-44.5, -6, 1);
    b.crate(26, -27, 1.2); b.crate(27.2, -27, 1.2); b.crate(26.6, -27, 1.1, 1.2); b.crate(22, -36, 1); b.crate(44, -18, 1);
    b.box(36, 0, -40, 46, 0.9, -30, 'stone', 0xb8a27a);
    b.box(36, 0, -30, 46, 0.6, -29, 'stone', 0xb09a73);
    b.box(36, 0, -29, 46, 0.3, -28, 'stone', 0xa89270);
    b.crate(44.4, -38.4, 1.2, 0.9);
    b.crate(-26, -27, 1.2); b.crate(-27.2, -27, 1.2); b.crate(-26.6, -27, 1.1, 1.2); b.crate(-22, -36, 1); b.crate(-44, -20, 1.2);
    b.crate(-38, -36, 1); b.crate(-38, -37.2, 1.2);
    b.box(-46, 0, -40, -43.5, 2.4, -36, 'metal', 0x7a5d4a);
    b.crate(12, -55, 1); b.crate(-40, -52, 1.2); b.crate(40, -52, 1.2); b.crate(-12, -45.2, 1);
    // portas do meio (madeira penetrável) e janela do B
    b.box(-6, 0, -10.2, -1.5, 3.2, -9.8, 'wood', 0x7f5a34);
    b.box(1.5, 0, -10.2, 6, 3.2, -9.8, 'wood', 0x7f5a34);
    b.box(-6, 3.2, -10.3, 6, 4.4, -9.7, 'plaster', 0xd8c39a);
    b.box(-20.2, 0, -2, -19.8, 3.4, 0, 'plaster', 0xdcc8a0);
    b.box(-20.2, 0, 2.6, -19.8, 3.4, 4, 'plaster', 0xdcc8a0);
    b.box(-20.3, 2.6, -2, -19.7, 3.4, 4, 'plaster', 0xdcc8a0);
    // porta de madeira no corredor do meio para o B (abre com E)
    b.door(-20.1, 0, -19.9, 2.6, 2.6);
    // vitrines nos dois "longs": mureta + vidro que quebra com tiro (dá para passar pelo lado)
    for (const [x0, x1] of [[34, 40], [-40, -34]]) {
      b.box(x0, 0, -0.2, x1, 1.0, 0.2, 'wood', 0x7f5a34);
      b.glass(x0, 1.0, -0.06, x1, 2.4, 0.06);
      b.box(x0, 2.4, -0.2, x1, 2.8, 0.2, 'wood', 0x7f5a34);
    }
    // escadas para cima do contêiner do A long e do contêiner do B
    b.ladder(44, 21.6, 45, 22, 2.6, { x: 0, z: -1 });
    b.ladder(-45.5, -36, -44.5, -35.6, 2.4, { x: 0, z: 1 });
    b.ceiling(R(-46, 8, -34, 32), 3.4, 'stone', 0x8d7b5e);
    b.box(34, 3.6, 42, 46, 4.6, 44, 'brick', 0xa8694a);
    b.box(-46, 3.6, 42, -34, 4.6, 44, 'brick', 0xa8694a);
    b.box(20, 3.4, -44, 28, 4.4, -42.5, 'brick', 0xa8694a);
    b.box(-28, 3.4, -44, -20, 4.4, -42.5, 'brick', 0xa8694a);
  },
};

// ---------------------------------------------------------------------------------------------
// Porto: docas. TR a oeste, CT a leste, A ao norte, B ao sul, meio longo cortado por contêineres.
const PORTO: MapSpec = {
  id: 'porto', name: 'Porto',
  bounds: R(-48, -46, 48, 46),
  walkable: [
    R(-46, -10, -32, 10), R(32, -10, 46, 10), R(-32, -4, 32, 4),
    R(-44, -36, -36, -10), R(-44, -42, 14, -34), R(14, -42, 38, -18),
    R(-44, 10, -36, 36), R(-44, 34, 14, 42), R(14, 18, 38, 42),
    R(2, -24, 8, -4), R(8, -26, 14, -20), R(2, 4, 8, 24), R(8, 20, 14, 26),
    R(34, -26, 42, -10), R(34, 10, 42, 26),
  ],
  wallPalette: [['metal', 0x6f7c84], ['brick', 0x8e5a44], ['concrete', 0x9a9a96], ['metal', 0x5d7a6a], ['concrete', 0x8a8f94]],
  wallHeight: [5, 4, 1],
  floors: [
    { rect: R(-46, -44, 46, 44), mat: 'concrete', color: 0x8f9396 },
    { rect: R(-32, -4, 32, 4), mat: 'concrete', color: 0x74787c },
    { rect: R(14, -42, 38, -18), mat: 'metal', color: 0x8b949a },
    { rect: R(14, 18, 38, 42), mat: 'metal', color: 0x8b949a },
    { rect: R(-46, -10, -32, 10), mat: 'concrete', color: 0x9b9690 },
    { rect: R(32, -10, 46, 10), mat: 'concrete', color: 0x8f989e },
  ],
  sites: { A: R(16, -40, 36, -20), B: R(16, 20, 36, 40) },
  spawnZones: { T: R(-46, -8, -34, 8), CT: R(34, -8, 46, 8) },
  theme: {
    skyTop: 0x7c9bb8, skyBottom: 0xd8dde0, fog: 0xc9d2d8, ground: 0x2f5f7a, hills: 0x5f6a70,
    hemiSky: 0xeef3ff, hemiGround: 0x5a5f66, hemiIntensity: 1.5, sun: 0xfff4e6, sunIntensity: 2.0,
    cornice: 0xb9bec2, windows: [0x2b3a46, 0x3d4c58], sill: 0xa9aeb2, windowRate: 0.35,
    // manhã fria no porto: sol dourado baixo, sombra azulada, maresia acinzentada
    look: {
      exposure: 0.95, sun: 0xffd09a, sunIntensity: 3.0, sunElev: 30, sunAz: 140,
      fillSky: 0x8fb0dc, fillGround: 0x7a7a70, fillIntensity: 1.6, envIntensity: 0.85,
      skyTop: 0x3f6fa8, skyHorizon: 0xe6d2b4, haze: 0xb4c4d0, shadow: 0.82,
    },
  },
  extra: (b) => {
    const red = 0x9a3b2e, blue = 0x2f5a8a, green = 0x3f6a4a, yellow = 0xb08a2e;
    // contêineres no meio quebram a linha de visão entre os spawns
    b.block(-18, -4, -12, 0, 2.6, 'metal', red);
    b.block(10, 0, 16, 4, 2.6, 'metal', blue);
    b.block(-2, -1.2, 2, 1.2, 1.2, 'metal', yellow);
    b.crate(-25, 2.8, 1.1); b.crate(24, -2.8, 1.1);
    // corredores norte/sul
    b.block(-20, -42, -14, -39, 2.6, 'metal', green);
    b.block(-6, -37, 0, -34, 2.6, 'metal', red);
    b.block(-16, 39, -10, 42, 2.6, 'metal', blue);
    b.block(-4, 34, 2, 37, 2.6, 'metal', green);
    b.crate(-40, -20, 1.2); b.crate(-40, 22, 1.2); b.crate(8, -38, 1); b.crate(8, 38, 1);
    // bombsite A
    b.block(20, -36, 26, -33, 2.6, 'metal', blue);
    b.ladder(22.5, -33, 23.5, -32.6, 2.6, { x: 0, z: 1 });
    b.block(30, -27, 33, -21, 2.6, 'metal', yellow);
    b.crate(23, -25, 1.2); b.crate(24.2, -25, 1.2); b.crate(23.6, -25, 1.1, 1.2); b.crate(35, -38, 1);
    // bombsite B
    b.block(22, 30, 28, 33, 2.6, 'metal', red);
    b.ladder(24.5, 29.6, 25.5, 30, 2.6, { x: 0, z: -1 });
    b.block(31, 21, 34, 27, 2.6, 'metal', green);
    b.crate(19, 37, 1.2); b.crate(20.2, 37, 1.2); b.crate(27, 23, 1);
    // spawns
    b.crate(-44, -6, 1.2); b.crate(44, 6, 1.2);
    // guindaste: pórtico alto sobre o meio
    b.box(-1, 0, -4, 0, 9, -3, 'metal', yellow); b.box(-1, 0, 3, 0, 9, 4, 'metal', yellow);
    b.box(-1, 9, -4, 0, 10, 4, 'metal', yellow);
  },
};

// ---------------------------------------------------------------------------------------------
// Vila: vilarejo compacto (bom para Wingman). TR ao sul, CT ao norte, praça central com fonte.
const VILA: MapSpec = {
  id: 'vila', name: 'Vila',
  bounds: R(-36, -40, 36, 40),
  walkable: [
    R(-20, 28, 20, 38), R(-20, -38, 20, -28), R(-4, 8, 4, 28), R(-4, -28, 4, -8), R(-10, -8, 10, 8),
    R(16, -12, 32, 8), R(-32, -8, -16, 12), R(14, 8, 20, 28), R(-20, 12, -14, 28),
    R(10, -4, 16, 2), R(-16, -2, -10, 4), R(18, -28, 24, -12), R(-24, -28, -18, -8),
  ],
  wallPalette: [['plaster', 0xeee6d6], ['plaster', 0xe4dccb], ['brick', 0xc77a52], ['plaster', 0xf2ecdf], ['stone', 0xc9bfa9]],
  wallHeight: [5, 4, 0.9],
  floors: [
    { rect: R(-34, -38, 34, 38), mat: 'stone', color: 0xc9bba3 },
    { rect: R(-10, -8, 10, 8), mat: 'tile', color: 0xd6c7ab },
    { rect: R(16, -12, 32, 8), mat: 'tile', color: 0xbfae90 },
    { rect: R(-32, -8, -16, 12), mat: 'tile', color: 0xbfae90 },
  ],
  sites: { A: R(18, -10, 32, 6), B: R(-32, -6, -18, 10) },
  spawnZones: { T: R(-12, 30, 12, 38), CT: R(-12, -38, 12, -30) },
  theme: {
    skyTop: 0x4f97e0, skyBottom: 0xf4f0e6, fog: 0xe6eef5, ground: 0x8fa36a, hills: 0x7a9a5a,
    hemiSky: 0xfffaf0, hemiGround: 0x9c8a70, hemiIntensity: 1.55, sun: 0xfff6e0, sunIntensity: 2.2,
    cornice: 0xc96a42, windows: [0x2f5f8a, 0x3a6a4a], sill: 0xf0e8d8, windowRate: 0.7,
    // tarde mediterrânea: sol alto e quente, céu azul forte
    look: {
      exposure: 1.0, sun: 0xfff0d2, sunIntensity: 3.1, sunElev: 46, sunAz: 205,
      fillSky: 0xa8c8f0, fillGround: 0xc0a47c, fillIntensity: 1.45, envIntensity: 0.85,
      skyTop: 0x3584d6, skyHorizon: 0xeef0ea, haze: 0xdde6ea, shadow: 0.78,
    },
  },
  extra: (b) => {
    // fonte da praça
    b.block(-1.6, -1.6, 1.6, 1.6, 0.8, 'stone', 0xd8cdb6);
    b.pillar(0, 0, 0.6, 1.8, 'stone', 0xc9bfa9);
    // barracas do mercado
    b.block(-9.5, -7.5, -6.5, -5.5, 1.1, 'wood', 0x9a6a3a);
    b.block(6.5, 5.5, 9.5, 7.5, 1.1, 'wood', 0x8a5a2a);
    // arcos sobre as vielas
    b.box(14, 3.4, 18, 20, 4.4, 20, 'brick', 0xc77a52);
    b.box(-20, 3.4, 18, -14, 4.4, 20, 'brick', 0xc77a52);
    b.box(-4, 3.6, -20, 4, 4.6, -18, 'plaster', 0xe8dfcc);
    // bombsite A
    b.crate(22, -6, 1.2); b.crate(23.2, -6, 1.2); b.crate(22.6, -6, 1.1, 1.2); b.crate(29, 3, 1);
    b.block(26, -11, 31, -9.5, 1.1, 'stone', 0xd2c6ad);
    // bombsite B
    b.crate(-22, 6, 1.2); b.crate(-29, -3, 1); b.crate(-29, -1.8, 1.2);
    b.block(-27, 5, -24, 7, 1.0, 'wood', 0x7a5232);
    // ruas
    b.crate(2.6, 18, 1); b.crate(-2.6, -18, 1); b.crate(17, 24, 1); b.crate(-17, 16, 1);
    b.crate(21, -20, 1); b.crate(-21, -14, 1);
    // portal com porta entre a praça e o bombsite A (abre com E)
    b.box(12.9, 0, -4, 13.1, 3.2, -2.5, 'plaster', 0xe4dccb);
    b.box(12.9, 0, 0.5, 13.1, 3.2, 2, 'plaster', 0xe4dccb);
    b.box(12.9, 2.6, -2.5, 13.1, 3.2, 0.5, 'plaster', 0xe4dccb);
    b.door(12.9, -2.5, 13.1, 0.5, 2.6);
  },
};

// ---------------------------------------------------------------------------------------------
// Usina: complexo industrial com corredores cobertos, salão central e bombsites fechados.
const USINA: MapSpec = {
  id: 'usina', name: 'Usina',
  bounds: R(-44, -50, 44, 50),
  walkable: [
    R(-14, 38, 14, 48), R(-14, -48, 14, -38), R(-12, -14, 12, 14), R(-4, 14, 4, 38), R(-4, -38, 4, -14),
    R(22, -24, 40, -6), R(-40, 6, -22, 24),
    R(14, 40, 32, 46), R(26, -6, 32, 46), R(-32, 40, -14, 46), R(-32, 24, -26, 46),
    R(12, -12, 22, -6), R(-22, 6, -12, 12),
    R(14, -46, 40, -40), R(34, -40, 40, -24), R(-40, -46, -14, -40), R(-40, -40, -34, 6),
  ],
  wallPalette: [['concrete', 0x8d8f8c], ['metal', 0x6b7378], ['concrete', 0x7f817e], ['brick', 0x7a5246], ['metal', 0x8a7a3a]],
  wallHeight: [5.5, 3, 1.2],
  floors: [
    { rect: R(-42, -48, 42, 48), mat: 'concrete', color: 0x7d7f7c },
    { rect: R(-12, -14, 12, 14), mat: 'concrete', color: 0x868884 },
    { rect: R(22, -24, 40, -6), mat: 'metal', color: 0x8a8562 },
    { rect: R(-40, 6, -22, 24), mat: 'metal', color: 0x8a8562 },
  ],
  sites: { A: R(23, -23, 39, -7), B: R(-39, 7, -23, 23) },
  spawnZones: { T: R(-12, 40, 12, 48), CT: R(-12, -48, 12, -40) },
  theme: {
    skyTop: 0x8a96a2, skyBottom: 0xc9ccc8, fog: 0xb5bab8, ground: 0x5d6058, hills: 0x4e5550,
    hemiSky: 0xe6ecf0, hemiGround: 0x5a5c58, hemiIntensity: 1.45, sun: 0xf0f2f5, sunIntensity: 1.6,
    cornice: 0x5d6266, windows: [0x23303a, 0x3a3f2a], sill: 0x7d8286, windowRate: 0.4,
    // fim de tarde industrial: sol laranja rasante contra céu azul-chumbo
    look: {
      exposure: 1.1, sun: 0xffb070, sunIntensity: 2.9, sunElev: 22, sunAz: 250,
      fillSky: 0x8a9cc8, fillGround: 0x7a6a5a, fillIntensity: 1.6, envIntensity: 0.9,
      skyTop: 0x3f4f70, skyHorizon: 0xf0a878, haze: 0xb8a090, shadow: 0.8,
    },
  },
  extra: (b) => {
    const steel = 0x5f676c, rust = 0x7a4a32, yellow = 0xb09a3a;
    for (const r of [R(14, 40, 26, 46), R(-26, 40, -14, 46), R(12, -12, 22, -6), R(-22, 6, -12, 12), R(14, -46, 34, -40), R(-34, -46, -14, -40)]) {
      b.ceiling(r, 3.7, 'concrete', 0x6d706c);
    }
    // salão central: colunas e máquinas
    for (const [x, z] of [[-7, -9], [7, -9], [-7, 9], [7, 9]]) b.pillar(x, z, 1, 7.5, 'concrete', 0x7a7c78);
    b.block(-3, -3, 3, -1, 1.4, 'metal', steel);
    b.block(-2, 2, 2, 4, 2.2, 'metal', rust);
    b.crate(-10, 2, 1.2); b.crate(10, -2, 1.2);
    // bombsite A: tanques e caixas
    b.pillar(36, -20, 2.2, 3.2, 'metal', yellow);
    b.block(25, -12, 29, -9, 1.8, 'metal', steel);
    b.crate(31, -16, 1.2); b.crate(32.2, -16, 1.2); b.crate(31.6, -16, 1.1, 1.2); b.crate(37, -9, 1);
    // bombsite B
    b.pillar(-36, 20, 2.2, 3.2, 'metal', yellow);
    b.block(-29, 9, -25, 12, 1.8, 'metal', steel);
    b.crate(-31, 16, 1.2); b.crate(-32.2, 16, 1.2); b.crate(-37, 9, 1);
    // corredores
    b.crate(29, 20, 1.1); b.crate(-29, 32, 1.1); b.crate(37, -32, 1); b.crate(-37, -20, 1);
    b.crate(0, 26, 1); b.crate(0, -26, 1);
    // canos atravessando por cima
    b.box(26, 4.2, 10, 32, 4.6, 10.5, 'metal', rust);
    b.box(-32, 4.2, 30, -26, 4.6, 30.5, 'metal', rust);
  },
};

// ---------------------------------------------------------------------------------------------
// Gelo: posto avançado na neve. Campo aberto no centro com cabanas; spawns em cantos opostos.
const GELO: MapSpec = {
  id: 'gelo', name: 'Gelo',
  bounds: R(-48, -48, 48, 48),
  walkable: [
    R(-46, 30, -24, 46), R(24, -46, 46, -30), R(-20, -16, 20, 16), R(20, 10, 40, 28), R(-40, -28, -20, -10),
    R(-26, 16, -14, 34), R(-24, 36, 32, 42), R(26, 28, 32, 36), R(-46, -20, -40, 30),
    R(30, -30, 36, 10), R(-26, -44, 24, -36), R(-26, -36, -20, -28), R(8, -36, 14, -16),
  ],
  wallPalette: [['stone', 0x8c939a], ['wood', 0x7a5a3e], ['stone', 0x9aa1a8], ['snow', 0xdfe6ec], ['wood', 0x6a4c34]],
  wallHeight: [4.2, 4, 0.9],
  floors: [
    { rect: R(-46, -46, 46, 46), mat: 'snow', color: 0xe9eef2 },
    { rect: R(-24, 36, 32, 42), mat: 'snow', color: 0xcfd6dc },
    { rect: R(-26, -44, 24, -36), mat: 'snow', color: 0xcfd6dc },
    { rect: R(20, 10, 40, 28), mat: 'wood', color: 0xb8a690 },
    { rect: R(-40, -28, -20, -10), mat: 'stone', color: 0xc3cad0 },
  ],
  sites: { A: R(22, 12, 38, 26), B: R(-38, -26, -22, -12) },
  spawnZones: { T: R(-44, 32, -26, 44), CT: R(26, -44, 44, -32) },
  theme: {
    skyTop: 0xa9bccd, skyBottom: 0xeef2f5, fog: 0xe4ebf0, ground: 0xeef3f7, hills: 0xf2f6f9,
    hemiSky: 0xf4f8ff, hemiGround: 0x8b96a2, hemiIntensity: 1.6, sun: 0xfdfbf5, sunIntensity: 1.9,
    cornice: 0xf5f8fa, windows: [0x2a3540, 0x4a3a2a], sill: 0xe8eef2, windowRate: 0.3,
    // inverno limpo: sol baixo pêssego, sombras azuis sobre a neve
    look: {
      exposure: 1.25, sun: 0xffe2c4, sunIntensity: 4.0, sunElev: 28, sunAz: 160,
      fillSky: 0x9cc0f0, fillGround: 0xd8e2ee, fillIntensity: 1.7, envIntensity: 0.9,
      skyTop: 0x4a7cb8, skyHorizon: 0xf4e2d8, haze: 0xdfe6ee, shadow: 0.75,
    },
  },
  extra: (b) => {
    const cabin = 0x7a5a3e, roof = 0xeef3f7;
    const hut = (x0: number, z0: number, x1: number, z1: number) => {
      b.block(x0, z0, x1, z1, 3, 'wood', cabin);
      b.box(x0 - 0.3, 3, z0 - 0.3, x1 + 0.3, 3.4, z1 + 0.3, 'snow', roof);
    };
    // campo central
    hut(-12, -8, -7, -3); hut(5, 3, 10, 8); hut(-4, 10, 1, 14);
    b.crate(0, -6, 1.2); b.crate(1.2, -6, 1.2); b.crate(14, -10, 1); b.crate(-15, 8, 1); b.crate(12, 12, 1.2);
    b.block(-18, -14, -15, -12, 1.0, 'stone', 0x9aa1a8);
    // bombsite A: galpão e caixotes
    hut(33, 14, 38, 19);
    b.crate(25, 22, 1.2); b.crate(26.2, 22, 1.2); b.crate(25.6, 22, 1.1, 1.2); b.crate(30, 13, 1);
    // bombsite B: rochas
    b.block(-36, -24, -32, -20, 1.6, 'stone', 0x8c939a);
    b.block(-27, -16, -24, -13, 1.1, 'stone', 0x9aa1a8);
    b.crate(-30, -25, 1); b.crate(-24, -24, 1.2);
    // estradas
    b.crate(-10, 39, 1.2); b.crate(10, 40, 1); b.crate(-43, 10, 1.2); b.crate(-43, -8, 1);
    b.crate(33, -12, 1.2); b.crate(-8, -40, 1.2); b.crate(10, -39, 1);
    b.crate(-36, 40, 1.2); b.crate(36, -40, 1.2);
  },
};

// ---------------------------------------------------------------------------------------------
// Templo: ruínas na selva. Pátio central com altar, bombsite A elevado com escadaria, B entre colunas.
const TEMPLO: MapSpec = {
  id: 'templo', name: 'Templo',
  bounds: R(-44, -48, 44, 48),
  walkable: [
    R(-12, 36, 12, 46), R(-12, -46, 12, -36), R(-8, -10, 8, 10), R(16, -30, 38, -12), R(-38, -30, -16, -12),
    R(12, 36, 30, 42), R(24, -12, 30, 42), R(-30, 36, -12, 42), R(-30, -12, -24, 42),
    R(-4, 10, 4, 36), R(-4, -36, 4, -10), R(8, -14, 16, -8), R(-16, -14, -8, -8),
    R(12, -42, 30, -36), R(24, -36, 30, -30), R(-30, -42, -12, -36), R(-30, -36, -24, -30),
  ],
  wallPalette: [['stone', 0x7f8a6a], ['stone', 0x6e7a5c], ['brick', 0x8a7a5a], ['stone', 0x8e9478], ['grass', 0x5f7a44]],
  wallHeight: [4.6, 4, 0.9],
  floors: [
    { rect: R(-42, -46, 42, 46), mat: 'grass', color: 0x8a7d5a },
    { rect: R(-8, -10, 8, 10), mat: 'stone', color: 0x9a9478 },
    { rect: R(16, -30, 38, -12), mat: 'stone', color: 0x8f8a6e },
    { rect: R(-38, -30, -16, -12), mat: 'stone', color: 0x8f8a6e },
    { rect: R(-4, 10, 4, 36), mat: 'stone', color: 0x7d7552 },
    { rect: R(-4, -36, 4, -10), mat: 'stone', color: 0x7d7552 },
  ],
  sites: { A: R(18, -28, 36, -14), B: R(-36, -28, -18, -14) },
  spawnZones: { T: R(-10, 38, 10, 46), CT: R(-10, -46, 10, -38) },
  theme: {
    skyTop: 0x8fb3a8, skyBottom: 0xe8e2c8, fog: 0xc9d2b8, ground: 0x3f5a2e, hills: 0x2f4a26,
    hemiSky: 0xf5f2dd, hemiGround: 0x4a5a34, hemiIntensity: 1.5, sun: 0xfff0c8, sunIntensity: 2.0,
    cornice: 0x6a7454, windows: [0x1f2a18, 0x2a2a1f], sill: 0x8a9070, windowRate: 0.25,
    // selva na hora dourada: sol quente filtrado, névoa esverdeada
    look: {
      exposure: 1.0, sun: 0xffd08a, sunIntensity: 2.9, sunElev: 32, sunAz: 300,
      fillSky: 0x9ec0d0, fillGround: 0x6a6448, fillIntensity: 1.5, envIntensity: 0.8,
      skyTop: 0x3f86a8, skyHorizon: 0xf2deb0, haze: 0xcfcfb0, shadow: 0.8,
    },
  },
  extra: (b) => {
    const moss = 0x6e7a5c, stone = 0x8e9478;
    // bombsite A: plataforma elevada com escadaria ao sul
    b.platform(R(22, -26, 32, -19), 1.2, 's', 'stone', 0x9a9478);
    b.crate(35, -27, 1.2); b.crate(19, -15, 1);
    // bombsite B: colunas
    for (const [x, z] of [[-33, -25], [-21, -25], [-33, -17], [-21, -17]]) b.pillar(x, z, 1.2, 4.2, 'stone', stone);
    b.block(-29, -22, -25, -20, 1.0, 'stone', moss);
    // pátio central: altar e colunas
    b.block(-1.5, -1.5, 1.5, 1.5, 1.0, 'stone', 0xa39d80);
    for (const [x, z] of [[-6, -8], [6, -8], [-6, 8], [6, 8]]) b.pillar(x, z, 1, 5, 'stone', stone);
    // escombros pelos caminhos
    b.crate(27, 10, 1.2, 0, 'stone', moss); b.crate(-27, 10, 1.2, 0, 'stone', moss);
    b.crate(2.2, 24, 1, 0, 'stone', moss); b.crate(-2.2, -24, 1, 0, 'stone', moss);
    b.crate(20, 39, 1.2, 0, 'stone', moss); b.crate(-20, -39, 1.2, 0, 'stone', moss);
    b.crate(12, -11, 1, 0, 'stone', moss); b.crate(-12, -11, 1, 0, 'stone', moss);
    // arcos de pedra
    b.box(24, 3.6, 30, 30, 4.6, 32, 'stone', moss);
    b.box(-30, 3.6, 30, -24, 4.6, 32, 'stone', moss);
    b.box(-4, 3.8, 20, 4, 4.8, 22, 'stone', moss);
  },
};

const SPECS: Record<MapId, MapSpec> = { sahel: SAHEL, porto: PORTO, vila: VILA, usina: USINA, gelo: GELO, templo: TEMPLO };

export const MAP_LIST: MapInfo[] = [
  { id: 'sahel', name: 'Sahel', tag: 'Deserto', desc: 'Meio com portas, túnel coberto e passarela.', colors: ['#d9b97c', '#5d9ad6'] },
  { id: 'porto', name: 'Porto', tag: 'Docas', desc: 'Contêineres, corredores longos e meio aberto.', colors: ['#8f9396', '#2f5f7a'] },
  { id: 'vila', name: 'Vila', tag: 'Vilarejo', desc: 'Compacto: vielas, praça com fonte. Ótimo para Wingman.', colors: ['#eee6d6', '#4f97e0'] },
  { id: 'usina', name: 'Usina', tag: 'Industrial', desc: 'Corredores cobertos e salão central com máquinas.', colors: ['#8d8f8c', '#8a7a3a'] },
  { id: 'gelo', name: 'Gelo', tag: 'Neve', desc: 'Campo aberto com cabanas, spawns em cantos opostos.', colors: ['#e9eef2', '#7a5a3e'] },
  { id: 'templo', name: 'Templo', tag: 'Selva', desc: 'Ruínas: bombsite A elevado, B entre colunas.', colors: ['#8e9478', '#3f5a2e'] },
];

export const isMapId = (v: unknown): v is MapId => typeof v === 'string' && v in SPECS;

const cache = new Map<MapId, MapData>();
const navDone = new Set<MapId>();

/** Geometria do mapa (cacheada). A navegação dos bots só é gerada com ensureNav. */
export function buildMap(id: MapId = 'sahel'): MapData {
  const key = isMapId(id) ? id : 'sahel';
  let m = cache.get(key);
  if (!m) { m = buildFromSpec(SPECS[key]); cache.set(key, m); }
  return m;
}

/** Gera (uma vez) a malha de navegação dos bots para o mapa. */
export function ensureNav(map: MapData, _world?: World) {
  const id = map.id as MapId;
  if (navDone.has(id) && map.nav.nodes.length) return;
  // navegação gerada com as portas abertas (os bots abrem as portas ao passar)
  const w = new World(map);
  for (const d of map.doors) w.off.add(d.box);
  generateNav(map, w);
  navDone.add(id);
}
