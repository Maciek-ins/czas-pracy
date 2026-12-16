import { useId, useState, useSyncExternalStore } from 'react'
import { Bar, BarChart, CartesianGrid, PolarAngleAxis, RadialBar, RadialBarChart, ReferenceLine, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { S, VAC, day, type Draft } from '@/lib/store'
import { fmt, monthDays, pct, todayKey } from '@/lib/time'
import { cn } from '@/lib/utils'

/** Jeden projekt na wykresie: klucz serii (bezpieczny dla CSS), godziny, kolor i nazwa. */
export type Slice = { key: string; p: string; h: number; color: string; label: string }
type ChartProps = { slices: Slice[]; config: ChartConfig; total: number; norm: number; draft: Draft | null }

export type ChartKind = 'donut' | 'rings' | 'days' | 'orbits'

const MONO = { fontSize: 11, fontFamily: 'var(--font-mono)' }

const hoursTooltip = (config: ChartConfig) => (
  <ChartTooltipContent hideLabel nameKey="key" formatter={(v, _n, item) => (
    <div className="flex w-full items-center justify-between gap-3">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <i className="size-2" style={{ background: `var(--color-${item.payload.key})` }} />{config[item.payload.key]?.label}
      </span>
      <span className="font-mono font-medium tabular-nums">{fmt(Number(v ?? 0))} h</span>
    </div>
  )} />
)

/** Środek tarczy: % etatu albo wskazany projekt. `big` = ekran rozliczenia. */
export const Readout = ({ total, norm, hit, big, share = norm ? total / norm : 0 }: { total: number; norm: number; hit?: Slice; big?: boolean; share?: number }) => (
  <div className="pointer-events-none absolute inset-0 grid place-content-center px-[24%] text-center" aria-live={big ? undefined : 'polite'}>
    {hit ? (
      <>
        <b className={cn('font-mono leading-none font-semibold tabular-nums', big ? 'text-[clamp(36px,6vw,52px)]' : 'text-[28px]')} style={{ color: hit.color, textShadow: `0 0 14px ${hit.color}` }}>{pct(norm ? hit.h / norm : 0)}</b>
        <span className={cn('mt-1.5 truncate leading-tight', big ? 'text-base' : 'text-xs')}>{hit.label}</span>
        <span className={cn('font-mono text-muted-foreground tabular-nums', big ? 'text-sm' : 'text-[11px]')}>{fmt(hit.h)} h</span>
      </>
    ) : (
      <>
        <b className={cn('hud-glow font-mono leading-none font-semibold tracking-tight text-primary tabular-nums', big ? 'text-[clamp(48px,7vw,66px)]' : 'text-[38px]')}>{pct(share)}</b>
        <span className="hud-label mt-1.5">etatu</span>
        <span className={cn('font-mono text-muted-foreground tabular-nums', big ? 'text-sm' : 'text-[11px]')}>{fmt(total)}/{fmt(norm)} h</span>
      </>
    )}
  </div>
)

/** Tarcza przyrządu wokół pierścienia: podziałka co 5°, znaczniki ćwiartek, obracający się łuk skanera. Współrzędne w układzie 200×200. */
export function HudDial({ cx = 100, cy = 100, r = 93 }: { cx?: number; cy?: number; r?: number }) {
  const ticks = Array.from({ length: 72 }, (_, i) => i * 5)
  const pt = (deg: number, rr: number) => { const t = ((deg - 90) * Math.PI) / 180; return [cx + rr * Math.cos(t), cy + rr * Math.sin(t)] }
  return (
    <g className="pointer-events-none" aria-hidden="true">
      {ticks.map(deg => {
        const major = deg % 90 === 0, mid = deg % 45 === 0
        const [x0, y0] = pt(deg, r - (major ? 6 : mid ? 4 : 2)), [x1, y1] = pt(deg, r)
        return <line key={deg} x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--primary)" strokeOpacity={major ? 0.9 : mid ? 0.5 : 0.22} strokeWidth={major ? 1.5 : 1} />
      })}
      <circle cx={cx} cy={cy} r={r + 4} fill="none" stroke="var(--primary)" strokeOpacity="0.55" strokeWidth="1.5" strokeDasharray={`${r * 0.5} ${r * 6}`} className="hud-spin" />
      <circle cx={cx} cy={cy} r={r + 4} fill="none" stroke="var(--primary)" strokeOpacity="0.12" />
    </g>
  )
}

