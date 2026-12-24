import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // /api/login.php -> http://localhost/fish-stock/backend/api/login.php
      '/api': {
        target: 'http://localhost',
        changeOrigin: true,
        rewrite: (path) => '/fish-stock/backend' + path,
      },
    },
  },
})
