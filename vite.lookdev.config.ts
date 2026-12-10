import { defineConfig } from 'vite';

// Bundle único (IIFE) da prévia de visual; scripts/build-lookdev.mjs embute no HTML.
export default defineConfig({
  build: {
    outDir: 'dist-lookdev',
    emptyOutDir: true,
    lib: { entry: 'lookdev/main.ts', formats: ['iife'], name: 'Lookdev', fileName: () => 'lookdev.js' },
  },
});