/** Wewnętrzny pierścień celownika w otworze tarczy. */
const InnerReticle = ({ r }: { r: number }) => (
  <g className="pointer-events-none" aria-hidden="true" stroke="var(--primary)">
    <circle cx="100" cy="100" r={r} fill="none" strokeOpacity="0.25" strokeDasharray="1 3" />
    {[0, 90, 180, 270].map(d => <line key={d} x1="100" y1={100 - r} x2="100" y2={100 - r + 4} strokeOpacity="0.6" transform={`rotate(${d} 100 100)`} />)}
  </g>
)

const polar = (cx: number, cy: number, r: number, turn: number) => {
  const t = (turn - 0.25) * Math.PI * 2
  return { cx: +(cx + r * Math.cos(t)).toFixed(2), cy: +(cy + r * Math.sin(t)).toFixed(2) }
}
const TRACK_DOT = { fill: 'var(--primary)', fillOpacity: 0.16 }

// Kropkowany pierścień: 48 kolumn (co 7,5°) po 3 kropki; kolumna = 1/48 skali
const COLS = 48, ROWS = [65, 74, 83]
/** Granice projektów zaokrąglone do kolumn; najmniejszy projekt dostaje co najmniej jedną. */
function columns(slices: Slice[], scale: number) {
  const out: (Slice & { from: number; to: number })[] = []
  let sum = 0, from = 0
  for (const s of slices) {
    sum += s.h
    const to = Math.min(COLS, Math.max(from + 1, Math.round((sum / scale) * COLS)))
    out.push({ ...s, from, to })
    from = to
  }
  return out
}
/** Pierścień z kropek, wspólny dla panelu i ekranu rozliczenia. `drawn` zapala kropki po kolei. */
export function DotRing({ slices, total, norm, active, onActive, drawn = true, animate = false, className, label }: {
  slices: Slice[]; total: number; norm: number; active: number | null; onActive: (i: number | null) => void
  drawn?: boolean; animate?: boolean; className?: string; label?: string
}) {
  const scale = Math.max(norm, total) || 1
  const segs = columns(slices, scale)
  return (
    <svg viewBox="0 0 200 200" className={cn('size-full overflow-visible', className)} role="img" aria-label={label ?? `${pct(norm ? total / norm : 0)} etatu`}>
      {Array.from({ length: COLS }, (_, c) => ROWS.map(r => <circle key={`${c}-${r}`} {...polar(100, 100, r, (c + 0.5) / COLS)} r={0.9} {...TRACK_DOT} />))}
      {segs.map((s, i) => (
        <g key={s.key} onMouseEnter={() => onActive(i)} onMouseLeave={() => onActive(null)}
          opacity={active === null || active === i ? 1 : 0.2} className="transition-opacity duration-200">
          {/* Niewidoczny łuk: odstępy między kropkami też reagują na kursor */}
          <circle cx="100" cy="100" r={ROWS[1]} fill="none" stroke="transparent" strokeWidth="24" pointerEvents="stroke" pathLength={COLS}
            strokeDasharray={`${s.to - s.from} ${COLS}`} strokeDashoffset={-s.from} transform="rotate(-90 100 100)" />
          {Array.from({ length: s.to - s.from }, (_, n) => ROWS.map(r => (
            <circle key={`${n}-${r}`} {...polar(100, 100, r, (s.from + n + 0.5) / COLS)} r={1.6} fill={s.color} opacity={drawn ? 1 : 0}
              style={animate ? { transition: `opacity 0.3s ease-out ${((s.from + n) * 0.027).toFixed(3)}s` } : undefined} />
          )))}
        </g>
      ))}
      <HudDial /><InnerReticle r={58} />
    </svg>
  )
}

/** Kropkowany pasek udziału (0–1), zaokrąglony do całych kropek. */
export function DotBar({ width, color, className, delay = 0 }: { width: number; color?: string; className?: string; delay?: number }) {
  const dots = (c: string, r: number) => `radial-gradient(circle at center, ${c} ${r}px, transparent ${r + 0.75}px) 0 50% / 12px 8px repeat-x`
  return (
    <span className={cn('block h-2', className)} style={{ background: dots('color-mix(in oklch, var(--primary) 20%, transparent)', 1.1) }}>
      {color && <i className="block h-full transition-[width] duration-700 ease-out motion-reduce:transition-none"
        style={{ width: width > 0 ? `max(12px, round(${Math.min(1, width) * 100}%, 12px))` : 0, transitionDelay: `${delay}s`, background: dots(color, 2) }} />}
    </span>
  )
}

const DIAL = 'relative mx-auto aspect-square w-full max-w-[236px]'

