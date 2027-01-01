// Retain the same geometry and camera controls when WebGL is unavailable.
import { Vector3 } from "three"
import { FIRST_WAVE, smooth } from "./cosmic/graphics/timeline"
export function fallback(canvas,camera,words,atlas,intro) {
  const ctx = canvas.getContext('2d')
  const p = new Vector3(), d = new Vector3()
  const sheet = document.createElement('canvas')
  // Downsample once so even software renderers can draw the text cheaply.
  sheet.width = atlas.width/4
  sheet.height = atlas.height/4
  sheet.getContext('2d').drawImage(atlas,0,0,sheet.width,sheet.height)
  let previous = ''
  return () => {
    camera.updateMatrixWorld()
    const t = Math.min(12,intro.value)
    const key = [innerWidth,innerHeight,t,...camera.matrixWorld.elements].join()
    if(previous === key) return
    previous=key
    canvas.width = innerWidth
    canvas.height = innerHeight
    ctx.globalCompositeOperation = 'lighter'
    const focal = innerHeight * camera.projectionMatrix.elements[5] / 2
    const form = smooth(0,2.8,t)
    const bloom = smooth(5.5,11,t)
    const core = smooth(3.4,5.7,t)
    for (let i=0;i<words.length;i++) {
      const w = words[i]
      const first = i < FIRST_WAVE
      if(!first && !core) break
      const turn = first ? (1-form)*1.35 : (1-bloom)*3.4
      p.copy(w.p)
      if (first && form<1) {
        p.x += 2800*((i*.618034)%1-.5)*(1-form)
        p.y += 2400*((i*.754877)%1-.5)*(1-form)
      } else if (!first) p.multiplyScalar(.105+.895*bloom)
      if (turn) {
        const {x,y}=p
        p.x=x*Math.cos(turn)-y*Math.sin(turn)
        p.y=x*Math.sin(turn)+y*Math.cos(turn)
      }
      p.applyMatrix4(camera.matrixWorldInverse)
      if(p.z>=-10) continue
      const scale = -focal/p.z
      const x=innerWidth/2+p.x*scale, y=innerHeight/2-p.y*scale
      const h=w.height*scale, width=h*w.entry.aspect
      if(x < -width || x > innerWidth+width || y < -width || y > innerHeight+width) continue
      d.copy(w.dir).transformDirection(camera.matrixWorldInverse)
      ctx.setTransform(1,0,0,1,x,y)
      ctx.rotate(-Math.atan2(d.y,d.x) + (d.x<0?Math.PI:0))
      ctx.globalAlpha=w.alpha*(first ? 1 : core*(.14+.86*bloom))
      const [u,v,u1,v1] = w.entry.uvRect
      ctx.drawImage(sheet,u*sheet.width,(1-v1)*sheet.height,
        (u1-u)*sheet.width,(v1-v)*sheet.height,-width/2,-h/2,width,h)
    }
    ctx.resetTransform()
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-in'
    const colors = ctx.createLinearGradient(0,0,innerWidth,innerHeight*.38)
    colors.addColorStop(0,'#8e59ff')
    colors.addColorStop(.35,'#ff479d')
    colors.addColorStop(.55,'#ffcc95')
    colors.addColorStop(.7,'#b384ff')
    colors.addColorStop(1,'#37d0ff')
    ctx.fillStyle = colors
    ctx.fillRect(0,0,innerWidth,innerHeight)
  }
}
