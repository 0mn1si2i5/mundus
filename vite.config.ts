import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { reshapedDelivery } from './scripts/reshaped-earth/deliveryPlugin';

export default defineConfig({
  plugins: [react(), reshapedDelivery()],
  base: './',
  build: {
    target: 'es2022',
    // The public V1 artifact intentionally excludes browser source maps.
    sourcemap: false,
    // Vite emits the exact bundled dependency notices into the deployed artifact.
    license: { fileName: 'THIRD_PARTY_NOTICES.md' },
    // Three.js is intentionally isolated as a cacheable 190 kB gzip vendor chunk.
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Both R3F and the shell use these modules. Letting R3F capture
          // even the preload helper makes Three a static dependency of App.
          if (
            /\/node_modules\/(react|react-dom|scheduler|zustand)\//.test(id) ||
            id.includes('vite/preload-helper')
          )
            return 'react-vendor';
          if (id.includes('/node_modules/three/')) return 'three';
          if (id.includes('/node_modules/@react-three/')) return 'react-three';
          if (
            id.includes('/node_modules/d3-geo/') ||
            id.includes('/node_modules/topojson-client/') ||
            // Picking uses 110m. The wordmark builder reads 50m offline.
            id.includes('/src/data/generated/mundus-countries-110m.json')
          ) {
            return 'geo';
          }
        },
      },
    },
  },
});
