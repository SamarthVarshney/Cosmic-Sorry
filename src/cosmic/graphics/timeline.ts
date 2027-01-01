import { CatmullRomCurve3, Vector3 } from 'three'
import { LANGUAGES } from '../data/languages'
import { COPIES } from './cosmicGeometry'

export const DURATION = 35
export const PHASES = [
  ['heart',0], ['core',3.4], ['nebula',6], ['read',20], ['sorry',30]
] as const
export const FIRST_WAVE = 5400
export const smooth = (start:number,end:number,t:number) => {
  const f = Math.max(0,Math.min(1,(t-start)/(end-start)))
  return f*f*(3-2*f)
}

export function progress(t:number) {
  const total = LANGUAGES.length * COPIES
  return {
    phrases: t<4.2 ? Math.round(FIRST_WAVE*smooth(0,4.2,t)**.8)
      : FIRST_WAVE + Math.round((total-FIRST_WAVE)*smooth(4.2,8.2,t)),
    languages: 1+Math.round((LANGUAGES.length-1)*smooth(.05,3,t)),
    phase: PHASES.filter(([,start]) => t>=start).length-1
  }
}

// Time, focal point, camera distance as a fraction of the overview, yaw and elevation.
const stops = [
  [0,0,0,1,0,0], [2.3,0,30,.85,-.08,.04], [3.9,0,5,.78,-.27,.11],
  [6.2,0,0,.99,.32,.2], [10.2,0,0,1.04,.45,.28],
  [12.6,-302,152,.43,-.24,.16], [14.6,-295,-156,.24,-.67,-.12],
  [17.2,200,-82,.68,.46,.19], [20,0,0,1,0,0]
]
const path = (points: Vector3[]) => new CatmullRomCurve3(points,false,'catmullrom',.42)
const targets = path(stops.map(([,x,y]) => new Vector3(x,y,0)))
const angles = path(stops.map(([,,,distance,yaw,pitch]) => new Vector3(distance,yaw,pitch)))
const readings = [
  ['Tamil', -326, 283], ['Hindi', 381, 267], ['Korean', 425, -18],
  ['Arabic', -256, -201], ['French', 70, -295]
] as const
const spots = readings.map(([name,x,y]) => ({
  language: LANGUAGES.find(l=>l.name===name)!,
  target: new Vector3(x,y,0)
}))

export function tour(t:number) {
  if (t<20) {
    const i = stops.findIndex(stop=>stop[0]>t)-1
    const u = (i+(t-stops[i][0])/(stops[i+1][0]-stops[i][0]))/(stops.length-1)
    const {x:distance,y:yaw,z:pitch} = angles.getPoint(u)
    return {target:targets.getPoint(u),distance,yaw,pitch,alpha:0,quote:0}
  }

  // Travel between highlighted strings as the previous phrase fades out.
  const interval = 1.9
  const index = Math.min(4,Math.floor((t-20)/interval))
  const local = t-20-index*interval
  const enter = smooth(0,.58,local)
  const leave = smooth(29.5,31.9,t)
  const target = new Vector3().copy(spots[index-1]?.target ?? new Vector3())
  target.lerp(spots[index].target,enter).multiplyScalar(1-leave)
  const start = index === 0 ? 1 : .225
  const distance = start + (.29-start)*enter - .065*smooth(.55,1.9,local)
  const alpha = smooth(.2,.6,local)*(1-smooth(1.62,1.9,local))
  return {
    target,distance:distance+(1-distance)*leave,
    yaw:0,pitch:0,alpha,language:alpha>0 ? spots[index].language : undefined,
    quote:smooth(30.7,32.1,t)
  }
}
