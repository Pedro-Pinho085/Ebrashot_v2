import * as THREE from 'three';
import { type Emblem, type GraffitiDef, type ParsedSpec, type StickerDef, graffitiById, stickerById } from '../../shared/items';
import type { WeaponModel } from './models';

// Adesivos, grafites e o visor do Contador, tudo desenhado por código num canvas (sem imagens externas).

function iconPath(ctx: CanvasRenderingContext2D, icon: Emblem, cx: number, cy: number, r: number, fg: string, bg: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = fg; ctx.strokeStyle = fg; ctx.lineWidth = r * 0.12; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const star = (n: number, ro: number, ri: number) => {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n, rr = i % 2 ? ri : ro; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  };
  switch (icon) {
    case 'star': star(5, r, r * 0.42); break;
    case 'skull':
      ctx.beginPath(); ctx.arc(0, -r * 0.15, r * 0.7, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-r * 0.4, r * 0.3, r * 0.8, r * 0.45);
      ctx.fillStyle = bg;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * r * 0.28, -r * 0.15, r * 0.19, 0, Math.PI * 2); ctx.fill(); }
      ctx.beginPath(); ctx.moveTo(0, r * 0.05); ctx.lineTo(-r * 0.1, r * 0.25); ctx.lineTo(r * 0.1, r * 0.25); ctx.fill();
      for (let i = -1; i <= 1; i++) ctx.fillRect(i * r * 0.2 - r * 0.03, r * 0.45, r * 0.06, r * 0.3);
      break;
    case 'bolt':
      ctx.beginPath(); ctx.moveTo(r * 0.2, -r); ctx.lineTo(-r * 0.5, r * 0.1); ctx.lineTo(-r * 0.02, r * 0.1); ctx.lineTo(-r * 0.25, r); ctx.lineTo(r * 0.55, -r * 0.15); ctx.lineTo(r * 0.06, -r * 0.15); ctx.closePath(); ctx.fill();
      break;
    case 'crown':
      ctx.beginPath(); ctx.moveTo(-r * 0.8, r * 0.5); ctx.lineTo(-r * 0.8, -r * 0.4); ctx.lineTo(-r * 0.4, 0); ctx.lineTo(0, -r * 0.7); ctx.lineTo(r * 0.4, 0); ctx.lineTo(r * 0.8, -r * 0.4); ctx.lineTo(r * 0.8, r * 0.5); ctx.closePath(); ctx.fill();
      ctx.fillRect(-r * 0.8, r * 0.58, r * 1.6, r * 0.18);
      break;
    case 'heart':
      ctx.beginPath(); ctx.moveTo(0, r * 0.75);
      ctx.bezierCurveTo(-r * 1.1, 0, -r * 0.7, -r * 0.95, 0, -r * 0.35);
      ctx.bezierCurveTo(r * 0.7, -r * 0.95, r * 1.1, 0, 0, r * 0.75); ctx.fill();
      break;
    case 'target':
      for (const k of [0.9, 0.6, 0.3]) { ctx.beginPath(); ctx.arc(0, 0, r * k, 0, Math.PI * 2); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke();
      break;
    case 'flame':
      ctx.beginPath(); ctx.moveTo(0, -r);
      ctx.bezierCurveTo(r * 0.9, -r * 0.2, r * 0.7, r * 0.9, 0, r * 0.9);
      ctx.bezierCurveTo(-r * 0.8, r * 0.9, -r * 0.8, 0, -r * 0.2, -r * 0.3);
      ctx.bezierCurveTo(-r * 0.1, 0, r * 0.1, -r * 0.4, 0, -r); ctx.fill();
      break;
    case 'snow':
      for (let i = 0; i < 6; i++) { ctx.save(); ctx.rotate((i * Math.PI) / 3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r); ctx.moveTo(0, -r * 0.6); ctx.lineTo(-r * 0.22, -r * 0.8); ctx.moveTo(0, -r * 0.6); ctx.lineTo(r * 0.22, -r * 0.8); ctx.stroke(); ctx.restore(); }
      break;
    case 'paw':
      ctx.beginPath(); ctx.ellipse(0, r * 0.3, r * 0.45, r * 0.38, 0, 0, Math.PI * 2); ctx.fill();
      for (const [x, y] of [[-0.55, -0.15], [-0.2, -0.55], [0.2, -0.55], [0.55, -0.15]]) { ctx.beginPath(); ctx.ellipse(x * r, y * r, r * 0.17, r * 0.22, 0, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'bird':
      ctx.beginPath(); ctx.ellipse(-r * 0.1, r * 0.1, r * 0.55, r * 0.35, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.35, -r * 0.3, r * 0.25, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(r * 0.55, -r * 0.35); ctx.lineTo(r * 1, -r * 0.2); ctx.lineTo(r * 0.55, -r * 0.15); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-r * 0.6, r * 0.2); ctx.lineTo(-r * 1, r * 0.7); ctx.lineTo(-r * 0.35, r * 0.4); ctx.fill();
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(r * 0.4, -r * 0.35, r * 0.06, 0, Math.PI * 2); ctx.fill();
      break;
    case 'leaf':
      ctx.beginPath(); ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * 0.9, 0, 0, r); ctx.quadraticCurveTo(-r * 0.9, 0, 0, -r); ctx.fill();
      ctx.strokeStyle = bg; ctx.lineWidth = r * 0.07; ctx.beginPath(); ctx.moveTo(0, -r * 0.8); ctx.lineTo(0, r * 0.9); ctx.stroke();
      break;
    case 'dice':
      ctx.fillRect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5);
      ctx.fillStyle = bg;
      for (const [x, y] of [[-0.4, -0.4], [0.4, -0.4], [0, 0], [-0.4, 0.4], [0.4, 0.4]]) { ctx.beginPath(); ctx.arc(x * r, y * r, r * 0.13, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'pepper':
      ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.5); ctx.quadraticCurveTo(r * 0.9, -r * 0.4, r * 0.4, r * 0.95); ctx.quadraticCurveTo(-r * 0.6, 0, -r * 0.3, -r * 0.5); ctx.fill();
      ctx.strokeStyle = '#2e7d32'; ctx.beginPath(); ctx.moveTo(-r * 0.25, -r * 0.5); ctx.quadraticCurveTo(-r * 0.4, -r * 0.9, 0, -r); ctx.stroke();
      break;
    case 'cup':
      ctx.fillRect(-r * 0.6, -r * 0.3, r * 1, r * 1);
      ctx.beginPath(); ctx.arc(r * 0.45, r * 0.2, r * 0.25, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      for (const x of [-0.35, -0.05]) { ctx.beginPath(); ctx.moveTo(x * r, -r * 0.45); ctx.quadraticCurveTo((x + 0.15) * r, -r * 0.7, x * r, -r * 0.95); ctx.stroke(); }
      break;
    case 'eye':
      ctx.beginPath(); ctx.moveTo(-r, 0); ctx.quadraticCurveTo(0, -r * 0.9, r, 0); ctx.quadraticCurveTo(0, r * 0.9, -r, 0); ctx.fill();
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2); ctx.fill();
      break;
    case 'wave':
      for (let k = 0; k < 3; k++) { ctx.beginPath(); for (let i = 0; i <= 20; i++) { const x = -r + (i / 20) * 2 * r; ctx.lineTo(x, (k - 1) * r * 0.45 + Math.sin(i * 0.65) * r * 0.15); } ctx.stroke(); }
      break;
    case 'none': break;
  }
  ctx.restore();
}

