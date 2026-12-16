import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { SparklesIcon, TreePalmIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { S, VAC, monthStats, pcol, pname } from '@/lib/store'
import { MGEN, MONTHS, fmt, pad, pct, plural, todayKey } from '@/lib/time'
import { cn } from '@/lib/utils'
import { DotBar, DotRing, type Slice } from './charts'
import { Hrs } from './primitives'

// --- Raport tekstowy do schowka (panel i ekran rozliczenia) ---
export function CopyReport({ className, variant = 'outline' }: { className?: string; variant?: 'outline' | 'default' }) {
  const [label, setLabel] = useState('Kopiuj raport')
  const copy = async () => {
    const st = monthStats(), L = [
      `Podział etatu — ${MONTHS[S.m]} ${S.y}`,
      `Norma: ${fmt(st.norm)} h (${st.nd} dni × ${fmt(S.norm)} h), przepracowane: ${fmt(st.total)} h (${pct(st.norm ? st.total / st.norm : 0)})`, '']
    for (const r of st.rows) L.push(`${pname(r.p)}: ${fmt(r.h)} h — ${pct(st.norm ? r.h / st.norm : 0)} etatu`)
    L.push('', 'Wpisy:')
    for (const x of st.days) if (x.work && S.days[x.k]?.v) L.push(`${x.d}.${pad(S.m + 1)} · Urlop`)
    for (const x of st.days) for (const e of S.days[x.k]?.w || [])
      L.push(`${x.d}.${pad(S.m + 1)} · ${pname(e.p)} · ${e.h ? fmt(e.h) + ' h' : '–'}${e.x ? ' · ' + e.x : ''}${e.n ? ' (' + e.n + ')' : ''}`)
    try { await navigator.clipboard.writeText(L.join('\n')); setLabel('Skopiowano') } catch { setLabel('Nie udało się skopiować') }
    setTimeout(() => setLabel('Kopiuj raport'), 2000)
  }
  return <Button variant={variant} size="lg" className={className} onClick={copy}>{label}</Button>
}

// --- Ograniczenie ruchu ---
const calmNow = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Licznik punktów: rośnie od 0 do celu co pół godziny; `run` = false od razu pokazuje wynik. */
function useCountUp(target: number, delay: number, run: boolean, duration = 1300) {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (!run) return
    let raf = 0
    const t0 = performance.now() + delay * 1000
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / duration))
      setV(p < 1 ? Math.floor(target * (1 - Math.pow(1 - p, 3)) * 2) / 2 : target)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, delay, run, duration])
  return run ? v : target
}

/** Liczba z jednostką: wąski odstęp zamiast pełnej spacji kroju monospace. */
const Num = ({ v, unit }: { v: string; unit?: string }) => (
  <span className="whitespace-nowrap">{v}{unit && <span className="ml-[0.15em] text-[max(0.62em,12px)] font-medium opacity-80">{unit}</span>}</span>
)
const fte = (x: number) => x.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// --- Dane: praca i urlop jako części etatu (godziny pomocniczo) ---
function summary() {
  const st = monthStats(), tk = todayKey()
  // Dzień po dniu: różne projekty; w całym miesiącu: godziny na zadanie (ten sam projekt i opis)
  const tasks = new Map<string, { name: string; p: string; h: number }>()
  let days = 0, switches = 0, focus = 0
  for (const x of st.days) {
    const by = new Set<string>()
    for (const e of S.days[x.k]?.w || []) {
      const h = +e.h || 0, name = e.x.trim()
      if (!h) continue
      by.add(e.p)
      if (!name) continue
      const key = `${e.p}|${name.toLowerCase()}`, t = tasks.get(key) || { name, p: e.p, h: 0 }
      t.h += h
      tasks.set(key, t)
    }
    if (!by.size) continue
    days++
    switches += by.size
    if (by.size === 1) focus++
  }
  const task = [...tasks.values()].sort((a, b) => b.h - a.h)[0]
  // Urlop: kolejne dni robocze łączą się w zakresy
  const ranges: [number, number][] = []
  let vacDays = 0, open = false
  for (const x of st.days) {
    if (!x.work) continue
    if (!S.days[x.k]?.v) { open = false; continue }
    vacDays++
    if (open) ranges[ranges.length - 1][1] = x.d
    else ranges.push([x.d, x.d])
    open = true
  }
  const slices: Slice[] = st.rows.map((r, i) => ({ key: `s${i}`, p: r.p, h: r.h, color: pcol(r.p), label: pname(r.p) }))
  return { slices, total: st.total, norm: st.norm, workDays: st.nd, days, perDay: days ? switches / days : 0, focus, task, vacDays, vacHours: vacDays * S.norm, ranges, title: st.days[st.days.length - 1].k < tk ? 'Miesiąc ukończony' : st.days[0].k > tk ? 'Miesiąc przed Tobą' : 'Miesiąc w toku' }
}

