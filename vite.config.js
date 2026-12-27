import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// "npm run build:demo" swaps the real database for made-up data kept in memory.
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo'
  const file = p => fileURLToPath(new URL(p, import.meta.url))
  return {
    plugins: [react()],
    resolve: { alias: { '@api': file(demo ? './src/demo/api.jsx' : './src/api.js') } },
    base: demo ? './' : '/',
    build: demo ? { outDir: 'dist-demo', assetsInlineLimit: 1e6, cssCodeSplit: false, rolldownOptions: { output: { codeSplitting: false } } } : {},
  }
})
