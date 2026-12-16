import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, PolarAngleAxis, RadialBar, RadialBarChart, ReferenceLine, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { S, VAC, day, type Draft } from '@/lib/store'
import { fmt, monthDays, pct, todayKey, type MonthDay } from '@/lib/time'
import { cn } from '@/lib/utils'
import { Hrs } from './primitives'

/** Jeden projekt na wykresie: klucz serii (bezpieczny dla CSS), godziny, kolor i nazwa. */
export type Slice = { key: string; p: string; h: number; color: string; label: string }
export type ChartProps = { slices: Slice[]; config: ChartConfig; total: number; norm: number; draft: Draft | null }

export type ChartKind = 'donut' | 'rings' | 'days' | '3d'

const MONO = { fontSize: 11, fontFamily: 'var(--font-mono)' }

const hoursTooltip = (config: ChartConfig) => (
  <ChartTooltipContent hideLabel nameKey="key" formatter={(v, _n, item) => (
    <div className="flex w-full items-center justify-between gap-3">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <i className="size-2" style={{ background: `var(--color-${item.payload.key})` }} />{config[item.payload.key]?.label}
      </span>
      <span className="font-mono font-medium tabular-nums"><Hrs v={Number(v ?? 0)} /></span>
    </div>
  )} />
)

/** Środek tarczy: % etatu albo wskazany projekt. */
const Readout = ({ total, norm, hit }: { total: number; norm: number; hit?: Slice }) => (
  <div className="pointer-events-none absolute inset-0 grid place-content-center px-[24%] text-center" aria-live="polite">
    {hit ? (
      <>
        <b className="font-mono text-[28px] leading-none font-semibold tabular-nums" style={{ color: hit.color, textShadow: `0 0 14px ${hit.color}` }}>{pct(norm ? hit.h / norm : 0)}</b>
        <span className="mt-1.5 truncate text-xs leading-tight">{hit.label}</span>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums"><Hrs v={hit.h} /></span>
      </>
    ) : (
      <>
        <b className="hud-glow font-mono text-[38px] leading-none font-semibold tracking-tight text-primary tabular-nums">{pct(norm ? total / norm : 0)}</b>
        <span className="hud-label mt-1.5">etatu</span>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{fmt(total)}/<Hrs v={norm} /></span>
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
/** Pierścień z kropek, wspólny dla panelu i ekranu podsumowania. `drawn` zapala kropki po kolei. */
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
export function DotBar({ width, color, className }: { width: number; color?: string; className?: string }) {
  const dots = (c: string, r: number) => `radial-gradient(circle at center, ${c} ${r}px, transparent ${r + 0.75}px) 0 50% / 12px 8px repeat-x`
  return (
    <span className={cn('block h-2', className)} style={{ background: dots('color-mix(in oklch, var(--primary) 20%, transparent)', 1.1) }}>
      {color && <i className="block h-full transition-[width] duration-700 ease-out motion-reduce:transition-none"
        style={{ width: width > 0 ? `max(12px, round(${Math.min(1, width) * 100}%, 12px))` : 0, background: dots(color, 2) }} />}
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
/** Godziny dnia według projektów (z urlopem i podglądem niezapisanego wpisu). */
export function dayHours(x: MonthDay, draft: Draft | null) {
  const by: Record<string, number> = {}
  let ws = day(x.k).w
  if (draft) { ws = ws.filter(e => e.id !== draft.id); if (draft.k === x.k && draft.p) ws = ws.concat(draft) }
  for (const e of ws) if (e.h) by[e.p] = (by[e.p] || 0) + e.h
  if (x.work && day(x.k).v) by[VAC] = (by[VAC] || 0) + S.norm
  return by
}
export function DaysChart({ slices, config, draft }: ChartProps) {
  const keyOf = new Map(slices.map(s => [s.p, s.key]))
  const tk = todayKey()
  const days = monthDays(S.y, S.m).filter(x => x.work || day(x.k).w.length)
  const data = days.map(x => {
    const row: Record<string, number | string> = { d: x.d }
    for (const [p, h] of Object.entries(dayHours(x, draft))) { const k = keyOf.get(p); if (k) row[k] = h }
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
              <span className="font-mono font-medium tabular-nums"><Hrs v={Number(v ?? 0)} /></span>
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
