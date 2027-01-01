import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ optimizeDeps:{noDiscovery:true}, server:{middlewareMode:true,hmr:false}, logLevel:'error' })
try {
  const { LANGUAGES } = await server.ssrLoadModule('/src/cosmic/data/languages.ts')
  const { weave } = await server.ssrLoadModule('/src/cosmic/graphics/cosmicGeometry.ts')
  const { DURATION, tour, progress } = await server.ssrLoadModule('/src/cosmic/graphics/timeline.ts')
  assert.equal(LANGUAGES.length,117)
  assert.equal(new Set(LANGUAGES.map(l=>l.name)).size,117)
  assert.equal(LANGUAGES[0].phrase,'I am sorry my Sweetheart')
  assert.ok(LANGUAGES.every(l=>l.phrase.trim() && l.fontFamily))
  const {words} = weave(LANGUAGES.map(language=>({ language, aspect:8 })))
  assert.equal(words.length,23400)
  const counts = new Map()
  for(const {entry,p,dir,height} of words) {
    assert.ok(Number.isFinite(p.length()) && dir.length() > .99 && height > 0)
    const key = entry.language
    counts.set(key,1+(counts.get(key) ?? 0))
  }
  for(const l of LANGUAGES) assert.equal(counts.get(l),200,l.name)
  for(let t=0;t<=DURATION;t+=.25) {
    const step = tour(t)
    assert.ok(Number.isFinite(step.target.length()) && step.distance > 0)
  }
  assert.ok(tour(0).target.equals(tour(DURATION).target))
  assert.equal(tour(0).distance,tour(DURATION).distance)
  assert.deepEqual(progress(DURATION),{phrases:23400,languages:117,phase:4})
  assert.equal(progress(4.2).phrases,5400)
  assert.equal(progress(8.2).phrases,23400)
  assert.equal(tour(3).quote,0)
  assert.equal(tour(33).quote,1)
  for(let i=0;i<5;i++) assert.ok(tour(21+1.9*i).language)
  console.log('Verified 23,400 words, 200 copies per language and the full camera path.')
} finally {
  await server.close()
}
