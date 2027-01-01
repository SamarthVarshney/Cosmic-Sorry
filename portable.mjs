import { build } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'

// Build a single offline document that can be opened directly from disk.
const result = await build({
  logLevel: 'error',
  build: {
    write: false,
    assetsInlineLimit: Infinity,
    rollupOptions: { output: { inlineDynamicImports: true } }
  }
})
const files = result.output
const icon = files.find(f => f.fileName.endsWith('.svg'))
const css = files.find(f => f.fileName.endsWith('.css')).source
const js = files.find(f => f.type === 'chunk' && f.isEntry).code
const html = files.find(f => f.fileName === 'index.html').source
  .replace('./'+icon.fileName, 'data:image/svg+xml;base64,'+Buffer.from(icon.source).toString('base64'))
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>'+css+'</style>')
  .replace(/<script type="module"[^>]*><\/script>/, () => '<script type="module">'+js+'</script>')

if (/(?:src|href)="\.\/assets\//.test(html)) throw Error('External assets found')
mkdirSync('out', {recursive:true})
writeFileSync('out/Cosmic-Sorry.html', html)
console.log('Created out/Cosmic-Sorry.html')
