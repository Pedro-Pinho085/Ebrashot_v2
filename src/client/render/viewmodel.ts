import type { MapLook } from '../../shared/map';
import * as THREE from 'three';
import type { Team } from '../../shared/constants';
import type { PlayerState } from '../../shared/player';
import { type WeaponId, WEAPONS } from '../../shared/weapons';
import { GeoBuilder, type WeaponModel, buildWeapon, withPaint } from './models';
import { gloveById, parseSpec } from '../../shared/items';
import type { PaintCtx } from '../../shared/skins';
import { textures } from './textures';

const POSE: Partial<Record<WeaponId, [number, number, number]>> = {
  ak47: [0.12, -0.14, -0.3], m4a1: [0.12, -0.14, -0.3], awp: [0.14, -0.19, -0.44],
  glock: [0.11, -0.115, -0.36], usp: [0.11, -0.115, -0.36], deagle: [0.11, -0.12, -0.36], elite: [0.125, -0.125, -0.37],
  knife: [0.155, -0.2, -0.33], he: [0.13, -0.13, -0.27], flash: [0.13, -0.13, -0.27], smoke: [0.13, -0.13, -0.27],
  molotov: [0.13, -0.15, -0.27], c4: [0.02, -0.17, -0.3],
  // ferramentas de cabo longo ficam mais baixas e afastadas que a faca; o escudo cobre o lado esquerdo com o visor na mira
  axe: [0.175, -0.27, -0.4], hammer: [0.175, -0.27, -0.4], wrench: [0.17, -0.25, -0.38], fists: [0.15, -0.17, -0.3],
  shield: [-0.06, -0.26, -0.6], health: [0.12, -0.13, -0.26], bump: [0.13, -0.15, -0.3], breach: [0.13, -0.15, -0.3],
  // bullpups: o corpo vai para trás da empunhadura, então ficam mais à frente e mais baixas
  p90: [0.15, -0.2, -0.64], famas: [0.15, -0.205, -0.62], aug: [0.15, -0.21, -0.62],
};

/** Posição padrão por categoria (armas sem pose própria em POSE). */
const CLASS_POSE: Partial<Record<string, [number, number, number]>> = {
  pistol: [0.11, -0.115, -0.36], zeus: [0.11, -0.12, -0.34], smg: [0.12, -0.13, -0.3], rifle: [0.12, -0.14, -0.3],
  shotgun: [0.12, -0.15, -0.32], lmg: [0.15, -0.2, -0.44], sniper: [0.14, -0.19, -0.42], grenade: [0.13, -0.13, -0.27],
};

/**
 * Orientação fixa da faca (estilo CS): lâmina para cima e um pouco para a frente e para dentro da tela,
 * fio voltado para a frente e o lado da lâmina à mostra. Golpes e balanço são somados por cima, no espaço da câmera.
 */
const KNIFE_Q = (() => {
  const d = new THREE.Vector3(-0.3, 1.0, -0.55).normalize(); // para onde a ponta aponta
  const f = new THREE.Vector3(-0.6, 0, -1).normalize(); // para onde o fio aponta (antes de ortogonalizar)
  const e = f.sub(d.clone().multiplyScalar(f.dot(d))).normalize();
  const Z = d.clone().negate(), Y = e.clone().negate(), X = new THREE.Vector3().crossVectors(Y, Z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
})();
const _spinQ = new THREE.Quaternion();
const _eul = new THREE.Euler();
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const _negZ = new THREE.Vector3(0, 0, -1);
const _wrist = new THREE.Vector3(), _elbow = new THREE.Vector3(), _dir = new THREE.Vector3();
const _offQ = new THREE.Quaternion(), _elbowQ = new THREE.Quaternion();

const GLOVE = 0x2a2420, KNUCKLE = 0x3a3029;
const SQ2 = Math.SQRT2;

/** Paleta das luvas por time: T usa luva de couro sem dedos (pontas de pele), CT luva tática fechada com protetor rígido. */
interface GlovePal { glove: number; pad: number; tip: number; cuff: number }
const GLOVES: Record<Team, GlovePal> = {
  T: { glove: GLOVE, pad: KNUCKLE, tip: 0xb98a68, cuff: GLOVE },
  CT: { glove: 0x23262a, pad: 0x3a4048, tip: 0x23262a, cuff: 0x23262a },
};

/** Prisma de seção quadrada ao longo de Z: meia-largura hsA na ponta -Z, hsB na ponta +Z, centrado em z. */
function sqPrism(g: GeoBuilder, hsA: number, hsB: number, len: number, color: number, z: number) {
  const geo = new THREE.CylinderGeometry(hsB * SQ2, hsA * SQ2, len, 4, 1).rotateY(Math.PI / 4);
  g.add(geo, color, [0, 0, z], [Math.PI / 2, 0, 0]);
}

/** Caixa com as quinas chanfradas (low poly, mas pega luz nas bordas). Geometria em cache por tamanho. */
const _cbox = new Map<string, THREE.BufferGeometry>();
function chamferBox(w: number, h: number, d: number) {
  const key = `${w.toFixed(4)}|${h.toFixed(4)}|${d.toFixed(4)}`;
  let geo = _cbox.get(key);
  if (!geo) {
    const b = Math.min(0.0018, Math.min(w, h, d) * 0.2);
    const s = new THREE.Shape([new THREE.Vector2(-w / 2, -h / 2), new THREE.Vector2(w / 2, -h / 2), new THREE.Vector2(w / 2, h / 2), new THREE.Vector2(-w / 2, h / 2)]);
    geo = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 1 });
    geo.translate(0, 0, -(d - 2 * b) / 2);
    _cbox.set(key, geo);
  }
  return geo;
}
function cb(g: GeoBuilder, w: number, h: number, d: number, color: number, pos: [number, number, number], rot?: [number, number, number]) {
  g.add(chamferBox(w, h, d), color, pos, rot);
}

