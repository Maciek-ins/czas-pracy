import { useSyncExternalStore } from 'react'
import { PAL, holidays, keyOf, migrateColor, monthDays, normDays, todayKey, uid } from './time'

export type Project = { id: string; name: string; color: string; archived: boolean }
export type Entry = { id: string; p: string; h: number; x: string; n: string }
export type Day = { w: Entry[]; n: string; v?: boolean } // v: urlop
export type Draft = Entry & { k: string }
export type View = 'table' | 'cal' | 'line'

const LKEY = 'czasPracy.v1'
/** Dane konta testowego (sessionStorage: znikają po zamknięciu karty). */
export const DEMO_KEY = 'czasPracy.demo'
const now = new Date()
/** Baza Supabase jest włączona, gdy w .env.local ustawiono adres i klucz. */
const CLOUD = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)

export const S = {
  projects: [] as Project[],
  norm: 8,
  days: {} as Record<string, Day>,
  y: now.getFullYear(),
  m: now.getMonth(),
  view: 'table' as View,
  showAll: false,
  q: '',
  ready: false,
  mode: 'wait' as 'wait' | 'local' | 'db' | 'cloud',
  // Logowanie (tylko z bazą Supabase); 'off': bez kont
  auth: (CLOUD ? 'wait' : 'off') as 'off' | 'wait' | 'out' | 'in',
  demo: false, // konto testowe: przykładowe dane, bez bazy
  email: '',
  name: '', // imię z konta
  localOffer: null as ImportData | null, // dane z przeglądarki do przeniesienia na puste konto
  status: { text: 'Wczytywanie danych…', warn: false },
}

// --- Subskrypcja React ---
let version = 0
const listeners = new Set<() => void>()
export function emit() { version++; listeners.forEach(l => l()) }
export function useStore() {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb) }, () => version)
}

// Pseudo-projekt dla urlopu: dzień roboczy z urlopem liczy się jako pełny wymiar dnia
export const VAC = '__urlop'

// --- Selektory ---
export const proj = (id: string) => S.projects.find(p => p.id === id)
// Kolor wybrany dla projektu tworzonego w oknie wpisu (podgląd na wykresie)
export const draftColor = { value: '' }
export const nextColor = () => PAL.find(c => !S.projects.some(p => p.color === c)) || PAL[S.projects.length % PAL.length]
export const pcol = (id: string) => {
  if (id === VAC) return 'var(--muted-foreground)'
  const c = id === '__new' ? draftColor.value || nextColor() : proj(id)?.color
  return /^#[0-9a-f]{6}$/i.test(c || '') ? c! : '#8a7a73'
}
export const pname = (id: string, newName = '') => (id === VAC ? 'Urlop' : id === '__new' ? newName || 'Nowy projekt' : proj(id)?.name || '(bez projektu)')
export const day = (k: string): Day => S.days[k] || { w: [], n: '' }
export const dayTotal = (k: string) => day(k).w.reduce((s, x) => s + (+x.h || 0), 0)
export const active = () => S.projects.filter(p => !p.archived)
export const isEmpty = (d: Day) => !d.w.length && !String(d.n || '').trim() && !d.v
export function mut(k: string) { if (!S.days[k]) S.days[k] = { w: [], n: '' }; return S.days[k] }

export function match(e: Entry) {
  if (!S.q) return true
  const q = S.q.toLowerCase()
  return [e.x, e.n, pname(e.p)].some(s => String(s || '').toLowerCase().includes(q))
}

// zgodność ze starym formatem {e,t,n}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function fromDoc(v: any): Day {
  if (Array.isArray(v.w)) return { w: v.w.map((x: any) => ({ id: x.id || uid(), p: x.p || '', h: +x.h || 0, x: x.x || '', n: x.n || '' })), n: v.n || '', ...(v.v ? { v: true } : {}) }
  const w: Entry[] = (v.e || []).filter((e: any) => e.p || e.h).map((e: any) => ({ id: uid(), p: e.p || '', h: +e.h || 0, x: '', n: '' }))
  for (const t of v.t || []) {
    const hit = w.find(e => e.p === (t.p || '') && !e.x)
    if (hit) hit.x = t.x
    else w.push({ id: t.id || uid(), p: t.p || '', h: 0, x: t.x || '', n: '' })
  }
  return { w, n: v.n || '', ...(v.v ? { v: true } : {}) }
}