function shapePath(ctx: CanvasRenderingContext2D, shape: StickerDef['shape'], s: number) {
  const c = s / 2, r = s * 0.46;
  ctx.beginPath();
  switch (shape) {
    case 'circle': ctx.arc(c, c, r, 0, Math.PI * 2); break;
    case 'diamond': ctx.moveTo(c, c - r); ctx.lineTo(c + r, c); ctx.lineTo(c, c + r); ctx.lineTo(c - r, c); break;
    case 'hex': for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); } break;
    case 'star': for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.55 : r; ctx.lineTo(c + Math.cos(a) * rr, c + Math.sin(a) * rr); } break;
    case 'shield': ctx.moveTo(c - r * 0.85, c - r * 0.8); ctx.lineTo(c + r * 0.85, c - r * 0.8); ctx.lineTo(c + r * 0.85, c); ctx.quadraticCurveTo(c + r * 0.7, c + r * 0.7, c, c + r); ctx.quadraticCurveTo(c - r * 0.7, c + r * 0.7, c - r * 0.85, c); break;
    case 'banner': ctx.moveTo(c - r, c - r * 0.42); ctx.lineTo(c + r, c - r * 0.42); ctx.lineTo(c + r * 0.86, c); ctx.lineTo(c + r, c + r * 0.42); ctx.lineTo(c - r, c + r * 0.42); ctx.lineTo(c - r * 0.86, c); break;
  }
  ctx.closePath();
}

