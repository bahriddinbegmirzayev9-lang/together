import react from '@vitejs/plugin-react'
import { spawn, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

const API_PORT = 8787

/** Starts the realtime server alongside `vite` so one command runs everything. */
function realtimeServer(): Plugin {
  let child: ChildProcess | null = null
  return {
    name: 'together-realtime',
    apply: 'serve',
    configureServer() {
      if (child) return
      child = spawn(process.execPath, [fileURLToPath(new URL('./server/index.ts', import.meta.url))], { stdio: 'inherit', env: { ...process.env, PORT: String(API_PORT) } })
      const stop = () => child?.kill()
      process.once('exit', stop)
      process.once('SIGINT', () => (stop(), process.exit()))
      process.once('SIGTERM', () => (stop(), process.exit()))
    },
  }
}

export default defineConfig({
  plugins: [react(), realtimeServer()],
  server: {
    host: true, // reachable from phones/laptops on the same network
    proxy: {
      '/api': { target: `http://localhost:${API_PORT}`, changeOrigin: false },
      '/ws': { target: `ws://localhost:${API_PORT}`, ws: true },
    },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three/')) return 'three'
          if (id.includes('postprocessing') || id.includes('n8ao')) return 'post'
          if (id.includes('@react-three')) return 'r3f'
        },
      },
    },
  },
})
