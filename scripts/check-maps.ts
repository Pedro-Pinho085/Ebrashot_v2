// Verifica cada mapa: malha de navegação gerada, conexão spawn -> bombsites e spawns livres.
// Uso: npm run check:maps
import { type MapId, buildMap, ensureNav } from '../src/shared/maps';
import { MAP_LIST } from '../src/shared/maps';
import { Nav } from '../src/shared/nav';
import { World } from '../src/shared/world';

let fail = 0;
for (const { id } of MAP_LIST) {
  const t0 = Date.now();
  const map = buildMap(id as MapId);
  const world = new World(map);
  ensureNav(map, world);
  const nav = new Nav(map.nav, world);
  const ms = Date.now() - t0;
  const problems: string[] = [];
  const from = { T: nav.nearest(map.spawns.T[0]), CT: nav.nearest(map.spawns.CT[0]) };
  for (const team of ['T', 'CT'] as const) {
    for (const site of ['A', 'B'] as const) {
      const to = map.plantNodes[site][0];
      const path = nav.path(from[team], to);
      if (path[0] !== from[team] || path[path.length - 1] !== to) problems.push(`${team}->${site} sem caminho`);
    }
    if (map.spawns[team].length < 5) problems.push(`poucos spawns ${team}: ${map.spawns[team].length}`);
  }
  const tc = nav.path(from.T, from.CT);
  if (tc[0] !== from.T) problems.push('TR->CT sem caminho');
  for (const s of ['A', 'B'] as const) if (map.plantNodes[s].length === 0) problems.push(`site ${s} sem nós`);
  console.log(`${id.padEnd(7)} caixas=${map.boxes.length} nós=${map.nav.nodes.length} arestas=${map.nav.edges.length} spawns T=${map.spawns.T.length} CT=${map.spawns.CT.length} plant A=${map.plantNodes.A.length} B=${map.plantNodes.B.length} (${ms} ms) ${problems.length ? 'PROBLEMAS: ' + problems.join('; ') : 'ok'}`);
  if (problems.length) fail++;
}
process.exit(fail ? 1 : 0);
