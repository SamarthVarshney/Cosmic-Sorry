import "./style.css"
import * as THREE from "three"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import { createLanguageTextAtlas } from "./cosmic/graphics/textAtlas"
import { weave } from "./cosmic/graphics/cosmicGeometry"
import { createCloud } from "./cosmic/graphics/cosmicShaders"
import { DURATION, tour } from "./cosmic/graphics/timeline"
import { el, setupUI, displayLanguage } from "./ui.js"

const canvas = el('gl')
const query = new URLSearchParams(location.search)
const renderMode = query.has('render')
document.body.classList.toggle('render', renderMode)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(38,1,1,12000)
const cloud = new THREE.Group()
scene.add(cloud)
const time = {value:0}
const origin = new THREE.Vector3()
let homeDistance, words, draw
let paused = reduced, mode = 'home', elapsed = 0, flight = null
const controls = new OrbitControls(camera,canvas)
controls.enablePan = false
controls.minDistance = 65
controls.rotateSpeed = .55
controls.zoomToCursor = true

function fit() {
  camera.aspect = innerWidth/innerHeight
  const height = Math.max(1230, 1310/camera.aspect)
  const previous = homeDistance
  homeDistance = height / (2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)))
  controls.maxDistance = homeDistance * 2.5
  if (!previous || mode==='home') {
    camera.position.set(0,0,homeDistance)
    controls.target.set(0,0,0)
    flight = null
  }
  camera.updateProjectionMatrix()
  controls.update()
}

let currentLanguage
function show(next,language) {
  const away = next==='manual' || (next==='tour' && !language && elapsed>1 && elapsed<30)
  if (mode===next && language===currentLanguage && document.body.classList.contains('away')===away) return
  mode = next
  currentLanguage = language
  document.body.classList.toggle('away',away)
  displayLanguage(language)
  el('explore').querySelector('span').textContent = next==='home' ? 'Explore nebula' : 'Back to overview'
}

function fly(target,distance) {
  flight = {from:camera.position.clone(), start:controls.target.clone(), target,
    to:target.clone().add(new THREE.Vector3(0,0,distance)), progress:reduced ? 1 : 0}
}

function reset() {
  show('home')
  fly(origin,homeDistance)
}

function read(language, word) {
  word ??= words.find(w=>w.entry.language===language && w.p.z>35 && w.p.length()<570)
    ?? words.find(w=>w.entry.language===language)
  show('read',language)
  fly(cloud.localToWorld(word.p.clone()), homeDistance*.29)
}

function syncPause() {
  document.body.classList.toggle('paused',paused)
  const label = paused ? 'Play motion' : 'Pause motion'
  el('pause').title = label
  el('pause').setAttribute('aria-label',label)
}

function explore() {
  if (mode!=='home') return reset()
  flight = null
  paused = false
  syncPause()
  elapsed = 0
  show('tour')
}

function manual() {
  flight = null
  show('manual')
}
function zoom(scale) {
  manual()
  const offset = camera.position.clone().sub(controls.target).multiplyScalar(scale)
  camera.position.copy(controls.target).add(offset.clampLength(controls.minDistance,controls.maxDistance))
  controls.update()
}

function play(t) {
  elapsed = t
  const step = tour(t)
  controls.target.copy(step.target)
  camera.position.copy(step.target)
  camera.position.z += homeDistance*step.distance
  controls.update()
  show('tour',step.language)
}

// Project each actual word box into screen space only when a tap ends.
function pick(x,y) {
  const view = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse,cloud.matrixWorld)
  const p = new THREE.Vector3(), dir = new THREE.Vector3()
  const focal = innerHeight * camera.projectionMatrix.elements[5] / 2
  let hit, best = Infinity
  for (const word of words) {
    p.copy(word.p).applyMatrix4(view)
    if(p.z>=-10) continue
    const scale = -focal/p.z
    const dx = x-innerWidth/2 - p.x*scale
    const dy = innerHeight/2-y - p.y*scale
    const height = word.height*scale, width = height*word.entry.aspect
    if(Math.hypot(dx,dy) > width/2 + 10) continue
    dir.copy(word.dir).transformDirection(view)
    const angle = Math.atan2(dir.y,dir.x)
    const u = dx*Math.cos(angle)+dy*Math.sin(angle)
    const v = dy*Math.cos(angle)-dx*Math.sin(angle)
    const score = Math.hypot(u/(width/2+4),v/(height/2+4))
    if(score<1 && score/height < best) {
      hit = word
      best = score/height
    }
  }
  if(hit) read(hit.entry.language,hit)
}

function animate(dt) {
  if (!paused && mode!=='read') time.value += dt
  if (mode==='tour' && !paused) {
    if (elapsed + dt >= DURATION) reset()
    else play(elapsed+dt)
  }
  if (flight) {
    const f = flight
    f.progress = Math.min(1,f.progress + dt*1.15)
    const ease = f.progress*f.progress*(3-2*f.progress)
    camera.position.lerpVectors(f.from,f.to,ease)
    controls.target.lerpVectors(f.start,f.target,ease)
    controls.update()
    if(f.progress===1) flight = null
  }
  draw()
}

async function init() {
  fit()
  const gl = canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:renderMode})
  const atlas = await createLanguageTextAtlas(gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : 4096)
  const data = weave(atlas.entries)
  words = data.words
  if (gl) {
    const renderer = new THREE.WebGLRenderer({canvas,context:gl,alpha:true})
    const resize = () => {
      fit()
      renderer.setPixelRatio(Math.min(devicePixelRatio,2))
      renderer.setSize(innerWidth,innerHeight,false)
    }
    resize()
    window.addEventListener('resize',resize)
    cloud.add(createCloud(data.dust,time),createCloud(words,time,atlas.texture))
    draw = () => {
      const t = time.value
      cloud.rotation.set(.075*Math.sin(t*.21),.155*Math.sin(t*.18),.026*Math.sin(t*.26))
      renderer.render(scene,camera)
    }
  } else {
    const { fallback } = await import('./fallback.js')
    draw = fallback(canvas,camera,words,atlas.texture.image)
    window.addEventListener('resize',fit)
  }
  el('loading').hidden = true
  window.DURATION = DURATION
  window.renderAt = t => { time.value=t; play(t); draw() }
  window.__ready = true
  if (renderMode) return window.renderAt(0)
  let down
  canvas.addEventListener('pointerdown',e => { down=e.isPrimary ? [e.clientX,e.clientY] : null })
  canvas.addEventListener('pointerup',e=>{
    if(down && Math.hypot(e.clientX-down[0],e.clientY-down[1])<5) pick(e.clientX,e.clientY)
    down = null
  })
  let dragging=false
  controls.addEventListener('change',()=>{ if (dragging) manual() })
  controls.addEventListener('start',()=>{dragging=true})
  controls.addEventListener('end',()=>{dragging=false})
  setupUI({reset, explore, zoom, read, pause(){paused=!paused; syncPause()}})
  syncPause()
  if(query.has('reel') && !reduced) explore()
  let dirty = true
  controls.addEventListener('change',()=>{ dirty = true })
  window.addEventListener('resize',()=>{ dirty = true })
  let last = performance.now()
  function loop(now) {
    if (dirty || flight || (!paused && mode!=='read')) {
      animate(Math.min(.1,(now-last)/1000))
      dirty = false
    }
    last = now
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
init().catch(error => {
  console.error(error)
  el('loading').textContent='The nebula could not load. Refresh to try again.'
})