const canvases = new Map<string, HTMLCanvasElement>();

/** Desenho do adesivo/grafite (128 px, fundo transparente). */
export function emblemCanvas(id: string, size = 128): HTMLCanvasElement | null {
  const key = `${id}|${size}`;
  const hit = canvases.get(key);
  if (hit) return hit;
  const st = stickerById(id), gr = graffitiById(id);
  if (!st && !gr) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  const s = size;
  if (st) drawSticker(ctx, st, s); else drawGraffiti(ctx, gr!, s);
  canvases.set(key, cv);
  return cv;
}

function drawSticker(ctx: CanvasRenderingContext2D, st: StickerDef, s: number) {
  shapePath(ctx, st.shape, s);
  ctx.fillStyle = st.bg; ctx.fill();
  if (st.fin === 1) {
    // holográfico: arco-íris translúcido por cima
    const g = ctx.createLinearGradient(0, 0, s, s);
    ['#ff004c', '#ffb300', '#00e676', '#00b0ff', '#d500f9'].forEach((c, i) => g.addColorStop(i / 4, c));
    ctx.globalAlpha = 0.35; ctx.fillStyle = g; ctx.fill(); ctx.globalAlpha = 1;
  }
  ctx.lineWidth = s * 0.045;
  ctx.strokeStyle = st.fin === 3 ? '#ffd54f' : '#ffffff';
  ctx.stroke();
  const hasText = !!st.text;
  if (st.icon !== 'none') iconPath(ctx, st.icon, s / 2, hasText ? s * 0.4 : s / 2, s * (hasText ? 0.2 : 0.28), st.fg, st.bg);
  if (hasText) {
    ctx.fillStyle = st.fg;
    ctx.font = `900 ${Math.round(s * (st.text.length > 6 ? 0.13 : 0.2))}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(st.text, s / 2, st.icon === 'none' ? s / 2 : s * 0.7);
  }
  if (st.fin === 2) {
    // brilhante: faíscas
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [x, y, r] of [[0.25, 0.3, 0.04], [0.72, 0.25, 0.03], [0.7, 0.72, 0.035]]) { ctx.beginPath(); ctx.arc(x * s, y * s, r * s, 0, Math.PI * 2); ctx.fill(); }
  }
}

function drawGraffiti(ctx: CanvasRenderingContext2D, gr: GraffitiDef, s: number) {
  // spray: contorno escuro e respingos ao redor
  ctx.globalAlpha = 0.92;
  const draw = (col: string, grow: number) => {
    if (gr.icon !== 'none') iconPath(ctx, gr.icon, s / 2, gr.text ? s * 0.4 : s / 2, s * (gr.text ? 0.26 : 0.36) + grow, col, 'rgba(0,0,0,0)');
    if (gr.text) {
      ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = grow * 2;
      ctx.font = `900 ${Math.round(s * (gr.text.length > 3 ? 0.22 : 0.36))}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const y = gr.icon === 'none' ? s / 2 : s * 0.78;
      if (grow) ctx.strokeText(gr.text, s / 2, y);
      ctx.fillText(gr.text, s / 2, y);
    }
  };
  draw('rgba(10,10,10,0.85)', s * 0.03);
  draw(gr.color, 0);
  ctx.fillStyle = gr.color;
  let h = 7;
  for (let i = 0; i < 26; i++) { h = (h * 16807) % 2147483647; const a = (h % 628) / 100, d = s * (0.3 + ((h >> 8) % 100) / 600); ctx.beginPath(); ctx.arc(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, s * 0.006 + ((h >> 4) % 5) * 0.6, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
}

export function emblemDataURL(id: string, size = 96): string {
  return emblemCanvas(id, size)?.toDataURL() ?? '';
}

const textures = new Map<string, THREE.CanvasTexture>();
function emblemTexture(id: string): THREE.CanvasTexture | null {
  let t = textures.get(id);
  if (!t) {
    const cv = emblemCanvas(id, 128);
    if (!cv) return null;
    t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    textures.set(id, t);
  }
  return t;
}

const planeGeo = new THREE.PlaneGeometry(1, 1);

/** Contador: visor preto com os dígitos em laranja. */
function counterTexture(n: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 48;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#0b0c0d'; ctx.fillRect(0, 0, 128, 48);
  ctx.strokeStyle = '#3a3d42'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, 124, 44);
  ctx.fillStyle = '#ff8a1e'; ctx.font = '700 30px ui-monospace, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(n).padStart(6, '0'), 64, 26);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Cola os adesivos (lado esquerdo, o que aparece na primeira pessoa) e o visor do Contador. */
export function addWeaponDecals(m: WeaponModel, spec: ParsedSpec, knife: boolean) {
  m.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m.root);
  if (box.isEmpty()) return;
  const h = box.max.y - box.min.y, len = box.max.z - box.min.z;
  const x = box.min.x - 0.0006;
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  if (!knife) {
    const size = Math.min(0.046, Math.max(0.026, h * 0.22));
    spec.stickers.forEach((id, i) => {
      if (!id) return;
      const tex = emblemTexture(id);
      if (!tex) return;
      const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.05, polygonOffset: true, polygonOffsetFactor: -2 });
      const p = new THREE.Mesh(planeGeo, mat);
      p.scale.setScalar(size);
      p.rotation.y = -Math.PI / 2;
      p.position.set(x, lerp(box.min.y, box.max.y, 0.68), lerp(box.min.z, box.max.z, 0.3 + i * (len > 0.5 ? 0.1 : 0.15)));
      p.name = 'sticker';
      m.root.add(p);
    });
  }
  if (spec.count !== undefined) {
    const mat = new THREE.MeshBasicMaterial({ map: counterTexture(spec.count), polygonOffset: true, polygonOffsetFactor: -2 });
    const p = new THREE.Mesh(planeGeo, mat);
    p.scale.set(0.026, 0.0098, 1);
    p.rotation.y = -Math.PI / 2;
    if (knife) p.position.set(-0.0035, 0.002, -0.055);
    else p.position.set(x, lerp(box.min.y, box.max.y, 0.45), lerp(box.min.z, box.max.z, len > 0.5 ? 0.72 : 0.62));
    p.name = 'counter';
    m.root.add(p);
  }
}

/** Grafite na parede (1,1 m), virado para a normal. */
export function makeSpray(id: string): THREE.Mesh | null {
  const tex = emblemTexture(id);
  if (!tex) return null;
  const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, opacity: 0.95 });
  const m = new THREE.Mesh(planeGeo, mat);
  m.scale.setScalar(1.1);
  return m;
}
