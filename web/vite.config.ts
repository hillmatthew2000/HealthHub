/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

// In development the Vite server proxies API and health requests to a local
// API so the app can use its same-origin default without CORS. Point
// HEALTHHUB_API_PROXY at another API to develop against it.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.HEALTHHUB_API_PROXY || 'http://localhost:8080'
  return {
    plugins: [
      // Every component uses <script setup> or setup(), so the Options API
      // (data, methods, mixins and the rest) is compiled out of Vue, which
      // takes about 4 kB, 1.6 kB gzipped, off the entry chunk. ESLint
      // (vue/component-api-style) keeps it that way.
      vue({ features: { optionsAPI: false } }),
      tailwindcss(),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': { target, changeOrigin: true },
        '/health': { target, changeOrigin: true },
      },
    },
    build: {
      sourcemap: false,
    },
    test: {
      environment: 'jsdom',
      // Loading jsdom again for every test file was half the run. The vm
      // pool loads it once per worker and still gives each file a fresh
      // window and module graph.
      pool: 'vmThreads',
      include: ['src/**/*.spec.ts'],
      restoreMocks: true,
      css: { include: [/src[\\/]style\.css/] },
    },
  }
})
