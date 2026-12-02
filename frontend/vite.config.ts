import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// El proxy /api y /uploads evita problemas de CORS en desarrollo
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    allowedHosts: ['localhost', 'lvh.me', '.lvh.me', 'localtest.me'],
    proxy: {
      '/api': 'http://localhost:4000',
      '/uploads': 'http://localhost:4000',
      '/favicon.png': 'http://localhost:4000',
      '/apple-touch-icon.png': 'http://localhost:4000',
      '/logo-publico.png': 'http://localhost:4000',
    },
  },
});