/**
 * Mão enluvada low poly em blocos chanfrados, fechada em volta de um bastão ao longo de Z local,
 * com meia-largura rx (em X) e meia-altura ry (em Y).
 * side = 1: mão direita — dorso em +X, base da palma em -Y, dedos passam pela frente (+Y) e terminam no lado -X.
 * side = -1 espelha. top = lado (±Z) onde ficam indicador e polegar. trigger = indicador esticado para o gatilho.
 */
function boxHand(g: GeoBuilder, pal: GlovePal, rx: number, ry: number, side: 1 | -1, top: 1 | -1 = 1, trigger = false) {
  const t = 0.0165; // espessura dos dedos
  const L = 0.076; // largura da mão (4 dedos)
  const ox = rx + t / 2, oy = ry + t / 2;
  // dorso, base da palma e o "monte" do polegar
  cb(g, 0.02, ry * 2 + t * 1.5, L, pal.glove, [side * (rx + 0.01), -t * 0.2, 0]);
  cb(g, rx * 2 + t, t, L * 0.92, pal.glove, [side * t * 0.35, -oy, top * -0.003]);
  cb(g, t * 1.1, t * 1.3, 0.032, pal.glove, [-side * (ox - 0.002), -ry * 0.55, top * 0.016]);
  // protetor do dorso + costura
  cb(g, 0.006, ry * 1.5, L * 0.66, pal.pad, [side * (rx + 0.022), -0.004, top * -0.004]);
  g.box(0.0015, ry * 1.9, 0.0025, 0x151311, [side * (rx + 0.0205), -0.003, top * (L * 0.36)]);
  const fw = 0.0166, gap = 0.0016;
  const reach = [1.0, 1.1, 1.04, 0.88]; // dedo médio mais comprido, mindinho mais curto
  for (let i = 0; i < 4; i++) {
    const w = i === 3 ? fw * 0.84 : fw;
    const z = top * (L / 2 - fw / 2 - i * (fw + gap));
    // nó do dedo (protetor), sobressai na quina entre o dorso e a frente
    cb(g, 0.011, 0.011, w * 1.02, pal.pad, [side * (rx + 0.007), oy + 0.002, z]);
    if (i === 0 && trigger) {
      // indicador esticado até o gatilho, ponta levemente curvada
      cb(g, t * 0.85, 0.024, w * 0.9, pal.glove, [side * rx * 0.35, oy + 0.006, z]);
      cb(g, t * 0.8, 0.02, w * 0.86, pal.tip, [-side * rx * 0.25, oy + 0.026, z + top * 0.002], [0, 0, side * 0.35]);
      continue;
    }
    const r = reach[i];
    cb(g, rx * 2 + t * 0.6, t, w, pal.glove, [-side * t * 0.2, oy, z]); // falange por cima do bastão
    const dl = (ry + t * 0.3) * r;
    cb(g, t, dl * 0.55, w, pal.glove, [-side * ox, oy - dl * 0.27, z]); // desce pelo outro lado (luva)
    cb(g, t * 0.92, dl * 0.5, w * 0.95, pal.tip, [-side * ox, oy - dl * 0.78, z]); // falange média/ponta
    cb(g, t * 0.85, t * 0.7, w * 0.92, pal.tip, [-side * (ox - t * 0.5), oy - dl * 1.02, z]); // ponta dobrada para a palma
  }
  // polegar em dois blocos: base enluvada e ponta, deitado ao lado apontando para a frente
  const tz = top * (L / 2 + 0.005);
  cb(g, t * 1.05, 0.026, t * 1.05, pal.glove, [-side * (ox + 0.003), ry * 0.05, tz]);
  cb(g, t * 0.92, 0.02, t * 0.95, pal.tip, [-side * (ox + 0.003), ry * 0.05 + 0.022, tz + top * 0.002], [top * 0.15, 0, 0]);
}

