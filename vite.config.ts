import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // worktree agen/cabang lain di .claude/ tidak boleh memicu muat-ulang dev server
  server: { host: '127.0.0.1', watch: { ignored: ['**/.claude/**'] } },
  build: { chunkSizeWarningLimit: 1200 },
});
