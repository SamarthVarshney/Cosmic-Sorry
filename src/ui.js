import { LANGUAGES } from "./cosmic/data/languages"
import { PHASES, DURATION, progress } from "./cosmic/graphics/timeline"

export const el = id => document.getElementById(id)
const q = el('q')
const results = el('results')
const chips = PHASES.map(([name])=>{
  const chip = document.createElement('span')
  chip.textContent = name
  el('chips').append(chip)
  return chip
})

export function updateTimeline(t,quote) {
  const {phrases,languages,phase} = progress(t)
  el('sent').textContent = phrases.toLocaleString('en-US')
  el('langs').textContent = languages
  chips.forEach((chip,i)=>{
    chip.classList.toggle('on',i<=phase)
    chip.classList.toggle('now',i===phase)
  })
  el('timer').textContent = '00:'+String(Math.floor(t)).padStart(2,'0')
  el('progress').style.width = 100*t/DURATION+'%'
  el('quote').style.opacity = quote
  el('quote').style.transform = 'translateY('+(1-quote)*10+'px)'
}

export function displayLanguage(language,alpha=1) {
  el('spot').hidden = !language
  el('focus').hidden = !language
  if (!language) return
  if (el('lang').textContent!==language.name) {
    el('lang').textContent = language.name
    for (const id of ['native','focusText']) {
      el(id).style.fontFamily = language.fontFamily
      el(id).textContent = language.phrase
    }
  }
  el('spot').style.opacity = alpha
  el('spot').style.transform = 'translateY('+(1-alpha)*12+'px)'
  el('focus').style.opacity = alpha
  el('focus').style.transform = 'translate(-50%,-50%) scale('+(.85+.15*alpha)+')'
}

export function changeMode(mode,language) {
  const intro = mode==='tour'
  document.body.classList.toggle('exploring',!intro)
  el('explore').hidden = intro
  results.hidden = true
  q.value = language?.name ?? ''
  el('clear').hidden = !q.value
  if (!intro) updateTimeline(DURATION,0)
  displayLanguage(language)
}

export function setupUI({read, reset, replay, zoom, pause}) {
  const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  function filter() {
    const text = fold(q.value.trim())
    results.replaceChildren()
    const hits = LANGUAGES.filter(l=>fold(l.name).includes(text)||fold(l.phrase).includes(text))
    hits.sort((a,b)=>Number(fold(b.name).startsWith(text))-Number(fold(a.name).startsWith(text)))
    for (const language of hits) {
      const button = document.createElement('button')
      const label = document.createElement('span')
      label.textContent = language.name
      const phrase = document.createElement('em')
      phrase.dir = 'auto'
      phrase.style.fontFamily = language.fontFamily
      phrase.textContent = language.phrase
      button.append(label, phrase)
      button.onclick = () => { q.blur(); read(language) }
      results.append(button)
    }
    if (!hits.length) {
      const none = document.createElement('div')
      none.className = 'none'
      none.textContent = 'No matching languages'
      results.append(none)
    }
    results.hidden = false
    el('clear').hidden = !text
    results.scrollTop = 0
  }
  q.onfocus = filter
  q.onclick = filter
  q.oninput = filter
  el('clear').onclick = reset
  document.addEventListener('pointerdown', e=>{
    if(!e.target.closest('.search')) results.hidden = true
  })
  document.querySelector('.search').onfocusout = e=>{
    if (!e.currentTarget.contains(e.relatedTarget)) results.hidden = true
  }
  q.onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault()
      results.querySelector('button')?.click()
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      results.querySelector('button')?.focus()
    }
  }
  results.onkeydown = e=>{
    if(e.key==='ArrowDown' || e.key==='ArrowUp') {
      e.preventDefault()
      if(e.key==='ArrowDown') e.target.nextElementSibling?.focus()
      else (e.target.previousElementSibling ?? q).focus()
    }
  }
  if (matchMedia('(pointer: coarse)').matches) {
    q.placeholder = 'search a language…'
    el('hint').textContent = 'tap any phrase · drag to orbit · pinch to zoom'
  }
  el('fs').hidden = !document.fullscreenEnabled
  el('fs').onclick = () => document.fullscreenElement
    ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  el('pause').onclick = pause
  el('skip').onclick = reset
  el('replay').onclick = replay
  el('overview').onclick = reset
  window.addEventListener('keydown', e => {
    if (e.altKey || e.metaKey || e.ctrlKey) return
    if (e.key === 'Escape') { q.blur(); reset(); return }
    if (e.target===q) return
    if (e.key === 'f' && document.fullscreenEnabled) el('fs').click()
    if (e.key === '/') {
      e.preventDefault()
      if (el('explore').hidden) reset()
      q.focus()
      q.select()
    }
    if (e.key === '+' || e.key === '=') zoom(.7)
    if (e.key === '-') zoom(1.4)
    if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); pause() }
  })
}
