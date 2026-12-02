import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({ root: 'desktop', base: './', plugins: [vue(), tailwindcss()], build: { outDir: '../dist/renderer', emptyOutDir: true } });