/** Keyframe de animação: [tempo 0..1, px, py, pz, rx, ry, rz, easing do trecho que termina aqui] */
type Key = [number, number, number, number, number, number, number, 'smooth' | 'fast' | 'slow'];

// Golpes da faca no estilo CS. Offsets no espaço da câmera: rz > 0 inclina a ponta para a esquerda,
// rx < 0 tomba a ponta para a frente. Último valor de cada key = spin da lâmina em torno do próprio eixo.
// corte leve 1: diagonal da direita (alto) para a esquerda (baixo)
const SLASH_A: Key[] = [
  [0, 0, 0, 0, 0, 0, 0, 'smooth'],
  [0.18, 0.05, 0.04, 0.03, 0.15, -0.1, -0.45, 'smooth'], // arma o golpe à direita, ponta para fora
  [0.45, -0.2, -0.05, -0.1, -0.55, 0.25, 1.15, 'fast'], // corta atravessando a tela
  [0.62, -0.23, -0.07, -0.09, -0.6, 0.28, 1.25, 'slow'], // termina o movimento
  [1, 0, 0, 0, 0, 0, 0, 'smooth'],
];
// corte leve 2 (revés): volta da esquerda para a direita
const SLASH_B: Key[] = [
  [0, 0, 0, 0, 0, 0, 0, 'smooth'],
  [0.18, -0.1, 0.03, 0.02, 0.1, 0.15, 0.6, 'smooth'], // cruza para a esquerda
  [0.45, 0.08, -0.06, -0.1, -0.5, -0.25, -0.75, 'fast'], // corta de volta
  [0.62, 0.1, -0.08, -0.09, -0.55, -0.28, -0.82, 'slow'],
  [1, 0, 0, 0, 0, 0, 0, 'smooth'],
];
// golpe forte: puxa a faca para trás e para cima, estocada com a ponta para a frente, segura e volta
const STAB: Key[] = [
  [0, 0, 0, 0, 0, 0, 0, 'smooth'],
  [0.34, 0.035, 0.04, 0.09, 0.32, -0.05, -0.12, 'slow'], // carrega: recolhe a mão para trás
  [0.48, -0.06, 0.03, -0.25, -0.78, 0.1, 0.2, 'fast'], // estocada para a frente, ponta descendo
  [0.64, -0.065, 0.025, -0.26, -0.82, 0.1, 0.2, 'slow'], // segura no alvo
  [1, 0, 0, 0, 0, 0, 0, 'smooth'],
];
// inspeção da faca: traz para o centro, mostra um lado, gira a lâmina no próprio eixo, mostra o outro lado e devolve
const KNIFE_INSPECT: Array<[number, number, number, number, number, number, number, number]> = [
  // t, px, py, pz, rx, ry, rz, spin
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0.18, -0.07, 0.05, 0.02, 0.1, -0.55, 0.35, 0],
  [0.32, -0.07, 0.05, 0.02, 0.1, -0.6, 0.35, 0],
  [0.56, -0.08, 0.06, 0.02, 0.05, -0.5, 0.25, Math.PI * 2],
  [0.66, -0.06, 0.05, 0.02, 0.1, 0.65, -0.1, Math.PI * 2],
  [0.82, -0.06, 0.05, 0.02, 0.12, 0.7, -0.12, Math.PI * 2],
  [1, 0, 0, 0, 0, 0, 0, Math.PI * 2],
];

function sampleInspect(t: number): number[] {
  let i = 1;
  while (i < KNIFE_INSPECT.length - 1 && t > KNIFE_INSPECT[i][0]) i++;
  const a = KNIFE_INSPECT[i - 1], b = KNIFE_INSPECT[i];
  const u = smooth((t - a[0]) / Math.max(1e-4, b[0] - a[0]));
  const out: number[] = [];
  for (let k = 1; k <= 7; k++) out.push(a[k] + (b[k] - a[k]) * u);
  return out;
}

