import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { reshapedDelivery } from './scripts/reshaped-earth/deliveryPlugin';

export default defineConfig({
  plugins: [react(), reshapedDelivery()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