// --- Przycisk + ekran ---
export function SettlementButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="lg" className="w-full" onClick={() => S.ready && setOpen(true)}><SparklesIcon data-icon="inline-start" />Podsumowanie miesiąca</Button>
      {open && <Settlement onClose={() => setOpen(false)} />}
    </>
  )
}

// Scenariusz animacji (s): otwarcie → tytuł → wynik → ranking → statystyki i urlop
const T_TITLE = 0.55, T_SCORE = 1.15, T_RANK = 1.7, STEP = 0.28
const at = (d: number) => ({ '--d': `${d.toFixed(2)}s` }) as CSSProperties

function Settlement({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), closeRef = useRef<HTMLButtonElement>(null)
  const tid = useId()
  const [done, setDone] = useState(calmNow) // koniec albo pominięcie animacji
  const [drawn, setDrawn] = useState(done)
  const [active, setActive] = useState<number | null>(null)
  const m = useMemo(() => summary(), [])
  const projects = m.slices.filter(s => s.p !== VAC), vacIdx = m.slices.findIndex(s => s.p === VAC)
  const scale = Math.max(m.norm, m.total) || 1, part = (h: number) => (m.norm ? h / m.norm : 0)
  const tStats = T_RANK + projects.length * STEP + 0.5, tEnd = tStats + 1.6

  useEffect(() => { ref.current?.showModal() }, [])
  useEffect(() => {
    if (done) return
    const a = setTimeout(() => setDrawn(true), T_SCORE * 1000), b = setTimeout(() => setDone(true), tEnd * 1000)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [done, tEnd])
  const skip = () => { if (!done) { setDone(true); closeRef.current?.focus() } }

  const run = !done
  const goal = Math.round(part(m.total) * 100), score = useCountUp(goal, T_SCORE, run, 1700)
  const hit = active !== null ? m.slices[active] : undefined
  const stats = [
    { label: 'Dni z pracą', v: m.days, sub: `z ${m.workDays} roboczych` },
    { label: 'Najwięcej czasu', v: part(m.task?.h || 0) * 100, unit: '%', sub: m.task ? <>{m.task.name} · <Hrs v={m.task.h} /></> : 'brak opisanych zadań' },
    { label: 'Projekty dziennie', v: m.perDay, digits: 1, sub: 'średnio w dniu z pracą' },
    { label: 'Dni skupienia', v: m.focus, sub: 'tylko jeden projekt w ciągu dnia' },
  ]

  return (
    <dialog ref={ref} onClose={onClose} onClick={skip} aria-labelledby={tid}
      className={cn('end-open fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-x-hidden overflow-y-auto bg-background p-0 text-foreground backdrop:bg-transparent', done && 'end-done')}>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,color-mix(in_oklch,var(--primary)_16%,transparent),transparent_60%)]" />
        <div className="end-flash absolute inset-0 bg-primary" style={at(T_TITLE + 0.22)} />
      </div>

      <div className="relative mx-auto max-w-6xl px-[max(4vw,20px)] py-8">
        <div className="flex h-9 items-center justify-end gap-2">
          {!done && <Button variant="ghost" size="lg" className="order-first" onClick={skip}>Pomiń animację</Button>}
          <Button ref={closeRef} variant="outline" size="icon-lg" aria-label="Zamknij podsumowanie" onClick={() => ref.current?.close()}><XIcon /></Button>
        </div>

        <header className="text-center">
          <p className="end-fade hud-label m-0" style={at(T_TITLE + 0.35)}>{MONTHS[S.m]} {S.y} · podsumowanie</p>
          <h2 id={tid} className="end-slam hud-glow mt-2 font-mono text-[clamp(26px,5.6vw,64px)] font-bold tracking-[0.1em] text-primary uppercase" style={at(T_TITLE)}>
            {m.title}
          </h2>
          <div aria-hidden="true" className="end-line mx-auto mt-4 h-px max-w-2xl bg-linear-to-r from-transparent via-primary to-transparent" style={at(T_TITLE + 0.3)} />
        </header>

        <div className="mt-8 grid items-center gap-10 lg:grid-cols-[340px_minmax(0,1fr)]">
          {/* Wynik: ten sam pierścień co na stronie; pełne koło = 100% etatu */}
          <div className="end-fade relative mx-auto aspect-square w-full max-w-[340px]" style={at(T_SCORE - 0.2)}>
            <DotRing slices={m.slices} total={m.total} norm={m.norm} active={active} onActive={setActive} drawn={drawn || done} animate={run}
              label={`${goal}% etatu: ${fmt(m.total)} z ${fmt(m.norm)} h`} />
            <div className="pointer-events-none absolute inset-0 grid place-content-center px-[23%] text-center">
              <b className={cn('font-mono text-[clamp(40px,12vw,60px)] leading-none font-bold tracking-tight tabular-nums', !hit && 'hud-glow text-primary', !hit && score === goal && run && 'end-punch')}
                style={hit && { color: hit.color }}><Num v={String(Math.round(hit ? part(hit.h) * 100 : score))} unit="%" /></b>
              <span className={cn('mt-2 truncate', hit ? 'text-sm' : 'hud-label')}>{hit ? hit.label : 'etatu'}</span>
              <span className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">{hit ? <Num v={fmt(hit.h)} unit="h" /> : <Num v={`${fmt(m.total)}/${fmt(m.norm)}`} unit="h" />}</span>
            </div>
          </div>

          {/* Ranking projektów według części etatu; pełny pasek = cały etat */}
          <section aria-label="Części etatu według projektów">
            <h3 className="end-fade hud-label m-0 mb-2" style={at(T_RANK - 0.2)}>Ranking projektów</h3>
            <ol className="m-0 grid list-none gap-1.5 p-0">
              {projects.map((s, i) => (
                <RankRow key={s.key} slice={s} rank={i + 1} share={part(s.h)} width={s.h / scale} delay={T_RANK + i * STEP} run={run}
                  dim={active !== null && active !== i} onHover={on => setActive(on ? i : null)} />
              ))}
            </ol>
            {!projects.length && <p className="m-0 py-4 text-muted-foreground">W tym miesiącu nie ma jeszcze przepracowanych godzin.</p>}
          </section>
        </div>

        <section className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Statystyki pracy">
          {stats.map((k, i) => <Stat key={k.label} {...k} delay={tStats + i * 0.12} run={run} />)}
        </section>

        <section className="end-card glass hud-corners mt-3 flex flex-wrap items-center gap-x-6 gap-y-3 bg-card p-4 ring-1 ring-border" style={at(tStats + 0.55)} aria-label="Urlop"
          onMouseEnter={() => vacIdx >= 0 && setActive(vacIdx)} onMouseLeave={() => setActive(null)}>
          <span className="flex items-center gap-3"><TreePalmIcon aria-hidden="true" className="size-7 text-primary" /><span className="hud-label">Urlop</span></span>
          {m.vacDays ? (
            <>
              <b className="font-mono text-[clamp(22px,3vw,32px)] leading-tight font-semibold tabular-nums">{plural(m.vacDays, 'dzień', 'dni', 'dni')} <span className="text-base font-medium text-muted-foreground">· {pct(part(m.vacHours))} etatu · <Num v={fmt(m.vacHours)} unit="h" /></span></b>
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0 sm:ml-auto">
                {m.ranges.map(([a, b]) => <li key={a} className="bg-secondary px-2.5 py-1 font-mono text-sm tabular-nums ring-1 ring-border">{a === b ? a : `${a}–${b}`} {MGEN[S.m]}</li>)}
              </ul>
            </>
          ) : <span className="text-muted-foreground">W tym miesiącu bez urlopu.</span>}
        </section>

        <footer className="end-fade mt-8 flex justify-end" style={at(tStats + 0.9)}>
          <Button size="lg" onClick={() => ref.current?.close()}>Gotowe</Button>
        </footer>
      </div>
    </dialog>
  )
}

