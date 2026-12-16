import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Button } from '@/components/ui/button'
import { S } from '@/lib/store'
import { cn } from '@/lib/utils'

const MIN_MS = 1000, OUT_MS = 500 // czas liczenia do 100% i czas znikania (zgodny z db-out w index.css)
const W = 200, RX = 72, RY = 20, TOP = 34, GAP = 15, LEVELS = 8, COLS = 32
/** Walec bazy danych z kropek: górna elipsa w całości, niżej tylko przednia ściana. t: opóźnienie fali światła (część obrotu). */
const DOTS = Array.from({ length: LEVELS }, (_, l) => Array.from({ length: COLS }, (_, i) => {
  const a = (i / COLS) * 2 * Math.PI
  return { l, x: W / 2 + RX * Math.cos(a), y: TOP + l * GAP + RY * Math.sin(a), front: Math.sin(a) > -0.01, t: (i / COLS + l * 0.06) % 1 }
})).flat().filter(d => d.l === 0 || d.front)

/** Krzywa Beziera jak w CSS cubic-bezier(x1, y1, x2, y2): postęp dla czasu t (0–1). */
const bezier = (x1: number, y1: number, x2: number, y2: number) => (t: number) => {
  const at = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3
  let lo = 0, hi = 1
  for (let i = 0; i < 20; i++) { const u = (lo + hi) / 2; if (at(x1, x2, u) < t) lo = u; else hi = u }
  return t >= 1 ? 1 : at(y1, y2, (lo + hi) / 2)
}
const ease = bezier(0.45, 0, 0.25, 1) // łagodny start, szybki środek, wyhamowanie przed 100%
const HOLD = 0.6 // bez danych czas staje tutaj (ok. 90% na liczniku)

/** Ekran wczytywania danych z bazy: po zalogowaniu i po odświeżeniu strony. Kliknięcie skraca pokaz, gdy dane już są. */
export function DbLoader({ onDone, onSignOut }: { onDone: () => void; onSignOut: () => void }) {
  const [v, setV] = useState({ t: 0, start: 1 }) // t: czas 0–1; start: postęp w chwili nadejścia danych
  const p = ease(v.t)
  const [skip, setSkip] = useState(false)
  const done = useRef(onDone)
  const ready = S.ready, warn = !ready && S.status.warn, full = ready && v.t >= 1

  // Licznik po krzywej: bez danych zatrzymuje się, po ich nadejściu dochodzi do 100%
  useEffect(() => {
    const fast = skip || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let last = performance.now(), id = 0
    const tick = (now: number) => {
      const dt = Math.min(now - last, 34); last = now // przycięta klatka nie przeskakuje liczb
      setV(o => {
        const t = ready && fast ? 1 : Math.min(ready ? 1 : Math.max(HOLD, o.t), o.t + dt / MIN_MS)
        return { t, start: ready ? Math.min(o.start, ease(o.t)) : 1 }
      })
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [ready, skip])
  useEffect(() => {
    if (!full) return
    const t = setTimeout(() => done.current(), skip ? 250 : OUT_MS)
    return () => clearTimeout(t)
  }, [full, skip])

  // Prawdziwe liczby z bazy, doliczane od chwili nadejścia danych
  const part = full ? 1 : ready && v.start < 1 ? (p - v.start) / (1 - v.start) : 0
  const days = Object.values(S.days)
  const counts = [
    ['Projekty', S.projects.length], ['Dni', days.length], ['Wpisy', days.reduce((s, d) => s + d.w.length, 0)],
  ] as const

  return (
    <div onClick={() => setSkip(true)} className={cn('fixed inset-0 z-50 grid place-items-center bg-background p-6', full && (skip ? 'db-out-fast' : 'db-out'))}>
      <div className={cn('db-in flex flex-col items-center text-center', warn && 'db-idle', full && 'db-full')}>
        <svg viewBox={`0 0 ${W} 176`} aria-hidden="true" className={cn('w-56 overflow-visible text-primary drop-shadow-[0_0_10px_var(--glow)]', warn && 'text-highlight')}>
          {DOTS.map((d, i) => (
            <circle key={i} cx={d.x} cy={d.y} r={d.front ? 1.7 : 1.2} fill="currentColor" className="db-dot"
              style={{ '--t': `${(d.t * 2.4 - 2.4).toFixed(2)}s`, '--l': `${(LEVELS - 1 - d.l) * 0.04}s` } as CSSProperties} />
          ))}
        </svg>
        {!warn && (
          <p aria-hidden="true" className="hud-glow m-0 mt-4 font-mono text-5xl leading-none font-semibold text-primary tabular-nums">
            {Math.round(p * 100)}<span className="ml-0.5 text-2xl">%</span>
          </p>
        )}
        <p className="m-0 mt-4 font-mono text-base font-semibold tracking-[0.18em] uppercase">{S.demo ? S.name : S.name ? `Cześć, ${S.name}` : 'Baza danych'}</p>
        <p role="status" className={cn('m-0 mt-1.5 min-h-5 font-mono text-[13px]', warn ? 'text-highlight' : 'text-muted-foreground')}>
          {full ? 'Dane wczytane' : warn ? S.status.text : S.demo ? 'Wczytywanie przykładowych danych…' : 'Wczytywanie danych z bazy…'}
        </p>
        {warn ? <Button variant="outline" size="lg" className="mt-4" onClick={onSignOut}>Wyloguj</Button> : (
          <dl aria-hidden="true" className="m-0 mt-6 grid grid-cols-3 divide-x divide-border">
            {counts.map(([label, n]) => (
              <div key={label} className="flex w-24 flex-col-reverse gap-1">
                <dt className="hud-label">{label}</dt>
                <dd className="m-0 font-mono text-xl font-semibold tabular-nums">{Math.round(n * part)}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  )
}
