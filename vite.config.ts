import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite` serves the multi-file project (AI Studio Build Live Preview);
// `vite build` inlines everything into one self-contained HTML file.
export default defineConfig(({ command }) => ({
  base: './',
  plugins: [react(), ...(command === 'build' ? [viteSingleFile()] : [])],
  server: {
    port: 3000,
    host: '0.0.0.0',
    allowedHosts: true,
    // AI Studio disables HMR while its agent edits files.
    hmr: process.env.DISABLE_HMR !== 'true',
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4096,
    assetsInlineLimit: 100_000_000,
  },
}));
