import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';


function unwrapUtilitiesLayer() {
  return {
    name: "unwrap-tailwind-utilities-layer",
    enforce: "post" as const,
    generateBundle: {
      order: "post" as const,
      handler(_options: unknown, bundle: Record<string, { type: string; source?: string | Uint8Array }>) {
      for (const [fileName, asset] of Object.entries(bundle)) {
        if (!fileName.endsWith(".css") || asset.type !== "asset" || typeof asset.source !== "string") continue;
        let css = asset.source;
        // Remove utilities from upfront @layer order declaration (keep theme, base, components)
        css = css.replace(/@layer\s+theme\s*,\s*base\s*,\s*components\s*,\s*utilities\s*;/g, "@layer theme, base, components;");
        // Unwrap every @layer utilities{...} block so utilities outrank unlayered host element resets (button,input,select{color:inherit})
        const marker = "@layer utilities{";
        let out = "";
        let pos = 0;
        while (true) {
          const idx = css.indexOf(marker, pos);
          if (idx === -1) {
            out += css.slice(pos);
            break;
          }
          out += css.slice(pos, idx);
          let depth = 1;
          let i = idx + marker.length;
          while (i < css.length && depth > 0) {
            if (css[i] === "{") depth++;
            else if (css[i] === "}") depth--;
            i++;
          }
          out += css.slice(idx + marker.length, i - 1);
          pos = i;
        }
        asset.source = out;
      }
      },
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/netops-academy-mirror/',
  plugins: [react(), tailwindcss(), unwrapUtilitiesLayer()],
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