// --- 1. Pierścień: udział projektów w etacie, reszta to tor; po najechaniu środek pokazuje projekt ---
export function DonutChart({ slices, total, norm }: ChartProps) {
  const [active, setActive] = useState<number | null>(null)
  return (
    <div className={DIAL}>
      <DotRing slices={slices} total={total} norm={norm} active={active} onActive={setActive} />
      <Readout total={total} norm={norm} hit={active !== null ? slices[active] : undefined} />
    </div>
  )
}

// --- 2. Pierścienie: każdy projekt na własnym torze (pełny tor = cały etat) ---
const MAX_RINGS = 6
/** Tor projektu jako jeden rząd kropek co ok. 10 px; zapalone = udział w etacie. */
const DotTrack = ({ cx = 0, cy = 0, innerRadius = 0, outerRadius = 0, share, max, color }: {
  cx?: number; cy?: number; innerRadius?: number; outerRadius?: number; share: number; max: number; color: string
}) => {
  const r = (innerRadius + outerRadius) / 2, n = Math.max(12, Math.round((2 * Math.PI * r) / 10))
  const lit = share > 0 ? Math.max(1, Math.round((share / max) * n)) : 0
  return (
    <g>
      {Array.from({ length: n }, (_, i) => (
        <circle key={i} {...polar(cx, cy, r, (i + 0.5) / n)} {...(i < lit ? { r: 2, fill: color } : { r: 1.2, ...TRACK_DOT })} />
      ))}
    </g>
  )
}
export function RingsChart({ slices, config, total, norm }: ChartProps) {
  // Ponad 6 torów: najmniejsze projekty łączą się w „Pozostałe”
  const shown = slices.length > MAX_RINGS ? slices.slice(0, MAX_RINGS - 1) : slices
  const other = slices.slice(shown.length).reduce((s, x) => s + x.h, 0)
  const data = [
    ...shown.map(s => ({ key: s.key, hours: s.h, share: norm ? (s.h / norm) * 100 : 0, fill: s.color })),
    ...(other > 0 ? [{ key: 'other', hours: other, share: norm ? (other / norm) * 100 : 0, fill: 'var(--muted-foreground)' }] : []),
  ].reverse() // najwięcej godzin na zewnętrznym torze
  const cfg: ChartConfig = { ...config, other: { label: 'Pozostałe', color: 'var(--muted-foreground)' } }
  const max = Math.max(100, ...data.map(d => d.share))
  return (
    <div className={DIAL}>
      <ChartContainer config={cfg} className="aspect-square size-full">
        <RadialBarChart data={data} innerRadius="40%" outerRadius="86%" startAngle={90} endAngle={-270} barCategoryGap="22%">
          <PolarAngleAxis type="number" domain={[0, max]} tick={false} axisLine={false} />
          <ChartTooltip cursor={false} content={hoursTooltip(cfg)} />
          <RadialBar dataKey="share" isAnimationActive={false}
            shape={(p: any) => <DotTrack cx={p.cx} cy={p.cy} innerRadius={p.innerRadius} outerRadius={p.outerRadius} share={p.payload.share} max={max} color={p.payload.fill} />} /> {/* eslint-disable-line @typescript-eslint/no-explicit-any */}
        </RadialBarChart>
      </ChartContainer>
      <svg viewBox="0 0 200 200" className="pointer-events-none absolute inset-0 size-full overflow-visible"><HudDial /><InnerReticle r={36} /></svg>
      <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
        <b className="hud-glow font-mono text-lg leading-none font-semibold text-primary tabular-nums">{pct(norm ? total / norm : 0)}</b>
      </div>
    </div>
  )
}

