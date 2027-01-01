import * as THREE from 'three'
import type { weave } from './cosmicGeometry'

type Nebula = ReturnType<typeof weave>

const vertex = /* glsl */ `
  uniform float time;
  attribute vec4 centerSize;
  attribute vec4 tint;
  attribute vec4 shape;
  attribute vec4 bounds;
  varying vec2 st;
  varying vec4 color;
  varying float kind;

  void main() {
    vec4 center = modelViewMatrix * vec4(centerSize.xyz,1.);
    vec2 axis = (modelViewMatrix * vec4(shape.xyz,0.)).xy;
    axis = normalize(axis + vec2(.0001,0.));
    if(axis.x < 0.) axis *= -1.;
    vec2 pos = position.xy * centerSize.w;
    #ifdef LETTERS
      pos.x *= shape.w;
      st = mix(bounds.xy,bounds.zw,uv);
    #else
      axis = vec2(1.,0.);
      st = uv * 2. - 1.;
    #endif
    center.xy += mat2(axis,vec2(-axis.y,axis.x)) * pos;
    gl_Position = projectionMatrix * center;
    kind = shape.w;
    color = tint;
    color.a *= .88 + .12*sin(time * 1.5 + centerSize.z);
    color.a *= smoothstep(5.,130.,-center.z);
  }
`
const fragment = /* glsl */ `
  uniform sampler2D atlas;
  varying vec2 st;
  varying vec4 color;
  varying float kind;
  void main(){
    #ifdef LETTERS
      float mask = texture2D(atlas, st, -0.85).a;
      gl_FragColor = vec4(color.rgb, color.a * min(1., mask*1.34));
    #else
      float r = length(st);
      float mask = exp(-5.*r*r);
      if(kind > 1.5) {
        vec2 d = abs(st);
        mask = .19*exp(-5.*r*r) + exp(-42.*r)
          + exp(-92.*min(d.x, d.y)) * pow(max(0.,1.-r),2.);
      }
      gl_FragColor = vec4(color.rgb, color.a * mask);
    #endif
  }
`

// Two instanced draws. Each phrase faces the camera while following its filament.
export function createCloud(items: Nebula['words'] | Nebula['dust'], time: THREE.IUniform, texture?: THREE.Texture) {
  const plane = new THREE.PlaneGeometry(1,1)
  const g = new THREE.InstancedBufferGeometry()
  g.index = plane.index
  g.setAttribute('position',plane.attributes.position)
  g.setAttribute('uv',plane.attributes.uv)
  g.instanceCount = items.length
  const centers = [], colors = [], shapes = [], bounds = []
  for (const item of items) {
    const {p, color, alpha} = item
    colors.push(color.r,color.g,color.b,alpha)
    if ('entry' in item) {
      centers.push(p.x,p.y,p.z,item.height)
      shapes.push(...item.dir.toArray(), item.entry.aspect)
      bounds.push(...item.entry.uvRect)
    } else {
      centers.push(p.x,p.y,p.z,item.size)
      shapes.push(1,0,0,item.flare)
    }
  }
  const attr = (key:string, data:number[]) => g.setAttribute(key,new THREE.InstancedBufferAttribute(new Float32Array(data),4))
  attr('centerSize',centers)
  attr('tint',colors)
  attr('shape',shapes)
  if(texture) attr('bounds',bounds)

  const material = new THREE.ShaderMaterial({
    defines: texture ? {LETTERS:1} : {},
    uniforms:{ time, atlas:{value:texture ?? null} },
    vertexShader:vertex, fragmentShader:fragment,
    transparent:true, depthWrite:false, depthTest:false, blending:THREE.AdditiveBlending
  })
  const mesh = new THREE.Mesh(g,material)
  mesh.frustumCulled = false
  return mesh
}
