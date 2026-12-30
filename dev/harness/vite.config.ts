import react from '@vitejs/plugin-react'
import {defineConfig} from 'vite'

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  server: {port: Number(process.env.HARNESS_PORT ?? 5179), strictPort: true},
})
