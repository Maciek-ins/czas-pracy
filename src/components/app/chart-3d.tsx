import { useEffect, useRef, useState } from 'react'
import { S, VAC, dayGap, dayOver } from '@/lib/store'
import { MGEN, WD, monthDays, todayKey } from '@/lib/time'
import { dayHours, type ChartProps } from './charts'
import { Deviation, Hrs } from './primitives'

/** Miesiąc w 3D: siatka tygodni i dni, słupek = dzień jako obrys bryły podzielonej na projekty; przerywany obrys = brak do normy. */
const H = 236, PITCH = 0.7, YAW = -0.45, SWAY = 0.35 // wysokość, kąty startowe, wychylenie samoczynnego ruchu
const HALF = 0.3, TALL = 2 // pół boku słupka i wysokość najwyższego słupka w komórkach siatki
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]]

type Col = { k: string; gx: number; gz: number; gap: number; over: number; parts: { p: string; h: number; color: string; label: string }[]; total: number }

export function Month3DChart({ slices, draft }: ChartProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef({ yaw: YAW, pitch: PITCH, t: 0, own: false, hover: false })
  const spots = useRef<{ k: string; x: number; y: number; top: number; r: number }[]>([])
  const [hit, setHit] = useState<string | null>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)

  const month = monthDays(S.y, S.m), lead = (month[0].w + 6) % 7, tk = todayKey()
  const cells = month.map((x, i) => ({ x, wd: (lead + i) % 7, row: Math.floor((lead + i) / 7), by: dayHours(x, draft) }))
  // Weekend tylko wtedy, gdy są w nim godziny; inaczej siatka kończy się na piątku
  const width = Math.max(5, ...cells.filter(c => Object.keys(c.by).length).map(c => c.wd + 1))
  const shown = cells.filter(c => c.wd < width), first = shown[0].row, weeks = shown[shown.length - 1].row - first + 1
  const cols: Col[] = shown.map(({ x, wd, row, by }) => {
    const parts = slices.filter(s => by[s.p]).map(s => ({ p: s.p, h: by[s.p], color: s.color, label: s.label }))
    return { k: x.k, gx: wd - (width - 1) / 2, gz: (weeks - 1) / 2 - (row - first), gap: draft ? 0 : dayGap(x, tk), over: draft ? 0 : dayOver(x), parts, total: parts.reduce((n, p) => n + p.h, 0) }
  })
  const top = Math.max(S.norm, ...cols.map(c => c.total)) // godziny najwyższego słupka
  const sel = cols.find(c => c.k === hit)

  const draw = () => {
    const el = canvas.current, ctx = el?.getContext('2d')
    if (!el || !ctx || !el.clientWidth) return
    const w = el.clientWidth, dpr = window.devicePixelRatio || 1
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(H * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(H * dpr) }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, H)

    // Zmienne CSS na kolory zrozumiałe dla canvas
    const css = getComputedStyle(el), color = (c: string) => c.replace(/var\((--[\w-]+)\)/, (_, n) => css.getPropertyValue(n).trim())
    const primary = color('var(--primary)'), warn = color('var(--highlight)'), muted = color('var(--muted-foreground)')
    const v = view.current, yaw = v.yaw + (v.own ? 0 : Math.sin(v.t) * SWAY)
    const F = 24, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch)
    // Skala mieści cały miesiąc przy każdym obrocie (promień podstawy z podpisami dni)
    const R = Math.hypot(width / 2, weeks / 2 + 0.5), near = F / (F - R)
    const cell = Math.min(w / (2 * R), H / (R * sp * (1 + near) + TALL * cp + 0.5))
    const mid = H / 2 + ((TALL * cp - R * sp * (near - 1)) / 2) * cell
    const project = (x: number, y: number, z: number) => {
      const rx = x * cy - z * sy, rz = x * sy + z * cy, depth = rz * cp - y * sp, s = F / (F + depth)
      return { x: w / 2 + rx * s * cell, y: mid - (y * cp + rz * sp) * s * cell, s, depth }
    }
    type P = ReturnType<typeof project>
    const poly = (ps: P[]) => { ctx.beginPath(); ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath() }
    const step = TALL / top
    ctx.lineJoin = 'round'
    spots.current = []
    // Podstawy dni pod wszystkimi słupkami; dziś i wskazany dzień z wyraźnym obrysem
    for (const c of cols) {
      const on = c.k === tk || c === sel
      poly(CORNERS.map(([dx, dz]) => project(c.gx + dx * 0.43, 0, c.gz + dz * 0.43)))
      ctx.strokeStyle = primary; ctx.globalAlpha = on ? 1 : 0.18; ctx.lineWidth = on ? 1.5 : 1; ctx.stroke()
    }
    // Słupki od najdalszego, same obrysy: bliższa bryła wymazuje to, co za nią, więc linie się nie plączą
    const order = cols.map(c => ({ c, depth: project(c.gx, 0, c.gz).depth })).sort((a, b) => b.depth - a.depth)
    for (const { c } of order) {
      const dim = sel && sel !== c ? 0.25 : 1
      const at = (i: number, h: number) => project(c.gx + CORNERS[i][0] * HALF, h * step, c.gz + CORNERS[i][1] * HALF)
      const ground = [0, 1, 2, 3].map(i => at(i, 0)), far = ground.reduce((m, p, i) => (p.depth > ground[m].depth ? i : m), 0)
      const [l, m, r] = [1, 2, 3].map(d => (far + d) % 4) // krawędzie bliższe widzowi; m najbliżej
      /** Obrys bryły między godzinami a i b: dwie przednie ściany, a na szczycie także pokrywa. */
      const box = (a: number, b: number, lid: boolean) => {
        poly([at(l, a), at(m, a), at(r, a), at(r, b), at(m, b), at(l, b)]); ctx.stroke()
        ctx.beginPath(); const p = at(m, a), q = at(m, b); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke()
        if (lid) { poly([0, 1, 2, 3].map(i => at(i, b))); ctx.stroke() }
      }
      if (c.total) {
        ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = 0.9
        poly([at(l, 0), at(m, 0), at(r, 0), at(r, c.total), at(far, c.total), at(l, c.total)]); ctx.fill()
        ctx.globalCompositeOperation = 'source-over'
      }
      if (c.gap) { ctx.setLineDash([2, 3]); ctx.lineWidth = 1; ctx.strokeStyle = warn; ctx.globalAlpha = 0.6 * dim; box(c.total, S.norm, true); ctx.setLineDash([]) }
      ctx.lineWidth = c === sel ? 2 : 1.4; ctx.globalAlpha = dim
      let h = 0
      c.parts.forEach((p, i) => { ctx.strokeStyle = color(p.color); box(h, h + p.h, i === c.parts.length - 1); h += p.h })
      const a = project(c.gx, 0, c.gz), b = project(c.gx, Math.max(c.total, c.gap ? S.norm : 1) * step, c.gz)
      spots.current.push({ k: c.k, x: a.x, y: a.y, top: b.y, r: cell * 0.5 })
    }
    // Dni tygodnia przy krawędzi bliższej widzowi
    ctx.globalAlpha = 0.9; ctx.fillStyle = muted; ctx.font = `10px ${css.getPropertyValue('--font-mono') || 'monospace'}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    const edge = (weeks / 2 + 0.35) * (cy >= 0 ? -1 : 1)
    for (let i = 0; i < width; i++) { const p = project(i - (width - 1) / 2, 0, edge); ctx.fillText(WD[(i + 1) % 7], p.x, p.y) }
    ctx.globalAlpha = 1
  }
  const paint = useRef(draw)
  useEffect(() => { paint.current = draw; draw() })

  // Powolne kołysanie, dopóki użytkownik nie obróci wykresu sam; kursor nad wykresem je wstrzymuje
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    let id = 0, last = performance.now()
    const tick = (now: number) => {
      const v = view.current, dt = Math.min(now - last, 100); last = now
      if (!mq.matches && !v.own && !v.hover) { v.t += dt / 3200; paint.current() }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    const ro = new ResizeObserver(() => paint.current())
    ro.observe(canvas.current!)
    return () => { cancelAnimationFrame(id); ro.disconnect() }
  }, [])

  const turn = (dx: number, dy: number) => {
    const v = view.current
    if (!v.own) { v.yaw += Math.sin(v.t) * SWAY; v.own = true }
    v.yaw += dx; v.pitch = Math.min(1.35, Math.max(0.2, v.pitch + dy))
    paint.current()
  }
  const point = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
    // Najbliższa widzowi kolumna pod kursorem (niżej na ekranie = bliżej)
    const found = spots.current.filter(s => Math.abs(s.x - x) < s.r && y > s.top - 4 && y < s.y + s.r * 0.6).sort((a, b) => b.y - a.y)[0]
    setHit(found?.k ?? null)
  }
  const title = (c: Col) => { const [, m, d] = c.k.split('-').map(Number); return `${WD[new Date(S.y, m - 1, d).getDay()]}, ${d} ${MGEN[m - 1]}` }
  const worked = cols.filter(c => c.parts.some(p => p.p !== VAC)).length

  return (
    <figure className="m-0">
      <canvas ref={canvas} tabIndex={0} role="img" style={{ height: H }}
        aria-label={`Miesiąc w 3D: godziny w kolejnych dniach, dni z pracą: ${worked}. Strzałki obracają wykres.`}
        className="block w-full cursor-grab touch-pan-y outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
        onPointerEnter={() => { view.current.hover = true }}
        onPointerLeave={() => { view.current.hover = false; setHit(null) }}
        onPointerDown={e => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); point(e) }}
        onPointerMove={e => {
          const d = drag.current
          if (!d) { point(e); return }
          turn((e.clientX - d.x) * 0.01, (e.clientY - d.y) * 0.006); drag.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
        onKeyDown={e => {
          const s = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key]
          if (s) { e.preventDefault(); turn(s[0], s[1]) }
        }} />
      <figcaption className="mt-1 min-h-9 text-center text-xs leading-snug text-muted-foreground">
        {sel ? (
          <>
            <b className="font-mono font-semibold text-foreground">{title(sel)} · <Hrs v={sel.total} /> <Deviation gap={sel.gap} over={sel.over} className="ml-1" /></b>
            <span className="flex flex-wrap justify-center gap-x-3">
              {sel.parts.map(p => <span key={p.p} className="flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: p.color }} />{p.label} <Hrs v={p.h} /></span>)}
            </span>
          </>
        ) : 'Przeciągnij, aby obrócić. Wskaż słupek, aby zobaczyć dzień.'}
      </figcaption>
    </figure>
  )
}