// --- Statystyki miesiąca (z opcjonalnym podglądem) ---
/** Brak godzin w minionym dniu roboczym (bez urlopu); 0, gdy dzień jest pełny, przyszły lub wolny. */
export function dayGap(x: { k: string; work: boolean }, tk = todayKey()) {
  if (x.k >= tk || !x.work || day(x.k).v) return 0
  const miss = S.norm - dayTotal(x.k)
  return miss > 0.01 ? miss : 0
}

/** Godziny ponad wymiar dnia; w dni wolne i na urlopie liczy się cały wpisany czas (tak jak w bilansie). */
export function dayOver(x: { k: string; work: boolean }) {
  const over = dayTotal(x.k) - (x.work && !day(x.k).v ? S.norm : 0)
  return over > 0.01 ? over : 0
}

/** Bilans miesiąca do wczoraj: ile godzin powinno być, ile jest i które dni mają braki. */
export function balanceToDate() {
  const tk = todayKey(), past = monthDays(S.y, S.m).filter(x => x.k < tk)
  let expected = 0, worked = 0
  const gaps: string[] = []
  for (const x of past) {
    worked += dayTotal(x.k)
    if (!x.work || day(x.k).v) continue
    expected += S.norm
    if (dayGap(x, tk)) gaps.push(x.k)
  }
  return { past: past.length > 0, expected, worked, balance: worked - expected, gaps }
}

export function monthStats(draft?: Draft | null) {
  const days = monthDays(S.y, S.m), nd = normDays(days), norm = nd * S.norm, by: Record<string, number> = {}
  let total = 0
  for (const x of days) {
    if (x.work && day(x.k).v) { by[VAC] = (by[VAC] || 0) + S.norm; total += S.norm }
    let ws = day(x.k).w
    if (draft) { ws = ws.filter(e => e.id !== draft.id); if (draft.k === x.k && draft.p) ws = ws.concat(draft) }
    for (const e of ws) { const h = +e.h || 0; if (!h) continue; by[e.p] = (by[e.p] || 0) + h; total += h }
  }
  const rows = Object.entries(by).map(([p, h]) => ({ p, h })).sort((a, b) => (a.p === VAC ? 1 : 0) - (b.p === VAC ? 1 : 0) || b.h - a.h)
  return { days, nd, norm, total, rows }
}

// --- Zapis ---
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any = null, base = ''
const dirty: Record<string, number> = {}, chain: Record<string, Promise<unknown>> = {}
/** Zapis do Supabase (cloud.ts): zgłoszenie zmienionego dnia lub ustawień. */
type Remote = { day: (k: string) => void; settings: () => void }
let remote: Remote | null = null
export const setRemote = (r: Remote) => { remote = r }
let setDirty = false, settingsTimer: ReturnType<typeof setTimeout> | undefined

export function setStatus(text: string, warn = false) { S.status = { text, warn }; emit() }
function persistLocal() {
  const v = JSON.stringify({ projects: S.projects, norm: S.norm, days: S.days })
  try { if (S.demo) sessionStorage.setItem(DEMO_KEY, v); else localStorage.setItem(LKEY, v) } catch { /* pełny storage */ }
}
function queue(id: string, fn: () => Promise<unknown>) {
  chain[id] = (chain[id] || Promise.resolve()).then(fn).catch(err => { console.error(err); setStatus('Nie udało się zapisać zmian. Spróbuj ponownie.', true) })
}
export function saveDay(k: string) {
  if (!S.ready) return
  if (S.mode === 'local') { persistLocal(); return }
  if (remote) { remote.day(k); return }
  dirty[k] = (dirty[k] || 0) + 1
  const copy = JSON.parse(JSON.stringify(day(k))), ref = db.doc(base + '/d' + k)
  queue(k, async () => { try { if (isEmpty(copy)) await ref.delete(); else await ref.set(copy) } finally { dirty[k]-- } })
}
export function saveSettings() {
  if (!S.ready) return
  if (S.mode === 'local') { persistLocal(); return }
  if (remote) { remote.settings(); return }
  setDirty = true
  clearTimeout(settingsTimer)
  settingsTimer = setTimeout(() => {
    const v = { projects: JSON.parse(JSON.stringify(S.projects)), norm: S.norm }
    queue('$s', async () => { await db.doc(base + '/settings').set(v); setDirty = false })
  }, 400)
}

