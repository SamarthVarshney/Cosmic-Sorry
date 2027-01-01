import * as THREE from 'three'
import type { PhraseAtlasEntry } from './textAtlas'

export const COPIES = 200
const { sin, cos, PI } = Math
const V = THREE.Vector3

// Curves run from the cleft of the heart out into two billowing lobes.
// Broad gas sheets, folded rims and loose strands share a common flow.
const rim = new THREE.CatmullRomCurve3([
  new V(0, 192, 0), new V(119, 287, 56), new V(274, 332, 0),
  new V(418, 297, -55), new V(493, 181, -8), new V(475, 53, 42),
  new V(381, -72, 70), new V(221, -202, 2), new V(77, -293, -35),
  new V(0, -365, 0),
])
const colors = [
  ['#ff9760','#ff5266','#ff167f','#ba22ff','#5d42fd','#9838ff','#ff418c','#ff9c6a'],
  ['#ff9a72','#e45bff','#7445ff','#206dff','#11e8fa','#468aff','#a568ff','#ff9c6a']
].map(row => row.map(hex => new THREE.Color(hex).convertLinearToSRGB()))

function tint(side:number, t:number) {
  const palette = colors[side]
  const u = THREE.MathUtils.clamp(t, 0, 0.999) * (palette.length - 1)
  return palette[Math.floor(u)].clone().lerp(palette[Math.ceil(u)], u % 1)
}

function strand(t:number, side:number, band:number, phase:number) {
  const p = rim.getPoint(t)
  const k = side ? 1 : -1
  const a = t * PI
  const fold = sin(7*a + k + phase) * 23 + cos(15*a - k + phase) * 9
    + sin(23*a + 2*phase) * 4
  const offset = fold + band * (56 + 29*sin(5*a + k)) + 19*cos(4*a+phase)
  p.x = k * (p.x + offset * sin(a) + 19*sin(3*a+k))
  p.y += offset * cos(a) + 24*sin(6*a + k) + 20*k*sin(a)
  p.z += 85 * sin(5*a + phase) + 50*band
  return p
}

export function weave(entries: PhraseAtlasEntry[]) {
  const rng = (n=1) => THREE.MathUtils.seededRandom() * n
  THREE.MathUtils.seededRandom(2718)
  const normal = () => rng()+rng()+rng()+rng()-2
  const white = new THREE.Color(1, 0.96, 0.93)
  const count = entries.length * COPIES
  const languages = Array.from({length:count}, (_, i) => i % entries.length)
  for(let i=count-1; i>0; i--) {
    const j = Math.floor(rng(i+1))
    ;[languages[i],languages[j]] = [languages[j],languages[i]]
  }

  const words = []
  const dust = []
  for(let i=0; i<count; i++) {
    const side = i % 2
    const t = 0.002 + rng(0.996)
    const diffuse = i % 9 < 2
    const band = Math.floor(rng(13)) - 6
    const phase = band*1.75
    const layer = diffuse ? 1 + normal()*2.1 : band * .225
    const p = strand(t,side,layer,phase)
    const dir = strand(t+.001,side,layer,phase).sub(p).normalize()
    const spread = diffuse ? 141 : 5 + 22*(1+sin(phase+t*20))
    p.x += normal()*spread
    p.y += normal()*spread
    p.z += normal()*spread*1.5
    if (diffuse) p.x *= 1.55
    const color = tint(side,t + normal()*.055 + layer*.032)
    if (rng()<.08) color.setRGB(1,.58,.24)
    color.lerp(white, Math.pow(rng(),4)*.9)
    const entry = entries[languages[i]]
    const scale = (diffuse ? 3 + rng()**6 * 11 : 2.3 + rng()**3 * 4.5)
    const height = scale * Math.min(1.45, 9/entry.aspect)
    const alpha = diffuse ? .16+rng(.6) : .16+rng(.38)
    // One of the outer diffuse strands continues to orbit the heart.
    const orbit = i % 9 === 0
    words.push({p, dir, color, entry, height, alpha, orbit})
    if (i % 13 === 0) dust.push({p, color, size:75+rng(170), alpha:.017, flare:0})
  }

  // Star field and a few bright diffraction spikes interleaved with the type.
  for(let i=0;i<6800;i++) {
    const p = new V(normal()*1550,normal()*1040,rng(1250)-960)
    const color = tint(i%2,rng()).lerp(white,rng())
    dust.push({p,color,size:2+rng()**4*5,alpha:.25+rng(.75),flare:1})
  }
  for(let i=0;i<72;i++) {
    const p = i<42 ? words[i*83].p : new V(normal()*1120,normal()*840,rng(400)-200)
    const color = tint(i%2,rng()).lerp(white,.48)
    dust.push({p,color,size:26 + rng()**3*94,alpha:1+rng(.85),flare:2})
  }
  return {words,dust}
}
