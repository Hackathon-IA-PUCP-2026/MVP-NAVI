import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `npm run dev`   -> http://localhost:5173 (recarga al instante; /api va al backend en :8000)
// `npm run build` -> compila en ../app/web, que es lo que sirve FastAPI (el jurado no necesita Node)
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '../app/web',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
