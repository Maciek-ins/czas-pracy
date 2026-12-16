import sample from '../../sample-data.json'
import { DEMO_KEY, S, loadData, setStatus, workDaysBetween } from './store'
import { keyOf } from './time'

/** Przykładowe dni przesunięte tak, by kończyły się na ostatnim dniu roboczym przed dzisiejszym. */
function recentDays() {
  const src = Object.keys(sample.days).sort(), t = new Date()
  const key = (back: number) => { const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() - back); return keyOf(d.getFullYear(), d.getMonth(), d.getDate()) }
  const to = workDaysBetween(key(src.length * 2 + 30), key(1)).slice(-src.length)
  return Object.fromEntries(src.map((k, i) => [to[i], (sample.days as Record<string, unknown>)[k]]))
}

/** Konto testowe: bez logowania i bazy, zmiany zostają w tej karcie przeglądarki (także po odświeżeniu). */
export function startDemo() {
  let saved = null
  try { saved = JSON.parse(sessionStorage.getItem(DEMO_KEY) || 'null') } catch { /* brak storage albo uszkodzone dane */ }
  const data = saved?.projects ? saved : { projects: sample.projects, norm: sample.norm, days: recentDays() }
  loadData(data)
  try { sessionStorage.setItem(DEMO_KEY, JSON.stringify(data)) } catch { /* brak storage */ }
  Object.assign(S, { demo: true, mode: 'local', auth: 'in', name: 'Konto testowe', email: '', localOffer: null, ready: true })
  setStatus('Konto testowe: dane tylko w tej karcie.')
}

/** Kasuje dane testowe i wraca do logowania. */
export function leaveDemo() {
  try { sessionStorage.removeItem(DEMO_KEY) } catch { /* brak storage */ }
  location.reload()
}
