import type { CSSProperties } from 'react'
import { Card } from '@/components/ui/card'
import { S, VAC, day, dayGap, dayOver, dayTotal, match, pcol, pname } from '@/lib/store'
import { MGEN, WD, fmt, isoWeek, monthDays, todayKey, type MonthDay } from '@/lib/time'
import { cn } from '@/lib/utils'
import { Deviation, Hrs, Tag } from './primitives'

type Handlers = { onAdd: (k: string) => void; onEdit: (k: string, id: string) => void }
type Row = { p: string; total: number; hours: number[]; ids: (string | undefined)[]; runs: { start: number; end: number }[] }

const NAME_COL = 184
const dayLabel = (x: MonthDay) => `${x.d} ${MGEN[S.m]}`

/** Dzień, który nie przerywa ciągu: weekend, święto albo urlop. */
const isOff = (x: MonthDay) => !x.work || !!day(x.k).v

/** Łączy dni z godzinami w ciągi; przerwa złożona wyłącznie z dni wolnych nie rozcina paska. */
function toRuns(hours: number[], days: MonthDay[]) {
  const runs: { start: number; end: number }[] = []
  hours.forEach((h, i) => {
    if (!h) return
    const last = runs[runs.length - 1]
    if (last && days.slice(last.end + 1, i).every(isOff)) last.end = i
    else runs.push({ start: i, end: i })
  })
  return runs
}

function buildRows(days: MonthDay[]): Row[] {
  const by = new Map<string, Row>()
  const row = (p: string) => {
    let r = by.get(p)
    if (!r) { r = { p, total: 0, hours: days.map(() => 0), ids: days.map(() => undefined), runs: [] }; by.set(p, r) }
    return r
  }
  days.forEach((x, i) => {
    const d = day(x.k)
    for (const e of d.w) {
      if (!(+e.h) || !match(e)) continue
      const r = row(e.p)
      r.hours[i] += +e.h; r.total += +e.h
      r.ids[i] ??= e.id
    }
    if (x.work && d.v && !S.q) { const r = row(VAC); r.hours[i] += S.norm; r.total += S.norm }
  })
  const rows = [...by.values()]
  for (const r of rows) r.runs = toRuns(r.hours, days)
  // Najwięcej godzin na górze, urlop zawsze na końcu
  return rows.sort((a, b) => (a.p === VAC ? 1 : 0) - (b.p === VAC ? 1 : 0) || b.total - a.total)
}

