import { defineConfig } from 'vite';
export default defineConfig({ root: 'web', base: process.env.ORBITSIM_BASE || '/gravity/', build: { outDir: '../dist', emptyOutDir: true } });