function RankRow({ slice: s, rank, share, width, delay, run, dim, onHover }: {
  slice: Slice; rank: number; share: number; width: number; delay: number; run: boolean; dim: boolean; onHover: (on: boolean) => void
}) {
  const target = share * 100, v = useCountUp(target, delay + 0.2, run, 700)
  return (
    <li className="end-row" style={at(delay)} onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      <div className={cn('grid grid-cols-[2.2rem_minmax(0,1fr)_auto] items-center gap-x-3 border-l-2 bg-secondary/60 px-3 py-2 transition-opacity', dim && 'opacity-40')} style={{ borderColor: s.color }}>
        <span className={cn('font-mono text-xl font-bold tabular-nums', rank === 1 ? 'text-highlight' : 'text-muted-foreground')}>{rank}</span>
        <span className="min-w-0">
          <span className="block truncate font-medium">{s.label}</span>
          <DotBar className="mt-1" width={(v / (target || 1)) * width} color={s.color} />
        </span>
        <span className="w-20 text-right font-mono tabular-nums sm:w-40">
          <b className="block text-xl leading-tight font-semibold"><Num v={String(Math.round(v))} unit="%" /></b>
          <span className="block text-xs whitespace-nowrap text-muted-foreground">{fte(share)} etatu<span className="max-sm:hidden"> · <Num v={fmt(s.h)} unit="h" /></span></span>
        </span>
      </div>
    </li>
  )
}

function Stat({ label, v: target, unit, digits = 0, sub, delay, run }: { label: string; v: number; unit?: string; digits?: number; sub: ReactNode; delay: number; run: boolean }) {
  const v = useCountUp(target, delay + 0.15, run, 600)
  return (
    <div className="end-card glass hud-corners bg-card p-4 ring-1 ring-border" style={at(delay)}>
      <div className="hud-label">{label}</div>
      <div className="mt-1 font-mono text-[clamp(24px,3vw,36px)] leading-tight font-semibold tabular-nums"><Num v={v.toLocaleString('pl-PL', { maximumFractionDigits: digits })} unit={unit} /></div>
      <div className="text-[13px] text-muted-foreground">{sub}</div>
    </div>
  )
}
