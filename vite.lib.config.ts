import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  build: {
    lib: {
      entry: {
        core: resolve(__dirname, 'src/core/index.ts'),
        embed: resolve(__dirname, 'src/embed/index.ts'),
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    outDir: 'dist-lib',
    emptyOutDir: true,
    sourcemap: true,
    copyPublicDir: false,
  },
});