function sampleKeys(keys: Key[], f: number): number[] {
  let i = 1;
  while (i < keys.length - 1 && f > keys[i][0]) i++;
  const a = keys[i - 1], b = keys[i];
  const u = Math.max(0, Math.min(1, (f - a[0]) / Math.max(1e-4, b[0] - a[0])));
  const e = b[7] === 'fast' ? 1 - Math.pow(1 - u, 3) : b[7] === 'slow' ? u * u : u * u * (3 - 2 * u);
  const out: number[] = [];
  for (let k = 1; k <= 6; k++) out.push((a[k] as number) + ((b[k] as number) - (a[k] as number)) * e);
  return out;
}

class Spring {
  v = 0; x = 0;
  constructor(public k: number, public d: number) {}
  /** Integração semi-implícita com sub-passos: estável mesmo com quedas de FPS. */
  step(target: number, dt: number) {
    let t = Math.min(dt, 0.25);
    while (t > 1e-6) {
      const h = Math.min(t, 1 / 240);
      const a = (target - this.x) * this.k - this.v * this.d;
      this.v += a * h; this.x += this.v * h;
      t -= h;
    }
    if (!Number.isFinite(this.x) || !Number.isFinite(this.v)) { this.x = 0; this.v = 0; }
    this.x = Math.max(-2, Math.min(2, this.x));
    return this.x;
  }
}

/** Viewmodel em primeira pessoa com animações procedurais por molas. */
export class ViewModel {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  private holder = new THREE.Group();
  private models = new Map<string, WeaponModel>();
  private cur: WeaponModel | null = null;
  private curId: WeaponId | '' = '';
  private armParts: THREE.Object3D[] = [];
  private kickLZ = new Spring(220, 22);
  private kickLR = new Spring(200, 20);
  /** Dual Berettas: próximo tiro sai da arma esquerda? */
  private dualLeft = false;
  private flash: THREE.Sprite;
  private flashT = 0;
  private kickZ = new Spring(220, 22);
  private kickR = new Spring(200, 20);
  // balanço da arma ao girar: curto e firme (antes arrastava e deixava a mira com cara de pesada)
  private swayX = new Spring(170, 24);
  private swayY = new Spring(170, 24);
  private kickImpulse = 0;
  private bobT = 0;
  private inspectT = -1;
  private meleeT = -1;
  private meleeHeavy = false;
  private slashDir = 1;
  private time = 0;
  private _team: Team = 'T';
  /** antebraço da faca: fica fora do grupo da faca e é reposicionado a cada quadro (o pulso dobra) */
  private knifeArm: { mesh: THREE.Mesh; wrist: THREE.Vector3; elbow: THREE.Vector3; len: number } | null = null;
  get team() { return this._team; }
  /** trocar de time troca manga e luvas */
  set team(t: Team) {
    if (t === this._team) return;
    this._team = t;
    if (this.curId === 'molotov') { const id = this.curId; this.curId = ''; this.setWeapon(id); } // garrafa (TR) x incendiária (CT)
    else if (this.cur) this.buildArms(this.cur);
  }
  private _gloves = '';
  /** luvas equipadas (spec do item; '' = luvas do time) */
  get gloves() { return this._gloves; }
  set gloves(s: string) {
    if (s === this._gloves) return;
    this._gloves = s;
    if (this.cur) this.buildArms(this.cur);
  }
  /** Paleta e pintura das luvas: as do item equipado ou as do time. */
  private glovePal(): { pal: GlovePal; paint: PaintCtx | null } {
    const sp = parseSpec(this._gloves);
    const def = gloveById(sp?.base);
    if (!sp || !def) return { pal: GLOVES[this.team], paint: null };
    const skin = 0xb98a68;
    const pal: GlovePal = { glove: def.base, pad: def.pad, tip: def.fingerless ? skin : def.base, cuff: def.longCuff ? def.pad : def.base };
    return { pal, paint: sp.paint ? { def: sp.paint, wear: sp.wear, seed: sp.seed, mode: 'glove' } : null };
  }
  /** viewmodel_fov (54..68 no CS) */
  fov = 60;
  /** viewmodel_offset_x/y/z (unidades do CS; 1 unidade ≈ 1 cm aqui) */
  offX = 1; offY = 1; offZ = -1;
  /** cl_bob: escala do balanço ao andar (0 desliga) */
  bob = 1;

  private hemi = new THREE.HemisphereLight(0xfff2dd, 0x6b5a45, 1.6);
  private key = new THREE.DirectionalLight(0xffffff, 1.6);
  private rim = new THREE.DirectionalLight(0xc8dcff, 0.9);

