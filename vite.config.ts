import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'probe-launch-mark',
      transformIndexHtml(html) {
        // Keep the first paint independent of React, Three and the icon request.
        const mark = readFileSync(new URL('./public/probe.svg', import.meta.url), 'utf8')
        return html.replace('<!--probe-mark-->', mark)
      },
    },
  ],
  server: { host: '127.0.0.1', port: 5173, proxy: { '/api': { target: 'http://127.0.0.1:8739' } } },
  build: { chunkSizeWarningLimit: 890 },
})