export function TimelineView({ onAdd, onEdit }: Handlers) {
  const tk = todayKey(), days = monthDays(S.y, S.m), rows = buildRows(days)
  const cols: CSSProperties = { gridTemplateColumns: `${NAME_COL}px repeat(${days.length}, minmax(34px, 1fr))` }

  // Tło kolumn: weekendy, dzisiaj, granice tygodni; kliknięcie pustego miejsca dodaje wpis tego dnia
  const background = (clickable: boolean) => days.map((x, i) => (
    <div key={x.k} aria-hidden="true" onClick={clickable ? () => onAdd(x.k) : undefined} title={clickable ? `Dodaj wpis · ${dayLabel(x)}` : undefined}
      style={{ gridColumn: i + 2, gridRow: 1 }}
      className={cn('border-l border-border/30', x.w === 1 && 'border-border', (!x.work || day(x.k).v) && 'bg-muted/60',
        x.k === tk && 'border-x border-primary/40 bg-primary/8', clickable && 'cursor-pointer hover:bg-accent')} />
  ))

  return (
    <Card aria-label="Oś czasu projektów" className="gap-0 overflow-hidden py-0">
      <div className="overflow-x-auto overscroll-x-contain">
        <div className="min-w-max">
          {/* Nagłówek: dni jako kolumny */}
          <div className="grid border-b" style={cols}>
            <div className="sticky left-0 z-[2] flex items-end bg-background px-3 py-2 font-mono text-[11px] tracking-[0.14em] text-primary/80 uppercase">Projekt</div>
            {days.map(x => (
              <div key={x.k} data-today={x.k === tk || undefined} title={[dayLabel(x), x.hol, x.w === 1 && `tydzień ${isoWeek(S.y, S.m, x.d)}`].filter(Boolean).join(' · ')}
                className={cn('relative flex flex-col items-center border-l border-border/30 py-1.5 font-mono leading-tight', x.w === 1 && 'border-border',
                  (!x.work || day(x.k).v) && 'bg-muted/60 text-muted-foreground', x.k === tk && 'border-x border-primary/40 bg-primary/12 text-primary')}>
                <span className="text-[11px] uppercase">{WD[x.w]}</span>
                <b className={cn('text-sm font-semibold tabular-nums', x.k === tk && 'hud-glow')}>{x.d}</b>
                {x.hol && <i className="absolute top-1 right-1 size-1.5 rounded-full bg-highlight" />}
              </div>
            ))}
          </div>

          {/* Wiersze projektów */}
          {rows.map(r => {
            const c = pcol(r.p), vac = r.p === VAC
            return (
              <div key={r.p} className="grid min-h-12 border-b border-border/50" style={cols}>
                <div style={{ gridColumn: 1, gridRow: 1 }} className="sticky left-0 z-[2] flex min-w-0 flex-col justify-center gap-0.5 bg-background px-3 py-1.5">
                  <Tag color={c} className="text-[13px]">{pname(r.p)}</Tag>
                  <span className="pl-1 font-mono text-[11px] text-muted-foreground tabular-nums"><Hrs v={r.total} /></span>
                </div>
                {background(!vac)}
                {r.runs.map(run => {
                  const len = run.end - run.start + 1
                  return (
                    <div key={run.start} style={{ gridColumn: `${run.start + 2} / span ${len}`, gridRow: 1, '--c': c, gridTemplateColumns: `repeat(${len}, minmax(0, 1fr))` } as CSSProperties}
                      className="pointer-events-none z-[1] my-2 grid border border-[color-mix(in_oklch,var(--c)_55%,transparent)] bg-[color-mix(in_oklch,var(--c)_10%,transparent)] shadow-[inset_3px_0_0_var(--c),0_0_14px_-6px_var(--c)]">
                      {r.hours.slice(run.start, run.end + 1).map((h, j) => {
                        const x = days[run.start + j], id = r.ids[run.start + j]
                        // Dzień bez godzin wewnątrz ciągu (weekend, święto, urlop): kreskowany łącznik
                        if (!h) return <span key={x.k} className="bg-[repeating-linear-gradient(135deg,color-mix(in_oklch,var(--c)_22%,transparent)_0_3px,transparent_3px_7px)]" />
                        const fill = 18 + 52 * Math.min(1, h / S.norm)
                        const label = `${pname(r.p)} · ${dayLabel(x)} · ${fmt(h)} h`
                        return vac ? (
                          <span key={x.k} title={label} className="grid place-items-center" style={{ background: `color-mix(in oklch, var(--c) ${fill}%, transparent)` }} />
                        ) : (
                          <button key={x.k} type="button" aria-label={`${label}. Edytuj`} title={label} onClick={() => id && onEdit(x.k, id)}
                            style={{ background: `color-mix(in oklch, var(--c) ${fill}%, transparent)` }}
                            className="pointer-events-auto grid cursor-pointer place-items-center font-mono text-[11px] font-semibold text-foreground tabular-nums outline-none hover:brightness-125 focus-visible:ring-2 focus-visible:ring-ring">
                            {fmt(h)}
                          </button>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
            )
          })}

          {!rows.length && (
            <div className="px-5 py-8 text-center text-muted-foreground">
              {S.q ? 'Nic nie pasuje do wyszukiwania.' : 'W tym miesiącu nie ma jeszcze wpisów z czasem pracy. Kliknij dzień w tabeli albo „Dodaj wpis”.'}
            </div>
          )}

          {/* Suma dnia z oznaczeniem braków i godzin ponad wymiar */}
          {rows.length > 0 && (
            <div className="grid bg-secondary/40" style={cols}>
              <div className="sticky left-0 z-[2] flex items-center bg-background px-3 py-2 font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">Suma dnia</div>
              {days.map(x => {
                const tot = dayTotal(x.k), gap = dayGap(x, tk), over = dayOver(x)
                return (
                  <div key={x.k} title={gap ? `Brakuje ${fmt(gap)} h` : over ? `${fmt(over)} h ponad wymiar dnia` : undefined}
                    className={cn('grid place-items-center border-l border-border/30 py-2 font-mono text-[11px] tabular-nums', x.w === 1 && 'border-border',
                      x.k === tk && 'border-x border-primary/40 bg-primary/8',
                      gap ? 'bg-highlight/10 font-semibold text-highlight shadow-[inset_0_-2px_0_var(--highlight)]' : tot >= S.norm ? 'text-success' : 'text-muted-foreground')}>
                    {tot ? fmt(tot) : x.work && day(x.k).v ? 'U' : x.work && x.k < tk ? '0' : ''}
                    <Deviation gap={gap} over={over} bare className="text-[10px] tracking-tighter leading-tight" />
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}
