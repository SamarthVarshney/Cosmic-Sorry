import { defineConfig } from 'vite'
import { readFileSync, readdirSync } from 'node:fs'

const license = path => readFileSync(path + 'LICENSE', 'utf8')
const fonts = 'node_modules/@fontsource/'
const copyrights = new Set(readdirSync(fonts).map(name => license(fonts+name+'/').split('\n')[0]))
const notices = [
  license(''), license('node_modules/three/'),
  ...copyrights, license(fonts+'space-grotesk/').split('\n').slice(1).join('\n')
].join('\n')

export default defineConfig({
  base: './',
  plugins: [{
    name: 'include-licenses',
    transformIndexHtml(html) {
      return html.replace('</body>', '<!--\n'+notices+'\n-->\n</body>')
    }
  }]
})
