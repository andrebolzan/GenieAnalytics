import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  optimizeDeps: { exclude: ['@genieanalytics/cpe-map'], include: ['leaflet'] },
  base: '/analytics/',
  server: {
    host: '127.0.0.1',
    proxy: {
      '/analytics/api': {
        target: process.env.ANALYTICS_API_PROXY || 'http://127.0.0.1:3081',
        changeOrigin: true,
      },
    },
  },
})
