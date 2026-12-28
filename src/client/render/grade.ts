import * as THREE from 'three';

/**
 * Gradação de cor por mapa dentro do tone mapping (ACES → saturação → contraste em curva S → tons divididos → lift).
 * Sem pow(): sem pós, isto roda em cada fragmento desenhado (sobreposição inclusa), então precisa ser barato.
 * Funciona como uma LUT analítica: zero passe extra, vale com e sem pós-processamento (a saída do pós usa
 * a mesma função) e na névoa, que passa pelo mesmo `toneMapping()`.
 * Por que não uma LUT 3D em textura: o jogo desenha direto na tela quando não há pós, e uma textura de LUT
 * exigiria um passe de tela cheia em todas as predefinições (custo real em vídeo integrado).
 * Jogabilidade: os ajustes são leves (saturação ±8%, contraste ≤ 8%, tons ≤ 6%) e o lift segura as sombras,
 * então nada fica mais escuro a ponto de esconder alguém.
 */

interface Grade { sat: number; con: number; sh: [number, number, number]; hi: [number, number, number]; lift: number }

const GRADES: Record<string, Grade> = {
  // deserto: altas quentes, sombras levemente frias (contraste de temperatura do sol duro)
  sahel: { sat: 1.06, con: 1.06, sh: [0.97, 1.0, 1.04], hi: [1.04, 1.0, 0.95], lift: 0.004 },
  // docas: tarde fria, aço e mar
  porto: { sat: 0.96, con: 1.05, sh: [0.96, 1.0, 1.05], hi: [1.02, 1.0, 0.97], lift: 0.004 },
  // vilarejo mediterrâneo: limpo e claro
  vila: { sat: 1.05, con: 1.03, sh: [0.98, 0.99, 1.03], hi: [1.02, 1.01, 0.97], lift: 0.003 },
  // industrial ao entardecer: teal nas sombras, laranja nas luzes
  usina: { sat: 0.92, con: 1.08, sh: [0.95, 1.0, 1.05], hi: [1.06, 0.99, 0.91], lift: 0.005 },
  // neve: frio, saturação contida (o branco da neve não vira azul)
  gelo: { sat: 0.95, con: 1.04, sh: [0.96, 0.99, 1.05], hi: [1.0, 1.0, 1.01], lift: 0.004 },
  // selva: verdes ricos nas sombras, luz dourada
  templo: { sat: 1.04, con: 1.05, sh: [0.97, 1.02, 0.98], hi: [1.03, 1.01, 0.94], lift: 0.004 },
};

const ORIGINAL = THREE.ShaderChunk.tonemapping_pars_fragment;
const IDENTITY = 'vec3 CustomToneMapping( vec3 color ) { return color; }';

const v3 = (a: [number, number, number]) => `vec3( ${a.map((x) => x.toFixed(4)).join(', ')} )`;

/** Escreve a gradação do mapa no tone mapping customizado (vale para os shaders compilados depois). */
export function setGrade(mapId: string) {
  const g = GRADES[mapId] ?? { sat: 1, con: 1, sh: [1, 1, 1], hi: [1, 1, 1], lift: 0 };
  const fn = `vec3 CustomToneMapping( vec3 color ) {
	color = ACESFilmicToneMapping( color );
	float grL = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
	vec3 c = mix( vec3( grL ), color, ${g.sat.toFixed(4)} );
	c = mix( c, c * c * ( 3.0 - 2.0 * c ), ${((g.con - 1) * 4).toFixed(4)} );
	c *= mix( ${v3(g.sh)}, ${v3(g.hi)}, smoothstep( 0.03, 0.5, grL ) );
	c += ${g.lift.toFixed(4)} * ( 1.0 - c );
	return clamp( c, 0.0, 1.0 );
}`;
  if (!ORIGINAL.includes(IDENTITY)) { console.warn('grade: tone mapping do three mudou; gradação desligada'); return false; }
  THREE.ShaderChunk.tonemapping_pars_fragment = ORIGINAL.replace(IDENTITY, fn);
  return true;
}

/** Tone mapping da cena: ACES puro ou ACES + gradação. Devolve true se mudou (shaders precisam recompilar). */
export function applyGradeMode(renderer: THREE.WebGLRenderer, on: boolean): boolean {
  const tm = on ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;
  if (renderer.toneMapping === tm) return false;
  renderer.toneMapping = tm;
  return true;
}