  constructor() {
    this.scene.add(this.hemi);
    this.key.position.set(0.5, 1, 0.6);
    this.scene.add(this.key);
    // luz de recorte vinda de trás/esquerda: destaca as bordas chanfradas das armas e das luvas
    this.rim.position.set(-0.7, 0.5, -1);
    this.scene.add(this.rim);
    this.scene.add(this.camera);
    this.camera.add(this.holder);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures().flash, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.flash.visible = false;
  }

  /**
   * Casa a luz da arma com a do mapa: sol quente como luz principal, céu frio no preenchimento
   * e o mesmo mapa de ambiente para o metal refletir o céu. Sem look volta à luz neutra.
   */
  setLook(look: MapLook | undefined, env: THREE.Texture | null) {
    if (!look) {
      this.hemi.color.setHex(0xfff2dd); this.hemi.groundColor.setHex(0x6b5a45); this.hemi.intensity = 1.6;
      this.key.color.setHex(0xffffff); this.key.intensity = 1.6;
      this.rim.color.setHex(0xc8dcff); this.rim.intensity = 0.9;
      this.scene.environment = null;
      return;
    }
    this.hemi.color.setHex(look.fillSky); this.hemi.groundColor.setHex(look.fillGround);
    this.hemi.intensity = look.fillIntensity * (env ? 0.9 : 1.7);
    this.key.color.setHex(look.sun); this.key.intensity = look.sunIntensity * 0.62;
    this.rim.color.setHex(look.fillSky); this.rim.intensity = 1.1;
    this.scene.environment = env;
    this.scene.environmentIntensity = look.envIntensity * 0.9;
  }

  /** Pré-cria modelos para evitar travadas na troca. */
  warm() { for (const id of Object.keys(POSE) as WeaponId[]) this.get(id); }

  /** Skin equipada em cada arma (primeira pessoa). */
  skinFor: (id: WeaponId) => string = () => '';

  private get(id: WeaponId) {
    const skin = id === 'molotov' ? (this._team === 'CT' ? 'ct' : '') : this.skinFor(id);
    const key = skin ? `${id}|${skin}` : id;
    let m = this.models.get(key);
    if (!m) { m = buildWeapon(id, skin); this.models.set(key, m); }
    return m;
  }

