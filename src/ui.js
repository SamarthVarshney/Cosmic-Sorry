import { LANGUAGES } from "./cosmic/data/languages"

export const el = id => document.getElementById(id)
export function displayLanguage(language) {
  document.body.classList.toggle('reading', !!language)
  document.querySelector('h1').hidden = !!language
  el('translation').hidden = !language
  if (language) {
    el('lang').textContent = language.name
    el('native').style.fontFamily = language.fontFamily
    el('native').textContent = language.phrase
  }
}

export function setupUI({read, reset, explore, zoom, pause}) {
  const dialog = document.querySelector('dialog')
  const results = el('results')
  const q = el('q')
  const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  function filter() {
    const text = fold(q.value.trim())
    results.replaceChildren()
    for (const language of LANGUAGES) {
      if (!fold(language.name).includes(text) && !fold(language.phrase).includes(text)) continue
      const button = document.createElement('button')
      const label = document.createElement('small')
      label.textContent = language.name
      const phrase = document.createElement('span')
      phrase.dir = 'auto'
      phrase.style.fontFamily = language.fontFamily
      phrase.textContent = language.phrase
      button.append(label, phrase)
      button.onclick = () => { dialog.close(); read(language) }
      results.append(button)
    }
    if (!results.children.length) results.textContent = 'No matching languages'
    results.scrollTop = 0
  }
  el('languages').onclick = () => {
    q.value = ''
    filter()
    dialog.showModal()
  }
  el('close').onclick = () => dialog.close()
  dialog.onclick = e => {
    const box = dialog.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right ||
        e.clientY < box.top || e.clientY > box.bottom) dialog.close()
  }
  q.oninput = filter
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
  el('fs').hidden = !document.fullscreenEnabled
  el('fs').onclick = () => document.fullscreenElement
    ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  el('pause').onclick = pause
  el('explore').onclick = explore
  el('plus').onclick = () => zoom(.7)
  el('minus').onclick = () => zoom(1.4)
  el('home').onclick = reset
  window.addEventListener('keydown', e => {
    if (dialog.open || e.altKey || e.metaKey || e.ctrlKey) return
    if (e.key === 'Escape') reset()
    if (e.key === 'f') el('fs').click()
    if (e.key === '/') { e.preventDefault(); el('languages').click() }
    if (e.key === '+' || e.key === '=') zoom(.7)
    if (e.key === '-') zoom(1.4)
    if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); pause() }
  })
}
