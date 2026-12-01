import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  base: mode === "desktop" ? "./" : "/",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: mode === "desktop" ? "dist-desktop" : "dist",
    rollupOptions: {
      output: { manualChunks: (id) => id.includes('/node_modules/zrender/') ? 'chart-renderer' : undefined },
    },
  },
  server: {
    host: '127.0.0.1',
    proxy: { '/api': process.env.ECONOMIND_API_TARGET ?? 'http://127.0.0.1:8000' },
    watch: {
      // Editors and tooling write atomic temp files next to the source on Windows;
      // watching them makes chokidar fail with EBUSY and stops the dev server.
      ignored: ['**/*.tmp', '**/.*.tmpdir/**', '**/*.tmpdir/**'],
    },
  },
}))
