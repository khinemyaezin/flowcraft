import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (
            id.includes('@codemirror') ||
            id.includes('@lezer') ||
            id.includes('@uiw/react-codemirror')
          ) {
            return 'editor';
          }
          if (id.includes('@xyflow')) return 'canvas';
          if (id.includes('@dagrejs')) return 'layout';
          if (id.includes('lucide-react')) return 'icons';
          if (id.includes('react-dom') || id.includes('/react/')) return 'react';
          if (id.includes('zustand')) return 'state';
          return 'vendor';
        },
      },
    },
  },
});
