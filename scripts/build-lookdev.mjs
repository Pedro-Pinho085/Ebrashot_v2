// Gera dist-lookdev/preview.html: a prévia de visual num único arquivo (abre em qualquer navegador).
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

execSync('npx vite build -c vite.lookdev.config.ts --logLevel warn', { stdio: 'inherit' });
const js = readFileSync('dist-lookdev/lookdev.js', 'utf8').replace(/<\/script/gi, '<\\/script');
const page = readFileSync('lookdev/page.html', 'utf8').replace('<!--BUNDLE-->', () => `<script>${js}</script>`);
writeFileSync('dist-lookdev/preview.html', page);
console.log(`dist-lookdev/preview.html (${(page.length / 1024).toFixed(0)} KB)`);