export function toggleVacation(k: string) {
  const d = mut(k)
  if (d.v) delete d.v; else d.v = true
  saveDay(k)
  emit()
}

/** Dni robocze (bez weekendów i świąt) w zakresie dat RRRR-MM-DD, najwyżej rok. */
export function workDaysBetween(from: string, to: string) {
  const out: string[] = []
  if (!/^\d{4}-\d\d-\d\d$/.test(from) || !/^\d{4}-\d\d-\d\d$/.test(to) || from > to) return out
  const [y, m, d] = from.split('-').map(Number), hol = new Map<number, Record<string, string>>()
  for (let t = new Date(y, m - 1, d), i = 0; i < 367; i++, t.setDate(t.getDate() + 1)) {
    const k = keyOf(t.getFullYear(), t.getMonth(), t.getDate())
    if (k > to) break
    if (!hol.has(t.getFullYear())) hol.set(t.getFullYear(), holidays(t.getFullYear()))
    const w = t.getDay()
    if (w > 0 && w < 6 && !hol.get(t.getFullYear())![k]) out.push(k)
  }
  return out
}

/** Ustawia albo zdejmuje urlop na wielu dniach; zwraca dni, które faktycznie się zmieniły (do cofnięcia). */
export function setVacation(keys: string[], on: boolean) {
  const changed = keys.filter(k => !!day(k).v !== on)
  for (const k of changed) { const d = mut(k); if (on) d.v = true; else delete d.v; saveDay(k) }
  emit()
  return changed
}

export function addProject(name: string, color = nextColor()) {
  const id = uid()
  S.projects.push({ id, name, color, archived: false })
  saveSettings()
  return id
}

// --- Eksport / import ---
export function exportData() {
  const days: Record<string, Day> = {}
  for (const [k, d] of Object.entries(S.days)) if (!isEmpty(d)) days[k] = d
  const t = new Date(), p2 = (n: number) => String(n).padStart(2, '0')
  return JSON.stringify({ app: 'czas-pracy', version: 2, exported: `${todayKey()} ${p2(t.getHours())}:${p2(t.getMinutes())}`, norm: S.norm, projects: S.projects, days }, null, 2)
}
export type ImportData = { projects: Project[]; days: Record<string, Day>; norm: number }
export function applyImport(imp: ImportData, replace: boolean) {
  const touched = new Set<string>()
  if (replace) {
    for (const k of Object.keys(S.days)) { S.days[k] = { w: [], n: '' }; touched.add(k) }
    S.projects = imp.projects; S.norm = imp.norm
    for (const [k, d] of Object.entries(imp.days)) { S.days[k] = d; touched.add(k) }
  } else {
    for (const p of imp.projects) if (!proj(p.id)) S.projects.push(p)
    for (const [k, d] of Object.entries(imp.days)) {
      const cur = mut(k), ids = new Set(cur.w.map(e => e.id))
      let ch = false
      for (const e of d.w) if (!ids.has(e.id)) { cur.w.push(e); ch = true }
      if (d.n && !cur.n) { cur.n = d.n; ch = true }
      if (d.v && !cur.v) { cur.v = true; ch = true }
      if (ch) touched.add(k)
    }
  }
  if (S.mode === 'local') persistLocal()
  else { saveSettings(); for (const k of touched) saveDay(k) }
  for (const k of touched) if (isEmpty(day(k))) delete S.days[k]
  emit()
  return touched.size
}

