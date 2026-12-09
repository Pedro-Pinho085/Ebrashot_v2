import type { Server } from 'node:http';
import { defineConfig } from 'vite';
import { handleApi, initAccounts } from './server/accounts';
import { attachGameServer } from './server/rooms';

// No modo dev o servidor multiplayer roda acoplado ao próprio Vite (mesma porta, rota /ws).
export default defineConfig({
  server: { port: 5173, host: true },
  preview: { port: 4173 },
  build: {
    target: 'es2020',
    // o Three.js sozinho passa de 500 kB; o aviso fica para os chunks do próprio jogo
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // Three.js num arquivo próprio: muda pouco entre versões, então o navegador reaproveita o cache
        manualChunks: (id) => (id.includes('/node_modules/three/') ? 'three' : undefined),
      },
    },
  },
  plugins: [
    {
      name: 'ebrashot-game-server',
      configureServer(server) {
        if (server.httpServer) attachGameServer(server.httpServer as Server);
        // contas em dev: grava em ./data (fora do git)
        void initAccounts();
        server.middlewares.use((req, res, next) => {
          const path = (req.url ?? '').split('?')[0];
          if (path.startsWith('/api/')) void handleApi(req, res, path); else next();
        });
      },
    },
  ],
});
