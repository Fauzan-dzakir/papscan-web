import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Saat pengembangan, /api diteruskan ke backend FastAPI (python run.py di folder backend),
// jadi web dan API terlihat satu alamat dan cookie login ikut terkirim.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, open: true, proxy: { '/api': 'http://localhost:8000' } },
})