  private buildArms(model: WeaponModel) {
    for (const o of this.armParts) o.removeFromParent();
    this.armParts = [];
    this.knifeArm = null;
    const gp0 = this.glovePal();
    const pal = gp0.pal;
    const paintOnly = [pal.glove, pal.cuff];
    const sleeve = this.team === 'T' ? 0x6e5232 : 0x2f3e57;
    const sleeveDark = this.team === 'T' ? 0x56402a : 0x243048;
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    /** antebraço quadrado (manga + dobra + punho da luva com velcro) de a (fora da tela) até o pulso b */
    const forearm = (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): THREE.Mesh => {
      const len = a.distanceTo(b);
      const g = new GeoBuilder(true);
      const sl = len - 0.07;
      sqPrism(g, 0.025, 0.031, sl, sleeve, -sl / 2); // manga (mais grossa no cotovelo)
      sqPrism(g, 0.029, 0.03, 0.026, sleeveDark, -sl + 0.016); // dobra da manga
      withPaint(gp0.paint, paintOnly, () => {
        sqPrism(g, 0.021, 0.024, 0.08, pal.cuff, -len + 0.035); // punho da luva
        sqPrism(g, 0.0235, 0.0235, 0.014, pal.pad, -len + 0.052); // tira de velcro
      });
      const m = g.mesh();
      m.position.copy(a);
      m.quaternion.setFromUnitVectors(v(0, 0, -1), b.clone().sub(a).normalize());
      parent.add(m); this.armParts.push(m);
      return m;
    };
    const hand = (parent: THREE.Object3D, p: THREE.Vector3, rot: [number, number, number], rx: number, ry: number, side: 1 | -1, top: 1 | -1 = 1, trigger = false) => {
      const g = new GeoBuilder(true);
      withPaint(gp0.paint, paintOnly, () => boxHand(g, pal, rx, ry, side, top, trigger));
      const m = g.mesh();
      m.position.copy(p);
      m.rotation.set(rot[0], rot[1], rot[2]);
      parent.add(m); this.armParts.push(m);
    };
    const GRIP_ROT: [number, number, number] = [-Math.PI / 2 - 0.3, 0, 0];
    const gp = model.grip;
    if (WEAPONS[model.id].cls === 'knife') {
      // pegada de martelo como a faca padrão do CS2: punho fechado no cabo, dedos do lado do fio,
      // indicador e polegar colados na guarda, antebraço saindo pelo canto inferior direito da tela
      hand(model.root, gp.clone().add(v(0, 0.001, 0.004)), [0, 0, Math.PI], 0.0135, 0.019, -1, -1);
      const wrist = gp.clone().add(v(0.004, 0.022, 0.03));
      const dir = v(0.05, 0.75, 1).normalize();
      const elbow = wrist.clone().addScaledVector(dir, 0.46);
      // o antebraço vive no espaço da câmera: em update() ele liga o cotovelo (que quase não gira) ao pulso,
      // então nos golpes quem dobra é o pulso, e o braço não "levanta" para fora da tela
      const mesh = forearm(this.holder, elbow, wrist);
      this.knifeArm = { mesh, wrist, elbow, len: 0.46 };
      return;
    }
    if (model.left && model.right) {
      // Dual Berettas: cada mão na sua arma (os braços acompanham o coice de cada uma)
      hand(model.right, gp, GRIP_ROT, 0.0145, 0.022, 1, 1, true);
      forearm(model.right, v(0.1, -0.24, 0.42), gp.clone().add(v(0.01, -0.05, 0.035)));
      hand(model.left.root, gp, GRIP_ROT, 0.0145, 0.022, -1, 1, true);
      forearm(model.left.root, v(-0.1, -0.24, 0.42), gp.clone().add(v(-0.01, -0.05, 0.035)));
      return;
    }
    const cls = WEAPONS[model.id].cls;
    const handgun = cls === 'pistol' || cls === 'zeus';
    const gun = (WEAPONS[model.id].slot <= 1 && cls !== 'shield') || cls === 'zeus';
    hand(model.root, gp, GRIP_ROT, handgun ? 0.0145 : 0.016, 0.022, 1, 1, gun);
    forearm(model.root, v(0.13, -0.23, 0.4), gp.clone().add(v(0.012, -0.05, 0.035)));
    if (!gun) return; // granadas e afins: uma mão só
    if (handgun) {
      // pegada "thumbs forward" do CS2: a mão esquerda envolve a direita, polegares paralelos ao ferrolho
      const c = gp.clone().add(v(-0.028, -0.01, 0.004));
      hand(model.root, c, [GRIP_ROT[0], 0.3, 0], 0.022, 0.026, -1);
      forearm(model.root, v(-0.21, -0.25, 0.36), c.clone().add(v(-0.022, -0.04, 0.03)));
    } else {
      // mão de apoio por baixo do guarda-mão (palma embaixo, dedos subindo pela direita, polegar por cima à esquerda)
      const c = model.support.clone().add(v(-0.004, 0.026, 0));
      hand(model.root, c, [0, 0, -Math.PI / 2 - 0.45], 0.024, 0.024, 1, -1);
      forearm(model.root, v(-0.25, -0.27, 0.28), c.clone().add(v(-0.026, -0.042, 0.022)));
    }
  }

  setWeapon(id: WeaponId) {
    if (this.curId === id) return;
    if (this.cur) this.holder.remove(this.cur.root);
    const m = this.get(id);
    this.cur = m; this.curId = id;
    this.holder.add(m.root);
    this.buildArms(m);
    m.muzzle.add(this.flash);
    this.dualLeft = false;
    this.flash.visible = false;
    this.inspectT = -1; this.meleeT = -1;
  }

  /** sup: o disparo saiu silenciado (USP-S/M4A1-S com silenciador) */
  onFire(id: WeaponId, sup = !!WEAPONS[id].sound.suppressed) {
    const def = WEAPONS[id];
    this.kickImpulse = def.kick;
    const m = this.cur;
    if (m?.left) {
      // Dual Berettas: os tiros alternam entre as duas armas
      const left = this.dualLeft;
      this.dualLeft = !this.dualLeft;
      (left ? m.left.muzzle : m.muzzle).add(this.flash);
      if (left) { this.kickLZ.v += 1.2 * def.kick; this.kickLR.v += 9 * def.kick; } else { this.kickZ.v += 1.2 * def.kick; this.kickR.v += 9 * def.kick; }
    } else {
      this.kickZ.v += 1.2 * def.kick;
      this.kickR.v += 9 * def.kick;
    }
    if (!sup) {
      this.flash.visible = true; this.flashT = 0.045;
      this.flash.scale.setScalar((def.cls === 'sniper' || def.cls === 'shotgun' || def.cls === 'lmg' ? 0.32 : def.cls === 'smg' ? 0.17 : 0.2) * (0.8 + Math.random() * 0.4));
      this.flash.material.rotation = Math.random() * 6;
    }
    this.inspectT = -1;
  }

