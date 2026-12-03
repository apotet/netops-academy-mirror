import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/netops-academy-mirror/',
  plugins: [react(), tailwindcss()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: 'dist-practice-embed',
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: {
      entry: path.resolve(process.cwd(), 'src/labs-workbench/practiceEmbedEntry.tsx'),
      formats: ['es'],
      fileName: () => 'practice-studio.js',
    },
    rollupOptions: {
      output: {
        assetFileNames: (assetInfo) => {
          if (assetInfo.names?.some((n) => n.endsWith('.css')) || assetInfo.name?.endsWith('.css')) {
            return 'practice-studio.css';
          }
          return 'practice-studio-[name][extname]';
        },
        inlineDynamicImports: true,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), '.'),
    },
  },
});
