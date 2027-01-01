import { Vector3 } from 'three'
import { LANGUAGES } from '../data/languages'

export const DURATION = 35
const stops = [
  [0, 0, 0, 1], [5, -316, 230, .38], [10, -453, 70, .19],
  [14, -285, -140, .33], [18, 33, -291, .22], [22, 365, -103, .26],
  [26, 426, 231, .21], [31, 0, 0, 1], [35, 0, 0, 1]
]
const readings = ['Hindi', 'Tamil', 'French', 'Arabic', 'Korean']
export function tour(t: number) {
  const i = stops.findIndex(stop => stop[0] >= t)
  const a = stops[Math.max(0,i-1)]
  const b = stops[i]
  const f = (t-a[0]) / (b[0]-a[0] || 1)
  const ease = f*f*(3-2*f)
  const value = (j:number) => a[j] + ease*(b[j]-a[j])
  const name = readings[Math.floor((t-8)/4)]
  return {
    target:new Vector3(value(1),value(2),0), distance:value(3),
    language:LANGUAGES.find(l => l.name === name)
  }
}
