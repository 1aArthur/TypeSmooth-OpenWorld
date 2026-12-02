import { defineConfig } from 'astro/config';
import solidJs from '@astrojs/solid-js';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  integrations: [solidJs()],
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
  vite: {
    plugins: [tailwindcss()],
    server: {
      proxy: {
        '/api': {
          target: process.env.PUBLIC_API_PROXY_TARGET || 'http://127.0.0.1:8080',
          changeOrigin: true,
        },
        '/ws': {
          target: process.env.PUBLIC_WS_PROXY_TARGET || 'ws://127.0.0.1:8080',
          ws: true,
        },
      },
    },
  },
});
