import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const backendPort = Number(process.env.SMART_AGRI_BACKEND_PORT) || 3000
const backendTarget = `http://127.0.0.1:${backendPort}`

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: backendTarget,
        changeOrigin: true,
        xfwd: true,
      },
      '/socket.io': {
        target: backendTarget,
        changeOrigin: true,
        xfwd: true,
        ws: true,
      },
    },
  },
})
