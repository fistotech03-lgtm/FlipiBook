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
    resolve: {
      alias: {
        '@frontend': path.resolve(import.meta.dirname, '../Frontend/src'),
        react: path.resolve(import.meta.dirname, 'node_modules/react'),
        'react-dom': path.resolve(import.meta.dirname, 'node_modules/react-dom'),
        'react-redux': path.resolve(import.meta.dirname, 'node_modules/react-redux'),
        'react-router-dom': path.resolve(import.meta.dirname, 'node_modules/react-router-dom'),
        '@reduxjs/toolkit': path.resolve(import.meta.dirname, 'node_modules/@reduxjs/toolkit'),
        'lucide-react': path.resolve(import.meta.dirname, 'node_modules/lucide-react'),
        axios: path.resolve(import.meta.dirname, 'node_modules/axios'),
        '@tanstack/react-query': path.resolve(import.meta.dirname, '../Frontend/node_modules/@tanstack/react-query'),
        'swiper/css/bundle': path.resolve(import.meta.dirname, '../Frontend/node_modules/swiper/swiper-bundle.css'),
        'swiper/bundle': path.resolve(import.meta.dirname, '../Frontend/node_modules/swiper/swiper-bundle.mjs'),
      },
      dedupe: [
        'react',
        'react-dom',
        'react-redux',
        'react-router-dom',
        '@reduxjs/toolkit',
        '@tanstack/react-query',
      ],
    },
    server: {
      port: 5174,
      host: '0.0.0.0',
      allowedHosts: true,
      fs: {
        allow: ['..'],
      },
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
