/// <reference types="vitest" />
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  /**
   * Sprint 9 — `vite preview` (used by the Playwright E2E suite) needs
   * the same /api proxy as the dev server, pointed at the E2E backend
   * on port 5001. Without this, the served production build would call
   * /api on its own origin and every request would 404.
   */
  preview: {
    // 5174, not 5173: the OpenShorts dashboard already listens on 5173 in
    // this VM, and preview uses strictPort (it would crash on EADDRINUSE).
    // host 127.0.0.1: vite preview otherwise binds [::1] (IPv6) only and
    // Playwright's webServer wait on http://127.0.0.1:5174/ never succeeds.
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5001',
        changeOrigin: true,
      },
    },
  },
  build: {
    /**
     * Sprint 9 — vendor chunking. Route-level lazy loading alone left the
     * entry chunk at 541 kB (React + router + framer-motion + query in one
     * file). Splitting the big third-party libraries into their own
     * chunks brings every chunk under the 500 kB warning limit; the
     * browser caches vendor chunks across deploys, so repeat visits only
     * fetch the app chunks that changed.
     */
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'query-vendor': ['@tanstack/react-query'],
          'motion-vendor': ['framer-motion'],
          'charts-vendor': ['recharts'],
          'dnd-vendor': ['@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
          'form-vendor': ['react-hook-form', '@hookform/resolvers', 'zod'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/tests/setup.ts'],
    include: ['src/tests/**/*.test.{ts,tsx}'],
  },
});
