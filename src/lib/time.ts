// Paleta projektów (OKLCH L 0.6–0.7, C ≥ 0.12) sprawdzona walidatorem dataviz na ciemnym tle:
// kolejność stała (sąsiednie pary rozróżnialne przy daltonizmie), nie losować ani nie cyklować.
export const PAL = ['#0ab2ab', '#9b79ee', '#d28f09', '#3986e4', '#e76444', '#2baad3', '#df4e92', '#6ab138', '#b24dc8', '#29af77']
// Stara paleta → najbliższy odcień z nowej (migracja zapisanych projektów)
const LEGACY: Record<string, string> = {
  '#0d7680': '#0ab2ab', '#990f3d': '#df4e92', '#d09019': '#d28f09', '#2b5fa8': '#3986e4', '#4f8a3c': '#6ab138',
  '#7a4e8c': '#9b79ee', '#d0623f': '#e76444', '#5d6670': '#2baad3', '#1f9a8a': '#29af77', '#b0487a': '#b24dc8',
}
export const migrateColor = (c: string) => LEGACY[String(c).toLowerCase()] || c
export const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień']
export const MGEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia']
export const WD = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb']

export const pad = (n: number) => String(n).padStart(2, '0')
export const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`
export const fmt = (h: number) => (Math.round(h * 100) / 100).toLocaleString('pl-PL', { maximumFractionDigits: 2 })
export const pct = (x: number) => Math.round(x * 100) + '%'
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
export const parseH = (v: unknown) => {
  const s = String(v ?? '').trim().replace(',', '.')
  if (!s) return 0
  const m = s.match(/^(\d+):(\d{1,2})$/)
  if (m) return +m[1] + +m[2] / 60
  const n = parseFloat(s)
  return isFinite(n) && n > 0 ? Math.min(n, 24) : 0
}
export const todayKey = () => {
  const t = new Date()
  return keyOf(t.getFullYear(), t.getMonth(), t.getDate())
}

// --- Święta w Polsce ---
const hcache: Record<number, Record<string, string>> = {}
export function holidays(y: number) {
  if (hcache[y]) return hcache[y]
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451),
    mo = Math.floor((h + l - 7 * mm + 114) / 31) - 1, da = ((h + l - 7 * mm + 114) % 31) + 1
  const add = (n: number) => { const t = new Date(y, mo, da + n); return keyOf(t.getFullYear(), t.getMonth(), t.getDate()) }
  const r: Record<string, string> = {
    [keyOf(y, 0, 1)]: 'Nowy Rok', [keyOf(y, 0, 6)]: 'Trzech Króli', [add(0)]: 'Wielkanoc', [add(1)]: 'Poniedziałek Wielkanocny',
    [keyOf(y, 4, 1)]: 'Święto Pracy', [keyOf(y, 4, 3)]: 'Święto Konstytucji 3 Maja', [add(49)]: 'Zielone Świątki', [add(60)]: 'Boże Ciało',
    [keyOf(y, 7, 15)]: 'Wniebowzięcie NMP', [keyOf(y, 10, 1)]: 'Wszystkich Świętych', [keyOf(y, 10, 11)]: 'Święto Niepodległości',
    [keyOf(y, 11, 25)]: 'Boże Narodzenie', [keyOf(y, 11, 26)]: 'Drugi dzień świąt',
  }
  if (y >= 2025) r[keyOf(y, 11, 24)] = 'Wigilia'
  return (hcache[y] = r)
}

export type MonthDay = { k: string; d: number; w: number; hol: string; work: boolean }
export function monthDays(y: number, m: number): MonthDay[] {
  const n = new Date(y, m + 1, 0).getDate(), hol = holidays(y), out: MonthDay[] = []
  for (let d = 1; d <= n; d++) {
    const w = new Date(y, m, d).getDay(), k = keyOf(y, m, d)
    out.push({ k, d, w, hol: hol[k] || '', work: w > 0 && w < 6 && !hol[k] })
  }
  return out
}
export const normDays = (days: MonthDay[]) => days.filter(x => x.work).length - days.filter(x => x.hol && x.w === 6).length

export const plural = (n: number, a: string, b: string, c: string) =>
  n + ' ' + (n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c)

/** Numer tygodnia ISO 8601 (tydzień zaczyna się w poniedziałek). */
export function isoWeek(y: number, m: number, d: number) {
  const t = new Date(Date.UTC(y, m, d)), wd = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - wd)
  return Math.ceil(((+t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)
}