// --- Start ---
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyDoc(id: string, data: any) {
  if (id === 'settings') { if (!setDirty) { S.projects = (data.projects || []).map((p: Project) => ({ ...p, color: migrateColor(p.color) })); S.norm = +data.norm || 8 } return }
  if (id[0] === 'd') { const k = id.slice(1); if (!dirty[k]) S.days[k] = fromDoc(data) }
}
/** Zastępuje dane w pamięci zapisanym zestawem (przeglądarka, plik przykładowy albo baza). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function loadData(v: any) {
  S.projects = (v.projects || []).map((p: Project) => ({ ...p, color: migrateColor(p.color) }))
  S.norm = +v.norm || 8
  S.days = Object.fromEntries(Object.entries(v.days || {}).map(([k, d]) => [k, fromDoc(d)]))
}
/** Dane zapisane wcześniej w tej przeglądarce; null, gdy ich nie ma. */
export function readLocal(): ImportData | null {
  try {
    const v = JSON.parse(localStorage.getItem(LKEY) || 'null')
    if (!v?.projects?.length && !Object.keys(v?.days || {}).length) return null
    return {
      projects: (v.projects || []).map((p: Project) => ({ ...p, color: migrateColor(p.color) })), norm: +v.norm || 8,
      days: Object.fromEntries(Object.entries(v.days || {}).map(([k, d]) => [k, fromDoc(d)])),
    }
  } catch { return null }
}
async function startLocal(msg: string) {
  if (S.ready) return
  S.mode = 'local'
  try {
    let v = JSON.parse(localStorage.getItem(LKEY) || 'null')
    // Tylko w trybie deweloperskim: pusta przeglądarka dostaje przykładowe dane (nie trafiają do buildu)
    if (!v && import.meta.env.DEV) {
      v = (await import('../../sample-data.json')).default
      localStorage.setItem(LKEY, JSON.stringify({ projects: v.projects, norm: v.norm, days: v.days }))
      msg = 'Wczytano przykładowe dane (tryb deweloperski).'
    }
    if (v) loadData(v)
  } catch { /* uszkodzone dane */ }
  S.ready = true
  setStatus(msg)
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Window { claude?: { use: (name: string) => Promise<any> } }
}

let started = false
export async function start() {
  if (started) return
  started = true
  try { const v = localStorage.getItem('czasPracy.view'); if (v === 'cal' || v === 'line') S.view = v } catch { /* brak storage */ }
  emit()
  if (CLOUD) {
    let demo = false
    try { demo = !!sessionStorage.getItem(DEMO_KEY) } catch { /* brak storage */ }
    try { if (demo) (await import('./demo')).startDemo(); else (await import('./cloud')).startCloud() }
    catch (err) { console.error(err); setStatus('Nie udało się połączyć z bazą. Sprawdź adres i klucz Supabase, potem odśwież stronę.', true) }
    return
  }
  if (!window.claude?.use) { await startLocal('Dane zapisywane tylko w tej przeglądarce.'); return }
  try {
    const [d, u] = await Promise.all([window.claude.use('db'), window.claude.use('user')])
    if (!d || !u) { await startLocal('Brak połączenia z bazą — dane zapisywane tylko w tej przeglądarce.'); return }
    db = d; base = 'data/users/' + (await u.id()); S.mode = 'db'
    const to = setTimeout(() => { if (!S.ready) setStatus('Wczytywanie trwa dłużej niż zwykle…', true) }, 10000)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    db.collection(base).onSnapshot((snap: any) => {
      if (!S.ready && snap.metadata?.fromCache && !snap.docs.length) return
      clearTimeout(to)
      const seen = new Set<string>()
      for (const s of snap.docs) { seen.add(s.id); applyDoc(s.id, s.data()) }
      for (const k of Object.keys(S.days)) if (!seen.has('d' + k) && !dirty[k]) delete S.days[k]
      S.ready = true
      setStatus('Zapisywane automatycznie na Twoim koncie.')
    }, (err: unknown) => { clearTimeout(to); console.error(err); if (!S.ready) setStatus('Nie udało się wczytać danych. Odśwież stronę za chwilę.', true) })
  } catch (err) { console.error(err); await startLocal('Brak połączenia z bazą — dane zapisywane tylko w tej przeglądarce.') }
}
