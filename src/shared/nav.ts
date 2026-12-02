import type { NavGraph } from './map';
import type { V3 } from './math';
import type { World } from './world';

export class Nav {
  adj: number[][];
  private gS: Float64Array;
  private came: Int32Array;
  private stamp: Int32Array;
  private run = 0;

  constructor(public g: NavGraph, private world: World) {
    this.adj = g.nodes.map(() => []);
    for (const [a, b] of g.edges) { this.adj[a].push(b); this.adj[b].push(a); }
    const n = g.nodes.length;
    this.gS = new Float64Array(n);
    this.came = new Int32Array(n);
    this.stamp = new Int32Array(n);
  }

  /** Nó mais próximo (testa linha de visão só nos 8 mais próximos). */
  nearest(p: V3, requireLos = true): number {
    const N = this.g.nodes;
    if (!N.length) return 0;
    const K = 8;
    const bestD: number[] = [], bestI: number[] = [];
    for (let i = 0; i < N.length; i++) {
      const n = N[i];
      const d = (n.x - p.x) ** 2 + (n.z - p.z) ** 2 + (n.y - p.y) ** 2 * 4;
      if (bestD.length === K && d >= bestD[K - 1]) continue;
      let k = bestD.length;
      while (k > 0 && bestD[k - 1] > d) k--;
      bestD.splice(k, 0, d); bestI.splice(k, 0, i);
      if (bestD.length > K) { bestD.pop(); bestI.pop(); }
    }
    if (!requireLos) return bestI[0];
    for (const i of bestI) {
      const n = N[i];
      if (this.world.los({ x: p.x, y: p.y + 1, z: p.z }, { x: n.x, y: n.y + 1, z: n.z })) return i;
    }
    return bestI[0];
  }

  /** A* com heap binário; custos levemente aleatórios para variar as rotas dos bots. */
  path(from: number, to: number): number[] {
    if (from === to) return [to];
    const N = this.g.nodes;
    if (!N[from] || !N[to]) return [to];
    const run = ++this.run;
    const { gS, came, stamp } = this;
    const tx = N[to].x, tz = N[to].z;
    const h = (i: number) => Math.hypot(N[i].x - tx, N[i].z - tz);
    const heapI: number[] = [], heapF: number[] = [];
    const push = (i: number, f: number) => {
      let k = heapI.length;
      heapI.push(i); heapF.push(f);
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heapF[p] <= f) break;
        heapI[k] = heapI[p]; heapF[k] = heapF[p]; k = p;
      }
      heapI[k] = i; heapF[k] = f;
    };
    const pop = (): number => {
      const top = heapI[0];
      const li = heapI.pop()!, lf = heapF.pop()!;
      if (heapI.length) {
        let k = 0;
        const n = heapI.length;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= n) break;
          if (c + 1 < n && heapF[c + 1] < heapF[c]) c++;
          if (heapF[c] >= lf) break;
          heapI[k] = heapI[c]; heapF[k] = heapF[c]; k = c;
        }
        heapI[k] = li; heapF[k] = lf;
      }
      return top;
    };
    stamp[from] = run; gS[from] = 0; came[from] = -1;
    push(from, h(from));
    while (heapI.length) {
      const cur = pop();
      if (cur === to) {
        const out = [cur];
        let c = cur;
        while (came[c] >= 0) { c = came[c]; out.push(c); }
        return out.reverse();
      }
      const gc = gS[cur];
      for (const nb of this.adj[cur]) {
        const w = Math.hypot(N[cur].x - N[nb].x, N[cur].z - N[nb].z) * (0.9 + Math.random() * 0.3);
        const tg = gc + w;
        if (stamp[nb] !== run || tg < gS[nb]) {
          stamp[nb] = run; gS[nb] = tg; came[nb] = cur;
          push(nb, tg + h(nb));
        }
      }
    }
    return [to];
  }
}
