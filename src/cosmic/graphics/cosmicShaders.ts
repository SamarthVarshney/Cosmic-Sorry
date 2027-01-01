import * as THREE from 'three'
import { FIRST_WAVE } from './timeline'
import type { weave } from './cosmicGeometry'

type Nebula = ReturnType<typeof weave>

const vertex = /* glsl */ `
  uniform float time;
  uniform float intro;
  uniform mat3 drift;
  attribute float orbit;
  attribute vec4 centerSize;
  attribute vec4 tint;
  attribute vec4 shape;
  attribute vec4 bounds;
  varying vec2 st;
  varying vec4 color;
  varying float kind;

  void main() {
    vec3 point = centerSize.xyz;
    float opacity = 1.;
    float turn = 0.;
    vec3 rgb = tint.rgb;
    if (intro < 12.) {
      #ifdef LETTERS
        float seed = float(gl_InstanceID);
        vec3 randoms = fract(vec3(.618034,.754877,.56984) * (seed+1.));
        bool first = gl_InstanceID < ${FIRST_WAVE};
        float gather = first ? smoothstep(.0,2.5,intro-.45*randoms.y)
                             : smoothstep(3.1,5.15,intro-.7*randoms.y);
        float bloom = smoothstep(5.5,10.15,intro-1.5*randoms.z);
        float angle = 6.283185*randoms.x;
        float radius = 105.*pow(randoms.y, .75);
        vec3 core = vec3(cos(angle)*radius,sin(angle)*radius*.76,(randoms.z-.5)*125.);
        vec3 scatter = (randoms - .5) * vec3(3200.,2350.,2450.);
        vec3 destination = first ? point : mix(core,point,bloom);
        turn = first ? (1.-gather)*1.35 : (1.-bloom)*3.4;
        point = mix(scatter,destination,gather);
        point.xy = mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*point.xy;
        vec3 silver = mix(vec3(1.),vec3(.29,.60,1.),smoothstep(-500.,550.,point.x));
        vec3 gold = mix(vec3(1.,.38,.03),vec3(1.,.92,.68),randoms.x);
        rgb = mix(first ? silver : gold,rgb,first ? smoothstep(4.4,9.,intro) : bloom);
        opacity = first ? mix(2.,1.,bloom) :
          smoothstep(3.1,5.8,intro-randoms.x)*mix(.21,1.,bloom);
      #else
        opacity = kind > .5 ? .15+.85*smoothstep(4.,10.,intro) : smoothstep(5.5,10.,intro);
      #endif
    }
    vec3 tangent = shape.xyz;
    #ifdef LETTERS
      if (orbit > .5) {
        point = drift * point;
        tangent = drift * tangent;
      }
    #endif
    vec4 center = modelViewMatrix * vec4(point,1.);
    vec2 axis = (modelViewMatrix * vec4(tangent,0.)).xy;
    axis = mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*axis;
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
    color = vec4(rgb,tint.a*opacity);
    // Keep densely overlapping text readable on the close passes.
    color.a *= .5+.5*smoothstep(270.,1150.,-center.z);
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
export function createCloud(items: Nebula['words'] | Nebula['dust'], time: THREE.IUniform, intro: THREE.IUniform, drift: THREE.IUniform, texture?: THREE.Texture) {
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
  if(texture) {
    attr('bounds',bounds)
    const orbit = Float32Array.from(items, item => 'orbit' in item && item.orbit ? 1 : 0)
    g.setAttribute('orbit',new THREE.InstancedBufferAttribute(orbit,1))
  }

  const material = new THREE.ShaderMaterial({
    defines: texture ? {LETTERS:1} : {},
    uniforms:{ time, intro, drift, atlas:{value:texture ?? null} },
    vertexShader:vertex, fragmentShader:fragment,
    transparent:true, depthWrite:false, depthTest:false, blending:THREE.AdditiveBlending
  })
  const mesh = new THREE.Mesh(g,material)
  mesh.frustumCulled = false
  return mesh
}
