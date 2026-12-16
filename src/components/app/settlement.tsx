import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { SparklesIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { S, VAC, monthStats, pcol, pname } from '@/lib/store'
import { MONTHS, fmt, pad, pct } from '@/lib/time'
import { cn } from '@/lib/utils'
import { DotBar, DotRing, Readout } from './charts'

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

/** Liczba rosnąca od 0 do celu (ease-out), z opóźnieniem; bez animacji przy ograniczonym ruchu. */
function useCountUp(target: number, delay: number, run: boolean, duration = 1300) {
  const [v, setV] = useState(run ? 0 : target)
  useEffect(() => {
    if (!run) return
    let raf = 0
    const t0 = performance.now() + delay * 1000
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / duration))
      setV(target * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, delay, run, duration])
  return run ? v : target
}

// --- Przycisk + ekran ---
export function SettlementButton() {
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null)
  return (
    <>
      <Button size="lg" className="w-full" onClick={e => {
        if (!S.ready) return
        const r = e.currentTarget.getBoundingClientRect()
        setOrigin({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
      }}><SparklesIcon data-icon="inline-start" />Rozlicz miesiąc</Button>
      {origin && <Settlement origin={origin} onClose={() => setOrigin(null)} />}
    </>
  )
}

const REVEAL = 0.75 // s, odsłonięcie ekranu
const DRAW = 1.5 // s, zapalanie kropek pierścienia

function Settlement({ origin, onClose }: { origin: { x: number; y: number }; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const gid = useId().replace(/:/g, '')
  const [calm] = useState(calmNow)
  const [drawn, setDrawn] = useState(calm)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    ref.current?.showModal()
    if (calm) return
    // Start rysowania pierścienia po odsłonięciu ekranu
    const t = setTimeout(() => setDrawn(true), REVEAL * 1000 - 150)
    return () => clearTimeout(t)
  }, [calm])

  const st = useMemo(() => monthStats(), [])
  const slices = st.rows.map((r, i) => ({ key: `s${i}`, p: r.p, h: r.h, color: pcol(r.p), label: pname(r.p) }))
  const rest = st.norm - st.total
  const vacDays = st.days.filter(x => x.work && S.days[x.k]?.v).length
  const workedDays = st.days.filter(x => (S.days[x.k]?.w || []).some(e => e.h)).length
  const ringDone = REVEAL + DRAW

  const scale = Math.max(st.norm, st.total) || 1
  const share = st.norm ? st.total / st.norm : 0

  const pctV = useCountUp(share * 100, REVEAL, !calm, 1600)
  const totalV = useCountUp(st.total, REVEAL + 0.2, !calm)
  const normV = useCountUp(st.norm, REVEAL + 0.3, !calm)
  const restV = useCountUp(Math.abs(rest), REVEAL + 0.4, !calm)

  // Cząsteczki: deterministyczne trajektorie, kolory projektów + marki
  const particles = useMemo(() => {
    const colors = [...slices.map(s => s.color), 'var(--primary)', 'var(--primary-2)']
    let seed = 11
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    return Array.from({ length: 56 }, (_, i) => {
      const a = rnd() * Math.PI * 2, dist = 150 + rnd() * 260
      return { dx: Math.cos(a) * dist, dy: Math.sin(a) * dist, size: 4 + rnd() * 8, c: colors[i % colors.length], d: ringDone + rnd() * 0.25, sq: rnd() > 0.55, rot: rnd() * 360 }
    })
  }, [slices.length, ringDone]) // eslint-disable-line react-hooks/exhaustive-deps

  const kpis = [
    { label: 'Przepracowane', value: `${fmt(totalV)} h` },
    { label: 'Norma miesiąca', value: `${fmt(normV)} h`, sub: `${st.nd} dni × ${fmt(S.norm)} h` },
    { label: rest < 0 ? 'Ponad normę' : 'Do uzupełnienia', value: `${rest < 0 ? '+' : ''}${fmt(restV)} h`, warn: rest < 0 },
    { label: 'Dni z wpisami', value: String(workedDays), sub: vacDays ? `urlop: ${vacDays} ${vacDays === 1 ? 'dzień' : 'dni'}` : 'bez urlopu' },
  ]

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby={`${gid}-t`}
      style={{ '--ox': `${origin.x}px`, '--oy': `${origin.y}px` } as CSSProperties}
      className="settle-reveal fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-x-hidden overflow-y-auto bg-background p-0 text-foreground backdrop:bg-transparent">
      {/* Obracająca się zorza */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="settle-aurora absolute top-1/2 left-1/2 size-[160vmax] -translate-x-1/2 -translate-y-1/2 opacity-60 blur-3xl"
          style={{ background: 'conic-gradient(from 0deg, oklch(0.6 0.13 190 / 0.35), transparent 25%, oklch(0.55 0.16 250 / 0.35), transparent 55%, oklch(0.65 0.15 75 / 0.18), transparent 80%, oklch(0.6 0.13 190 / 0.35))' }} />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,var(--background)_75%)]" />
      </div>

      <div className="relative mx-auto max-w-6xl px-[max(4vw,20px)] py-8">
        <header className="settle-rise flex items-start justify-between gap-4" style={{ '--d': `${REVEAL - 0.1}s` } as CSSProperties}>
          <div>
            <p className="hud-label m-0 flex items-center gap-2"><i className="hud-blink size-1.5 rounded-full bg-highlight shadow-[0_0_8px_var(--highlight)]" />Raport misji · rozliczenie miesiąca</p>
            <h2 id={`${gid}-t`} className="hud-glow mt-1 font-mono text-[clamp(28px,4.5vw,52px)] font-semibold tracking-[0.14em] text-primary uppercase">{MONTHS[S.m]} {S.y}</h2>
          </div>
          <Button variant="outline" size="icon-lg" aria-label="Zamknij rozliczenie" onClick={() => ref.current?.close()}><XIcon /></Button>
        </header>

        <div className="mt-8 grid items-center gap-10 lg:grid-cols-[380px_minmax(0,1fr)]">
          {/* Duży pierścień */}
          <div className="relative mx-auto aspect-square w-full max-w-[380px]">
            <DotRing slices={slices} total={st.total} norm={st.norm} active={active} onActive={setActive} drawn={drawn} animate={!calm}
              className="settle-glow" label={`${pct(share)} etatu w ${MONTHS[S.m]}`} />
            <Readout big total={totalV} norm={st.norm} share={pctV / 100} hit={active !== null ? slices[active] : undefined} />
            {/* Wybuch cząsteczek po narysowaniu pierścienia */}
            {!calm && slices.length > 0 && (
              <div aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2">
                {particles.map((p, i) => (
                  <i key={i} className={cn('settle-burst absolute block', p.sq ? 'rounded-[2px]' : 'rounded-full')}
                    style={{ '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, '--d': `${p.d}s`, '--rot': `${p.rot}deg`, width: p.size, height: p.size, background: p.c, boxShadow: `0 0 10px ${p.c}` } as CSSProperties} />
                ))}
              </div>
            )}
          </div>

          {/* KPI */}
          <div className="grid grid-cols-2 gap-3">
            {kpis.map((k, i) => (
              <div key={k.label} className="settle-rise glass hud-corners bg-card p-4 ring-1 ring-border" style={{ '--d': `${REVEAL + 0.15 + i * 0.08}s` } as CSSProperties}>
                <div className="hud-label">{k.label}</div>
                <div className={cn('mt-1 font-mono text-[clamp(24px,3vw,36px)] leading-tight font-semibold tabular-nums', k.warn && 'text-highlight')}>{k.value}</div>
                {k.sub && <div className="text-[13px] text-muted-foreground">{k.sub}</div>}
              </div>
            ))}
          </div>
        </div>

        {/* Zestawienie projektów */}
        <section className="mt-10" aria-label="Zestawienie projektów">
          <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_80px_70px_90px] gap-x-4 border-b px-4 pb-2 font-mono text-[10px] font-medium tracking-[0.16em] text-primary/80 uppercase max-md:hidden">
            <span>Projekt</span><span>Udział</span><span className="text-right">Godziny</span><span className="text-right">%</span><span className="text-right">Etat</span>
          </div>
          {slices.map((s, i) => {
            const sh = st.norm ? s.h / st.norm : 0
            return (
              <div key={s.key} className="settle-rise grid grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_80px_70px_90px] items-center gap-x-4 border-b border-border/50 px-4 py-3 max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-y-2"
                style={{ '--d': `${REVEAL + 0.5 + i * 0.07}s` } as CSSProperties}>
                <span className="flex min-w-0 items-center gap-2.5 font-medium">
                  <i className="size-3 flex-none" style={{ background: `linear-gradient(135deg, color-mix(in oklch, ${s.color}, white 28%), ${s.color})`, boxShadow: `0 0 12px ${s.color}` }} />
                  <span className="truncate">{s.p === VAC ? 'Urlop' : s.label}</span>
                </span>
                <DotBar className="max-md:col-span-full max-md:row-2" width={drawn ? s.h / scale : 0} color={s.color} delay={calm ? 0 : 0.5 + i * 0.07} />
                <span className="text-right font-mono font-semibold tabular-nums max-md:hidden">{fmt(s.h)} h</span>
                <span className="text-right tabular-nums max-md:hidden">{pct(sh)}</span>
                <span className="text-right text-muted-foreground tabular-nums max-md:col-2 max-md:row-1">
                  <span className="md:hidden">{fmt(s.h)} h · </span>{sh.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} etatu
                </span>
              </div>
            )
          })}
          {!slices.length && <p className="px-4 py-6 text-muted-foreground">W tym miesiącu nie ma jeszcze wpisów z czasem pracy.</p>}
        </section>

        <footer className="settle-rise mt-8 flex flex-wrap justify-end gap-2" style={{ '--d': `${REVEAL + 0.7 + slices.length * 0.07}s` } as CSSProperties}>
          <CopyReport />
          <Button size="lg" onClick={() => ref.current?.close()}>Gotowe</Button>
        </footer>
      </div>
    </dialog>
  )
}
