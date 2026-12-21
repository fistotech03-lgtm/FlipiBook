import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backendTarget =
    env.VITE_BACKEND_URL ||
    env.BACKEND_URL ||
    process.env.BACKEND_URL ||
    'http://localhost:8000';

  return {
    plugins: [react(), tailwindcss()],
    optimizeDeps: {
      include: ['gifuct-js'],
    },
    worker: {
      format: 'es',
    },
    resolve: {
      alias: {
        '@shared': path.resolve(__dirname, 'src/shared'),
      },
      dedupe: [
        'react',
        'react-dom',
        'react-redux',
        'react-router-dom',
        '@reduxjs/toolkit',
      ],
    },
    server: {
      port: 5174,
      host: '0.0.0.0',
      allowedHosts: true,
      proxy: {
        '/api': {
          target: backendTarget,
          changeOrigin: true,
          secure: false,
        },
        '/storage': {
          target: backendTarget,
          changeOrigin: true,
          secure: false,
        },
        '/hdri': {
          target: backendTarget,
          changeOrigin: true,
          secure: false,
        },
        '/textures': {
          target: backendTarget,
          changeOrigin: true,
          secure: false,
        },
        '/socket.io': {
          target: backendTarget,
          changeOrigin: true,
          ws: true,
          secure: false,
        },
      },
    },
  };
});