// --- 3. Dni: godziny dzień po dniu, złożone z projektów, z linią normy dnia ---
/** Słupek jako kolumna kropek: jedna kropka = pół godziny. */
const DotColumn = ({ x = 0, y = 0, width = 0, height = 0, hours, color }: { x?: number; y?: number; width?: number; height?: number; hours: number; color: string }) => {
  if (!hours || height <= 0) return <g />
  const n = Math.max(1, Math.round(hours * 2)), step = height / n, r = Math.min(1.9, width / 2, step * 0.25)
  return <g>{Array.from({ length: n }, (_, i) => <circle key={i} cx={x + width / 2} cy={y + step * (i + 0.5)} r={r} fill={color} />)}</g>
}
export function DaysChart({ slices, config, draft }: ChartProps) {
  const keyOf = new Map(slices.map(s => [s.p, s.key]))
  const tk = todayKey()
  const days = monthDays(S.y, S.m).filter(x => x.work || day(x.k).w.length)
  const data = days.map(x => {
    const row: Record<string, number | string> = { d: x.d }
    let ws = day(x.k).w
    if (draft) { ws = ws.filter(e => e.id !== draft.id); if (draft.k === x.k && draft.p) ws = ws.concat(draft) }
    for (const e of ws) { const k = keyOf.get(e.p); if (k && e.h) row[k] = (+(row[k] || 0)) + e.h }
    if (x.work && day(x.k).v) { const k = keyOf.get(VAC); if (k) row[k] = (+(row[k] || 0)) + S.norm }
    return row
  })
  const today = days.find(x => x.k === tk)?.d
  return (
    <ChartContainer config={config} className="aspect-auto h-56 w-full">
      <BarChart data={data} margin={{ top: 16, right: 4, bottom: 0, left: -14 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} stroke="var(--primary)" strokeOpacity={0.1} strokeDasharray="2 4" />
        <XAxis dataKey="d" tickLine={false} axisLine={{ stroke: 'var(--primary)', strokeOpacity: 0.35 }} interval="preserveStartEnd" minTickGap={8} tick={MONO} />
        <YAxis tickLine={false} axisLine={false} width={36} tick={MONO} ticks={[0, S.norm / 2, S.norm]} tickFormatter={v => `${fmt(v)}h`} />
        <ReferenceLine y={S.norm} stroke="var(--highlight)" strokeDasharray="4 4" strokeOpacity={0.8}
          label={{ value: 'NORMA', position: 'insideTopRight', fill: 'var(--highlight)', ...MONO, fontSize: 9, dy: -12 }} />
        {today && <ReferenceLine x={today} stroke="var(--primary)" strokeOpacity={0.8}
          label={{ value: 'DZIŚ', position: 'top', fill: 'var(--primary)', ...MONO, fontSize: 9 }} />}
        <ChartTooltip cursor={{ fill: 'var(--accent)' }} content={<ChartTooltipContent labelFormatter={(_, p) => `${p?.[0]?.payload?.d}. dzień`}
          formatter={(v, n) => (
            <div className="flex w-full items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-muted-foreground"><i className="size-2 rounded-full" style={{ background: `var(--color-${n})` }} />{config[String(n)]?.label}</span>
              <span className="font-mono font-medium tabular-nums">{fmt(Number(v ?? 0))} h</span>
            </div>
          )} />} />
        {slices.map(s => (
          <Bar key={s.key} dataKey={s.key} stackId="d" fill={s.color} isAnimationActive={false}
            shape={(p: any) => <DotColumn x={p.x} y={p.y} width={p.width} height={p.height} hours={+(p.payload[s.key] || 0)} color={s.color} />} /> // eslint-disable-line @typescript-eslint/no-explicit-any
        ))}
      </BarChart>
    </ChartContainer>
  )
}

// --- 4. Orbity: układ planetarny w perspektywie ---
// Słońce = % etatu; planeta = projekt (wielkość ~ godziny); świecący łuk na orbicie = udział w etacie.
// Okres obiegu rośnie z promieniem jak w prawie Keplera (T ~ r^1.5).
const MAX_PLANETS = 7
const reduceMQ = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
const useReducedMotion = () => useSyncExternalStore(
  cb => { reduceMQ?.addEventListener('change', cb); return () => reduceMQ?.removeEventListener('change', cb) },
  () => !!reduceMQ?.matches)
const TILT = 0.42
// Gwiazdy tła: stały, deterministyczny układ liczony raz (pole 320×190)
const STARS = (() => {
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  return Array.from({ length: 46 }, () => ({ x: rnd() * 320, y: rnd() * 190, r: rnd() * 0.9 + 0.2, d: 2 + rnd() * 4, o: rnd() * 3 }))
})()
export function OrbitsChart({ slices, total, norm }: ChartProps) {
  const uid = useId().replace(/:/g, '')
  const calm = useReducedMotion()
  const planets = slices.slice(0, MAX_PLANETS)
  const maxH = Math.max(...planets.map(s => s.h), 1)
  const R0 = 62, R1 = 142, W = 320, H = 190, cx = W / 2, cy = H / 2 + 4
  const radius = (i: number) => planets.length < 2 ? (R0 + R1) / 2 : R0 + ((R1 - R0) * i) / (planets.length - 1)
  const pctTxt = pct(norm ? total / norm : 0)

  return (
    <figure className="m-0 -mx-2" aria-label={`Orbity projektów: ${pctTxt} etatu`}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full overflow-visible" role="img">
        <defs>
          <radialGradient id={`sun-${uid}`} cx="40%" cy="35%" r="70%">
            <stop offset="0%" stopColor="white" stopOpacity="0.95" />
            <stop offset="35%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--primary-2)" />
          </radialGradient>
          <radialGradient id={`halo-${uid}`}>
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.55" />
            <stop offset="60%" stopColor="var(--primary-2)" stopOpacity="0.12" />
            <stop offset="100%" stopColor="var(--primary-2)" stopOpacity="0" />
          </radialGradient>
          <filter id={`glow-${uid}`} x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>

        {/* Krzyż celownika przez całe pole */}
        <g stroke="var(--primary)" strokeOpacity="0.14" strokeDasharray="2 4">
          <line x1="0" y1={cy} x2={W} y2={cy} /><line x1={cx} y1="0" x2={cx} y2={H} />
        </g>
        {STARS.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r * 0.8} fill="var(--primary)" opacity="0.5" className="orbit-twinkle"
            style={{ animationDuration: `${s.d}s`, animationDelay: `-${s.o}s` }} />
        ))}

        <g transform={`translate(${cx} ${cy})`}>
          {/* Tylne połówki orbit (za słońcem) */}
          {planets.map((s, i) => {
            const r = radius(i)
            return <path key={`b${s.key}`} d={`M ${-r} 0 A ${r} ${r * TILT} 0 0 1 ${r} 0`} fill="none" stroke="var(--primary)" strokeOpacity="0.14" strokeDasharray="1 3" />
          })}

          <circle r="48" fill={`url(#halo-${uid})`} />
          {/* Rdzeń: reaktor z celownikiem */}
          <circle r="25" fill="var(--background)" fillOpacity="0.7" stroke="var(--primary)" strokeWidth="1.5" filter={`url(#glow-${uid})`} className="orbit-pulse" />
          <circle r="30" fill="none" stroke="var(--primary)" strokeOpacity="0.5" strokeDasharray="6 40" className="hud-spin" />
          {[0, 90, 180, 270].map(d => <line key={d} x1="0" y1="-25" x2="0" y2="-20" stroke="var(--primary)" transform={`rotate(${d})`} />)}
          <text textAnchor="middle" y="4" className="fill-primary font-mono text-[11px] font-semibold tabular-nums">{pctTxt}</text>

          {planets.map((s, i) => {
            const r = radius(i), ry = r * TILT
            const ellipse = `M ${r} 0 A ${r} ${ry} 0 1 1 ${-r} 0 A ${r} ${ry} 0 1 1 ${r} 0`
            // Obwód elipsy (Ramanujan) do długości łuku udziału w etacie
            const C = Math.PI * (3 * (r + ry) - Math.sqrt((3 * r + ry) * (r + 3 * ry)))
            const share = norm ? Math.min(s.h / norm, 1) : 0
            // Łuk z kropek co 10 jednostek: zerowe kreski z okrągłymi końcami, na końcu przerwa do pełnego obwodu
            const dots = Math.max(1, Math.round((share * C) / 10))
            const size = 3.5 + Math.sqrt(s.h / maxH) * 8
            const period = 5 + Math.pow(r / R0, 1.5) * 6
            return (
              <g key={s.key}>
                {/* Przednia połówka orbity */}
                <path d={`M ${r} 0 A ${r} ${ry} 0 0 1 ${-r} 0`} fill="none" stroke="var(--primary)" strokeOpacity="0.3" strokeDasharray="2 3" />
                {/* Łuk = udział projektu w etacie */}
                <path d={ellipse} fill="none" stroke={s.color} strokeWidth="3.2" strokeLinecap="round"
                  strokeDasharray={`${'0 10 '.repeat(dots - 1)}0 ${C}`} filter={`url(#glow-${uid})`} />
                <g filter={`url(#glow-${uid})`} transform={calm ? `translate(${(r * Math.cos(i * 1.7)).toFixed(1)} ${(ry * Math.sin(i * 1.7)).toFixed(1)})` : undefined}>
                  <circle r={size * 0.35} fill={s.color} />
                  <circle r={size} fill="var(--background)" fillOpacity="0.35" stroke={s.color} strokeWidth="2" strokeLinecap="round" pathLength={Math.max(5, Math.round(size)) * 10} strokeDasharray="0 10">
                    <title>{`${s.label}: ${fmt(s.h)} h · ${pct(share)} etatu`}</title>
                  </circle>
                  {!calm && <animateMotion dur={`${period.toFixed(1)}s`} repeatCount="indefinite" path={ellipse}
                    begin={`-${((i * 1.7) % period).toFixed(1)}s`} />}
                </g>
              </g>
            )
          })}
        </g>
      </svg>
      {!planets.length && <figcaption className="text-center text-[13px] text-muted-foreground">Układ jest pusty. Dodaj wpisy, aby pojawiły się planety.</figcaption>}
    </figure>
  )
}
