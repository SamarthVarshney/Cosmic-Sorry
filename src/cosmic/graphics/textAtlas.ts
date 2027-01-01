import * as THREE from 'three'
import { LANGUAGES, type LanguageEntry } from '../data/languages'

export interface PhraseAtlasEntry {
  language: LanguageEntry
  uvRect: [number, number, number, number]
  aspect: number
}

export async function createLanguageTextAtlas(maxSize: number) {
  await Promise.allSettled(LANGUAGES.map(lang =>
    document.fonts.load('500 48px '+lang.fontFamily,lang.phrase)))
  // Allocate a cell to every language first, then fit the longer lines to it.
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(4096,maxSize)
  canvas.height = canvas.width / 2
  const ctx = canvas.getContext('2d')!
  const cols = 5
  const cw = Math.floor(canvas.width / cols)
  const ch = Math.floor(canvas.height / Math.ceil(LANGUAGES.length / cols))
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#fff'
  const entries = LANGUAGES.map((language,i):PhraseAtlasEntry => {
    const x = (i % cols + .5) * cw
    const y = (Math.floor(i / cols) + .5) * ch
    ctx.direction = language.rtl ? 'rtl' : 'ltr'
    let size = Math.floor(ch*.58)
    ctx.font = '500 '+size+'px '+language.fontFamily
    const measured = ctx.measureText(language.phrase)
    size = Math.floor(size * Math.min(1,(cw-20)/measured.width,
      (ch-14)/(measured.actualBoundingBoxAscent+measured.actualBoundingBoxDescent)))
    ctx.font = '500 '+size+'px '+language.fontFamily
    const m = ctx.measureText(language.phrase)
    ctx.fillText(language.phrase,x,y+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2)
    const w = Math.min(cw-4,m.width+12)
    const h = Math.min(ch-4,Math.max(size*1.35,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent+6))
    return {language,aspect:w/h,uvRect:[
      (x-w/2)/canvas.width, 1-(y+h/2)/canvas.height,
      (x+w/2)/canvas.width, 1-(y-h/2)/canvas.height
    ]}
  })
  const texture = new THREE.CanvasTexture(canvas)
  return {texture, entries}
}
