import type { WeaponId } from '../../../shared/weapons';
import type { BuildCtx } from '../weaponCatalog';
import * as gear from './gear';
import * as heavy from './heavy';
import { KNIFE_BUILDERS } from './knives';
import * as misc from './misc';
import * as pistols from './pistols';
import * as rifles from './rifles';
import * as smgs from './smgs';
import * as snipers from './snipers';

type Builder = (c: BuildCtx) => void;

/**
 * Armas remodeladas (fiéis às reais, modeladas em mm). Devolve false para as que ainda usam o catálogo antigo.
 * `lift` sobe o modelo inteiro (mm) para o eixo do cano ficar onde as poses do viewmodel esperam.
 */
export function buildHD(id: WeaponId | 'incendiary', c: BuildCtx): boolean {
  if ((globalThis as { __noHD?: boolean }).__noHD) return false;
  const e = BUILDERS[id];
  if (!e) return false;
  const [f, lift, k = 1] = e;
  // posições de carregador/ferrolho passam pela mesma escala e elevação
  const dy = lift * 0.001;
  const fix = (p: [number, number, number]): [number, number, number] => [p[0] * k, p[1] * k + dy, p[2] * k];
  f({ ...c, setMag: (p) => c.setMag(fix(p)), setSlide: (p) => c.setSlide(fix(p)) });
  for (const geo of c.g.parts) { if (k !== 1) geo.scale(k, k, k); geo.translate(0, dy, 0); }
  for (const geo of [...c.mg.parts, ...c.sg.parts]) if (k !== 1) geo.scale(k, k, k);
  for (const v of [c.muzzle.position, c.grip, c.support]) { v.multiplyScalar(k); v.y += dy; }
  return true;
}

/** Faca cosmética (k-...): mesmo referencial da faca padrão. */
export function buildKnifeHD(type: string, c: BuildCtx): boolean {
  const f = KNIFE_BUILDERS[type];
  if (!f) return false;
  f(c);
  return true;
}

const P = 15;
const LONG = 1.15;
const SMG = 1.1;
/** [construtor, elevação em mm, escala] — armas longas ficam um pouco maiores que as reais para o viewmodel. */
const BUILDERS: Partial<Record<WeaponId | 'incendiary', [Builder, number, number?]>> = {
  deagle: [pistols.deagle, P], glock: [pistols.glock, P], usp: [pistols.usp, P], p2000: [pistols.p2000, P], p250: [pistols.p250, P],
  elite: [pistols.elite, P], fiveseven: [pistols.fiveseven, P], cz75: [pistols.cz75, P], r8: [pistols.r8, 5], tec9: [pistols.tec9, 0],
  ak47: [rifles.ak47, 0, LONG], m4a1: [rifles.m4a1, 0, LONG], m4a1s: [rifles.m4a1s, 0, LONG], galil: [rifles.galil, 0, LONG],
  famas: [rifles.famas, 0, LONG], sg553: [rifles.sg553, 0, LONG], aug: [rifles.aug, 0, LONG],
  mac10: [smgs.mac10, 0, SMG], mp9: [smgs.mp9, 0, SMG], mp7: [smgs.mp7, 0, SMG], mp5sd: [smgs.mp5sd, 0, SMG], ump45: [smgs.ump45, 0, SMG],
  p90: [smgs.p90, 0, SMG], bizon: [smgs.bizon, 0, SMG],
  nova: [heavy.nova, 0, LONG], xm1014: [heavy.xm1014, 0, LONG], sawedoff: [heavy.sawedoff, 0, LONG], mag7: [heavy.mag7, 0, LONG],
  m249: [heavy.m249, 0, LONG], negev: [heavy.negev, 0, LONG],
  knife: [misc.knife, 0], he: [misc.he, 0], flash: [misc.flash, 0], smoke: [misc.smoke, 0], molotov: [misc.molotov, 0], incendiary: [misc.incendiary, 0], decoy: [misc.decoy, 0],
  zeus: [misc.zeus, 15],
  axe: [gear.axe, 0], hammer: [gear.hammer, 0], wrench: [gear.wrench, 0], fists: [gear.fists, 0], shield: [gear.shield, 0],
  snowball: [gear.snowball, 0], tag: [gear.tag, 0], bump: [gear.bump, 0], breach: [gear.breach, 0], health: [gear.health, 0],
  awp: [snipers.awp, 0, LONG], ssg08: [snipers.ssg08, 0, LONG], g3sg1: [snipers.g3sg1, 0, LONG], scar20: [snipers.scar20, 0, LONG],
};
