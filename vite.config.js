import { defineConfig } from 'vite';

// `npm run build` splits the big libraries (three.js, the map code) into their own cached chunks.
// `npm run export` inlines everything into one HTML file (scripts/inline.mjs), so it keeps one bundle.
const singleFile = process.env.npm_lifecycle_event === 'export';

export default defineConfig({
  build: {
    chunkSizeWarningLimit: singleFile ? 2500 : 1200,
    rollupOptions: singleFile ? {} : {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/three/')) return 'three';
          if (/\/(d3-[a-z]+|topojson-client|world-atlas)\//.test(id)) return 'map';
          return 'vendor';
        },
      },
    },
  },
});
