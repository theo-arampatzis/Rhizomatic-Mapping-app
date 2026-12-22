import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

/** A library contains a literal U+FFFD, which some hosts take for a corrupt file. Escape it. */
const escapeReplacementChar = (): Plugin => ({
  name: 'escape-replacement-char',
  generateBundle(_, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type === 'chunk') file.code = file.code.replaceAll('\uFFFD', '\\uFFFD')
    }
  },
})

// `--mode single` bundles the whole app into one HTML file, for sharing a preview.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'single' ? [escapeReplacementChar(), viteSingleFile()] : [])],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 4000 },
}))
