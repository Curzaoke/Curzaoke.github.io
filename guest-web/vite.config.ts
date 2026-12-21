import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';

const isPagesBuild = process.env.PAGES_BUILD === '1';

export default defineConfig({
  base: isPagesBuild ? './' : '/',
  plugins: isPagesBuild ? [react()] : [react(), cloudflare()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
