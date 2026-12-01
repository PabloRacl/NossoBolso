/// <reference types="vitest" />
import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { nossoBolsoTerminalPlugin } from './scripts/viteTerminalPlugin';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['VITE_', 'NEXT_PUBLIC_']);
  const supabaseUrl = (env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const supabaseKey = (
    env.VITE_SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const isSupabaseConfigured = Boolean(
    supabaseUrl &&
      supabaseKey &&
      !supabaseUrl.includes('placeholder') &&
      !supabaseUrl.includes('sua-url') &&
      supabaseKey.length > 20
  );

  return {
    clearScreen: false,
    plugins: [
      react(),
      nossoBolsoTerminalPlugin({
        appName: 'NOSSO BOLSO',
        version: '2.0.0',
        supabaseUrl,
        supabaseConfigured: isSupabaseConfigured,
      }),
    ],
    test: {
      globals: true,
      environment: 'node',
    },
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: 3000,
      open: true,
    },
    esbuild: {
      drop: mode === 'production' ? ['debugger'] : [],
    },
    build: {
      target: 'es2020',
      sourcemap: false,
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('recharts')) return 'vendor-charts';
              if (id.includes('framer-motion')) return 'vendor-motion';
              if (id.includes('lucide-react')) return 'vendor-icons';
              if (id.includes('dexie')) return 'vendor-db';
              if (id.includes('supabase')) return 'vendor-cloud';
              if (id.includes('pdfjs-dist')) return undefined;
              return 'vendor-core';
            }
          },
        },
      },
    },
  };
});
