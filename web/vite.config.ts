import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // the grade model runs in api/grade.py (python api/grade.py -> 127.0.0.1:8000)
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  build: {
    rollupOptions: { input: { main: 'index.html', grader: 'grader.html' } },
  },
})
