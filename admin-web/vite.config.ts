import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// في التطوير: الطلبات لـ /api و /uploads بتتحوّل للـ Backend على البورت 3000
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/uploads': 'http://localhost:3000',
    },
  },
});