  onMelee(heavy: boolean) {
    this.meleeT = 0; this.meleeHeavy = heavy; this.inspectT = -1;
    if (!heavy) this.slashDir = -this.slashDir; // cortes leves alternam ida e volta
  }
  inspect() { if (this.inspectT < 0) this.inspectT = 0; }
  isInspecting() { return this.inspectT >= 0; }

  update(dt: number, st: PlayerState, look: { dx: number; dy: number }, extra: { plantP: number; crouch: number; aspect: number; visible: boolean }) {
    this.time += dt;
    this.camera.aspect = extra.aspect;
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.setWeapon(st.weapon);
    const m = this.cur!;
    const def = WEAPONS[st.weapon];
    this.holder.visible = extra.visible && st.scope === 0;
    if (!this.holder.visible) return;
    const base = POSE[st.weapon] ?? CLASS_POSE[def.cls] ?? [0.12, -0.13, -0.25];
    const speed = Math.hypot(st.vel.x, st.vel.z);
    const sp = Math.min(1, speed / 6) * (st.onGround ? 1 : 0.2) * this.bob;
    this.bobT += dt * (6 + speed * 1.2) * (st.onGround ? 1 : 0.2);
    const bobX = Math.sin(this.bobT) * 0.008 * sp;
    const bobY = -Math.abs(Math.cos(this.bobT)) * 0.01 * sp;
    const idle = Math.sin(this.time * 1.6) * 0.0025;
    // normaliza pelo tempo do quadro: o balanço não muda com o FPS
    const fpsK = 1 / Math.min(4, Math.max(0.25, dt * 60));
    const sx = this.swayX.step(Math.max(-0.02, Math.min(0.02, -look.dx * 0.00035 * fpsK)), dt);
    const sy = this.swayY.step(Math.max(-0.02, Math.min(0.02, look.dy * 0.00035 * fpsK)), dt);
    let kz = this.kickZ.step(0, dt);
    let kr = this.kickR.step(0, dt);
    const klz = this.kickLZ.step(0, dt), klr = this.kickLR.step(0, dt);
    if (m.left && m.right) {
      // cada Beretta recua sozinha; o conjunto não
      m.right.position.z = kz * 0.03; m.right.rotation.x = kr * 0.02;
      m.left.root.position.z = klz * 0.03; m.left.root.rotation.x = klr * 0.02;
      if (m.left.slide) {
        const lb = m.left.slide.userData.bz ?? (m.left.slide.userData.bz = m.left.slide.position.z);
        if (!(st.reloadT > 0)) m.left.slide.position.z = lb + Math.max(0, klz) * 0.02;
      }
      kz = 0; kr = 0;
    }
    // offsets relativos ao padrão do CS (x=1, y=1, z=-1)
    const ox = (this.offX - 1) * 0.012, oy = (this.offZ + 1) * 0.012, oz = -(this.offY - 1) * 0.012;
    let px = base[0] + bobX + sx + ox, py = base[1] + bobY + idle + sy - extra.crouch * 0.01 + oy, pz = base[2] + kz * 0.03 + oz;
    const knife = def.cls === 'knife';
    // só a faca gira na mão (no saque e na inspeção); machado, martelo e chave só balançam
    const twirl = st.weapon === 'knife' ? 1 : 0;
    let rx = kr * 0.02 + sy * 0.6, ry = (knife ? 0 : 0.035) + sx * 1.5, rz = -sx * 2;
    let spin = 0;
    // deploy (a faca sobe girando, como no CS)
    if (st.deployT > 0) {
      const k = Math.min(1, st.deployT / Math.max(0.1, def.deployTime));
      const e = k * k;
      if (knife) { py -= 0.2 * e; px += 0.04 * e; rz -= 0.7 * e; spin = -Math.PI * 2 * smooth(k) * twirl; }
      else { py -= 0.22 * e; rx -= 0.9 * e; }
    }
    // recarga
    if (m.mag) m.mag.position.y = m.mag.userData.baseY ?? (m.mag.userData.baseY = m.mag.position.y);
    if (st.reloadT > 0 && def.reloadTime > 0) {
      const f = 1 - st.reloadT / def.reloadTime;
      const s = Math.sin(Math.min(1, f) * Math.PI);
      rz += s * 0.55; rx += s * 0.22; px -= s * 0.03; py -= s * 0.02;
      if (m.mag) {
        const base = m.mag.userData.baseY as number;
        let off = 0;
        if (f > 0.12 && f < 0.42) off = -0.28 * smooth((f - 0.12) / 0.3);
        else if (f >= 0.42 && f < 0.72) off = -0.28 * (1 - smooth((f - 0.42) / 0.3));
        m.mag.position.y = base + off;
        m.mag.visible = !(f > 0.36 && f < 0.48);
        const lm = m.left?.mag;
        if (lm) { lm.position.y = base + off; lm.visible = m.mag.visible; }
      }
      if (m.slide && f > 0.82) m.slide.position.z = (m.slide.userData.bz ?? (m.slide.userData.bz = m.slide.position.z)) + Math.sin((f - 0.82) / 0.18 * Math.PI) * 0.03;
    } else if (m.mag) {
      m.mag.visible = true;
      if (m.left?.mag) { m.left.mag.visible = true; m.left.mag.position.y = m.mag.position.y; }
    }
    if (m.slide) {
      const bz = m.slide.userData.bz ?? (m.slide.userData.bz = m.slide.position.z);
      if (!(st.reloadT > 0)) m.slide.position.z = bz + Math.max(0, kz) * 0.02;
    }
    // inspeção
    if (this.inspectT >= 0) {
      if (st.reloadT > 0 || st.deployT > 0) this.inspectT = -1;
      else {
        this.inspectT += dt;
        const T = knife ? 3.2 : 2.6, f = this.inspectT / T;
        if (f >= 1) this.inspectT = -1;
        else if (knife) {
          const [dx, dy, dz, drx, dry, drz, dsp] = sampleInspect(f);
          px += dx; py += dy; pz += dz; rx += drx; ry += dry; rz += drz; spin += dsp * twirl;
        } else {
          const a = smooth(Math.min(1, f * 3)) * (1 - smooth(Math.max(0, (f - 0.7) / 0.3)));
          const twist = Math.sin(f * Math.PI * 2) * 0.35;
          ry += a * 0.9 + twist * a; rz += a * 0.5; rx += a * 0.15; px -= a * 0.05; py += a * 0.02;
        }
      }
    }
    // faca
    if (this.meleeT >= 0) {
      this.meleeT += dt;
      const T = this.meleeHeavy ? 0.78 : 0.4;
      const f = this.meleeT / T;
      if (f >= 1) this.meleeT = -1;
      else {
        const keys = this.meleeHeavy ? STAB : this.slashDir > 0 ? SLASH_A : SLASH_B;
        const [dx, dy, dz, drx, dry, drz] = sampleKeys(keys, f);
        px += dx; py += dy; pz += dz; rx += drx; ry += dry; rz += drz;
      }
    }
    // granada: puxando o pino
    if (st.throwT > 0) { const k = 1 - st.throwT / 0.35; py += 0.04 * k; pz += 0.12 * k; rx += 0.5 * k; }
    // plantando
    if (extra.plantP > 0) { py -= 0.05; rx -= 0.4; px += Math.sin(this.time * 30) * 0.004; }
    if (st.weapon === 'c4') {
      const led = m.root.getObjectByName('led');
      if (led) led.visible = Math.sin(this.time * 6) > 0;
    }
    m.root.position.set(px, py, pz);
    if (knife) {
      // offsets no espaço da câmera × orientação fixa; o giro é só da faca dentro da mão (o punho fica fechado)
      m.root.quaternion.setFromEuler(_eul.set(rx, ry, rz)).multiply(KNIFE_Q);
      m.root.children[0].quaternion.copy(_spinQ.setFromAxisAngle(Z_AXIS, spin));
      const ka = this.knifeArm;
      if (ka) {
        // pulso: segue a mão por completo. cotovelo: segue a translação e só 30% da rotação do golpe
        _wrist.copy(ka.wrist).applyQuaternion(m.root.quaternion).add(m.root.position);
        _offQ.setFromEuler(_eul.set(rx, ry, rz));
        _elbowQ.identity().slerp(_offQ, 0.3).multiply(KNIFE_Q);
        _elbow.copy(ka.elbow).applyQuaternion(_elbowQ).add(m.root.position);
        _dir.subVectors(_elbow, _wrist).normalize();
        ka.mesh.position.copy(_wrist).addScaledVector(_dir, ka.len);
        ka.mesh.quaternion.setFromUnitVectors(_negZ, _dir.negate());
      }
    } else m.root.rotation.set(rx, ry, rz);
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.visible = false; }
  }
}

function smooth(x: number) { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); }
