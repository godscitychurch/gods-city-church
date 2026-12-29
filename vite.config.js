import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import android from './src/android.json' with { type: 'json' }

// Android reads this file to know that the APK and this website belong together. Without it the app shows an address bar.
const androidLink = { name: 'android-link', generateBundle() {
  this.emitFile({ type: 'asset', fileName: '.well-known/assetlinks.json', source: JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: android.package, sha256_cert_fingerprints: [android.fingerprint] } }]) })
} }

// "npm run build:demo" swaps the real database for made-up data kept in memory.
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo'
  const file = p => fileURLToPath(new URL(p, import.meta.url))
  return {
    plugins: [react(), !demo && androidLink],
    resolve: { alias: { '@api': file(demo ? './src/demo/api.jsx' : './src/api.js') } },
    base: demo ? './' : '/',
    build: demo ? { outDir: 'dist-demo', assetsInlineLimit: 1e6, cssCodeSplit: false, rolldownOptions: { output: { codeSplitting: false } } } : {},
  }
})
