import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({ root: 'web', base: './', plugins: [vue(), tailwindcss()], server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8787' } }, build: { outDir: '../dist/web', emptyOutDir: true } });
