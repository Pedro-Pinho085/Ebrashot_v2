// Pré-comprime o build (brotli 11 e gzip 9) para o servidor entregar sem comprimir a cada pedido.
// Sem dependências: usa o zlib do Node.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const root = new URL('../dist/', import.meta.url).pathname;
const EXT = new Set(['.js', '.css', '.html', '.svg', '.json']);
let raw = 0, br = 0, gz = 0;
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const f = join(dir, name);
    if (statSync(f).isDirectory()) { walk(f); continue; }
    if (!EXT.has(extname(f))) continue;
    const buf = readFileSync(f);
    if (buf.length < 1024) continue;
    const b = brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: buf.length } });
    const g = gzipSync(buf, { level: 9 });
    writeFileSync(f + '.br', b);
    writeFileSync(f + '.gz', g);
    raw += buf.length; br += b.length; gz += g.length;
  }
};
walk(root);
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
console.log(`compressão: ${kb(raw)} → brotli ${kb(br)} / gzip ${kb(gz)}`);
