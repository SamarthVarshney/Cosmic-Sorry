// Retain the same geometry and camera controls when WebGL is unavailable.
import { Vector3 } from "three"
export function fallback(canvas,camera,words,atlas) {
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
    const key = [innerWidth,innerHeight,...camera.matrixWorld.elements].join()
    if(previous === key) return
    previous=key
    canvas.width = innerWidth
    canvas.height = innerHeight
    ctx.globalCompositeOperation = 'lighter'
    const focal = innerHeight * camera.projectionMatrix.elements[5] / 2
    for (const w of words) {
      p.copy(w.p).applyMatrix4(camera.matrixWorldInverse)
      if(p.z>=-10) continue
      const scale = -focal/p.z
      const x=innerWidth/2+p.x*scale, y=innerHeight/2-p.y*scale
      const h=w.height*scale, width=h*w.entry.aspect
      if(x < -width || x > innerWidth+width || y < -width || y > innerHeight+width) continue
      d.copy(w.dir).transformDirection(camera.matrixWorldInverse)
      ctx.setTransform(1,0,0,1,x,y)
      ctx.rotate(-Math.atan2(d.y,d.x) + (d.x<0?Math.PI:0))
      ctx.globalAlpha=w.alpha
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
