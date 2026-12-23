import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  // GitHub Pages serves the site from /Speech-Writer/; the deploy workflow sets this.
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
  // The Whisper worker loads the model code on demand, which needs module workers.
  worker: { format: 'es' },
})
