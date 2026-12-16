import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react'
import { ChevronDownIcon, ChevronUpIcon, PlusIcon, StickyNoteIcon, TreePalmIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { S, day, dayGap, dayOver, emit, dayTotal, match, pcol, pname, toggleVacation } from '@/lib/store'
import { WD, fmt, isoWeek, monthDays, pct, todayKey } from '@/lib/time'
import { cn } from '@/lib/utils'
import { Deviation, Hrs, Switch, Tag } from './primitives'

type Handlers = { onAdd: (k: string) => void; onEdit: (k: string, id: string) => void; onNote: (k: string) => void }

// Dzisiejszy dzień: to samo zaznaczenie w tabeli i w kalendarzu
const todayRow = 'bg-linear-to-r from-primary/14 via-primary/5 to-transparent shadow-[inset_3px_0_0_var(--primary),inset_0_1px_0_oklch(0.84_0.14_200/0.35),inset_0_-1px_0_oklch(0.84_0.14_200/0.35)]'
const todayNum = "text-primary [text-shadow:0_0_10px_var(--primary)] before:mr-0.5 before:text-[9px] before:content-['▶']"
// Siatka dnia: dzień | wpisy | suma; siatka wpisu: projekt | zadanie | notatka | czas
const rowGrid = "grid grid-cols-[minmax(150px,200px)_minmax(0,1fr)_132px] max-md:grid-cols-[minmax(0,1fr)_auto]"
// Przeszłe dni z większą liczbą wpisów są zwinięte do tylu wierszy
const COLLAPSE_AFTER = 2
// Przeszłe dni są przygaszone; pełny kontrast wraca po najechaniu i przy fokusie
const pastDim = "*:opacity-70 *:transition-opacity hover:*:opacity-100 focus-within:*:opacity-100 motion-reduce:*:transition-none"
const entryGrid = "grid w-full grid-cols-[minmax(0,220px)_minmax(0,1.6fr)_minmax(0,1fr)_72px] items-center max-md:grid-cols-[minmax(0,1fr)_auto]"

/** Miernik wypełnienia normy dnia (segmentowany jak wskaźnik HUD). */
const DayMeter = ({ value, warn, over }: { value: number; warn?: boolean; over?: boolean }) => (
  <span className="block h-1 w-16 bg-secondary bg-[repeating-linear-gradient(90deg,transparent_0_7px,var(--background)_7px_8px)] max-md:hidden" aria-hidden="true">
    <i className={cn("block h-full", warn ? "bg-highlight" : over ? "bg-over" : "bg-primary")} style={{ width: `${Math.min(1, value) * 100}%` }} />
  </span>
)

/** Sumy tygodni miesiąca (urlop liczony jak dzień normy, tak jak w podsumowaniu miesiąca). */
function weekSums() {
  const out = new Map<number, { sum: number; norm: number }>()
  for (const x of monthDays(S.y, S.m)) {
    const w = isoWeek(S.y, S.m, x.d), cur = out.get(w) || { sum: 0, norm: 0 }
    cur.sum += dayTotal(x.k) + (x.work && day(x.k).v ? S.norm : 0)
    if (x.work) cur.norm += S.norm
    out.set(w, cur)
  }
  return out
}

function VacationToggle({ k, className }: { k: string; className?: string }) {
  const on = !!day(k).v
  return (
    <Button variant="ghost" size="icon-sm" aria-pressed={on} aria-label={on ? "Usuń urlop" : "Oznacz jako urlop"} title={on ? "Usuń urlop" : "Oznacz jako urlop"}
      onClick={e => { e.stopPropagation(); toggleVacation(k) }} className={cn(on ? "text-primary" : className)}><TreePalmIcon /></Button>
  )
}

const VacationBadge = () => (
  <span className="inline-flex items-center gap-1.5 rounded-md bg-primary/15 px-2 py-0.5 text-[13px] font-medium text-primary"><TreePalmIcon className="size-3.5" />Urlop</span>
)

const showAll = (v: boolean) => { S.showAll = v; emit() }

export function TableView({ onAdd, onEdit, onNote }: Handlers) {
  const tk = todayKey(), q = S.q.toLowerCase()
  const list = monthDays(S.y, S.m).filter(x =>
    (x.work || S.showAll || day(x.k).w.length || day(x.k).n || day(x.k).v) &&
    (!S.q || day(x.k).w.some(match) || String(day(x.k).n).toLowerCase().includes(q)))
  // Dni rozwinięte ręcznie przez użytkownika
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const toggleDay = (k: string) => setExpanded(prev => {
    const next = new Set(prev)
    if (next.has(k)) next.delete(k); else next.add(k)
    return next
  })
  // Nagłówek kolumn traci górne zaokrąglenie, gdy przyklei się pod nagłówkiem strony
  const headRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = headRef.current
    if (!el) return
    const check = () => el.toggleAttribute('data-stuck', el.parentElement!.getBoundingClientRect().top < el.getBoundingClientRect().top - 0.5)
    check()
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => { window.removeEventListener('scroll', check); window.removeEventListener('resize', check) }
  }, [])
  const weeks = weekSums()
  const todayIn = monthDays(S.y, S.m).find(x => x.k === tk), nowWeek = todayIn ? isoWeek(S.y, S.m, todayIn.d) : null
  // Akcje dnia widoczne po najechaniu (na urządzeniach dotykowych zawsze)
  const reveal = "text-muted-foreground pointer-fine:opacity-0 pointer-fine:group-hover/day:opacity-100 pointer-fine:group-focus-within/day:opacity-100"

  return (
    <Card aria-label="Dni miesiąca" className="gap-0 overflow-visible py-0">
      <div className="flex justify-end border-b px-3 py-1 text-sm md:hidden">
        <Switch checked={S.showAll} onChange={showAll}>weekendy i święta</Switch>
      </div>
      <div ref={headRef} className={cn(rowGrid, "sticky top-(--header-h) z-10 border-b glass bg-background/80 [&+*]:border-t-0 font-mono text-[11px] font-medium tracking-[0.14em] text-primary/80 uppercase max-md:hidden")}>
        <div className="flex items-center justify-between gap-2 py-1 pr-2 pl-3">Dzień
          <Switch checked={S.showAll} onChange={showAll} title="Pokaż weekendy i święta" className="normal-case tracking-normal">wolne</Switch>
        </div>
        <div className={entryGrid}>
          <span className="px-3 py-2">Projekt</span><span className="px-3 py-2">Zadanie</span>
          <span className="px-3 py-2">Notatka</span><span className="px-3 py-2 text-right">Czas</span>
        </div>
        <div className="px-3 py-2 text-right">Suma</div>
      </div>

      {list.map((x, i) => {
        const d = day(x.k), tot = dayTotal(x.k), ws = d.w.filter(match), gap = dayGap(x, tk), over = dayOver(x)
        const wk = isoWeek(S.y, S.m, x.d), prev = list[i - 1], newWeek = !S.q && (!prev || isoWeek(S.y, S.m, prev.d) !== wk), wsum = weeks.get(wk)!
        const collapsible = x.k < tk && !S.q && ws.length > COLLAPSE_AFTER
        const collapsed = collapsible && !expanded.has(x.k)
        const shown = collapsed ? ws.slice(0, COLLAPSE_AFTER) : ws
        const hidden = ws.slice(COLLAPSE_AFTER)
        return (
          <Fragment key={x.k}>
          {newWeek && (
            <div data-week-now={wk === nowWeek || undefined}
              className="flex scroll-mt-3 items-center gap-3 border-t bg-secondary/50 px-3 py-1.5 md:scroll-mt-[calc(var(--header-h)+2.25rem)] font-mono text-[11px] tracking-[0.12em] text-muted-foreground uppercase first:border-t-0">
              <span className="text-primary/90">Tydzień {wk}{wk === nowWeek && <span className="ml-2 text-highlight">· bieżący</span>}</span>
              <span className="ml-auto flex items-baseline gap-2 tabular-nums">
                <Deviation over={Math.max(0, wsum.sum - wsum.norm)} className="text-[11px]" />
                <span><b className={cn("font-semibold text-foreground", wsum.norm && wsum.sum >= wsum.norm && "text-success")}>{fmt(wsum.sum)}</b> / <Hrs v={wsum.norm} /></span>
              </span>
              <DayMeter value={wsum.norm ? wsum.sum / wsum.norm : 0} />
            </div>
          )}
          <div data-today={x.k === tk || undefined} data-gap={gap ? "" : undefined} aria-current={x.k === tk ? "date" : undefined}
            className={cn("group/day border-t last:rounded-b-xl", rowGrid, (!x.work || d.v) && "bg-muted/60", x.k < tk && !gap && pastDim,
              gap && "bg-highlight/5 shadow-[inset_3px_0_0_var(--highlight)]",
              x.k === tk && todayRow)}>
            <div className="flex flex-wrap content-start items-center gap-x-2 border-r py-2.5 pr-1 pl-3 max-md:border-r-0 max-md:pb-0">
              <b className={cn("w-6 text-right font-mono font-semibold tabular-nums", x.k === tk && todayNum, !x.work && "text-muted-foreground")}>{x.d}</b>
              <span className="w-5 font-mono text-xs text-muted-foreground uppercase">{WD[x.w]}</span>
              {x.hol && <span className="min-w-0 flex-1 truncate text-xs text-highlight" title={x.hol}>{x.hol}</span>}
              <span className="ml-auto flex">
                <VacationToggle k={x.k} className={reveal} />
                <Button variant="ghost" size="icon-sm" aria-label="Dodaj wpis" title="Dodaj wpis" className={reveal} onClick={() => onAdd(x.k)}><PlusIcon /></Button>
                <Button variant="ghost" size="icon-sm" aria-label="Notatka dnia" title="Notatka dnia" onClick={() => onNote(x.k)}
                  className={d.n ? "text-primary" : reveal}><StickyNoteIcon /></Button>
              </span>
              {d.n && (
                <button type="button" onClick={() => onNote(x.k)} title="Notatka dnia"
                  className="basis-full cursor-pointer truncate pb-1 text-left text-xs text-muted-foreground">{d.n}</button>
              )}
            </div>

            <div className="py-1.5 max-md:col-span-full max-md:pt-0">
              {d.v && <div className="flex min-h-9 items-center px-3"><VacationBadge /></div>}
              {shown.length ? shown.map(e => (
                <button key={e.id} type="button" aria-label="Edytuj wpis" onClick={() => onEdit(x.k, e.id)}
                  className={cn(entryGrid, "min-h-9 cursor-pointer border-t border-border/40 text-left text-sm first:border-t-0 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                    "[&>span]:truncate [&>span]:px-3 [&>span]:py-1 max-md:[&>span]:py-0.5")}>
                  <span className="max-md:col-1">{e.p && <Tag color={pcol(e.p)} className="text-[13px]">{pname(e.p)}</Tag>}</span>
                  <span className="max-md:col-span-full max-md:empty:hidden" title={e.x}>{e.x}</span>
                  <span className="text-muted-foreground max-md:col-span-full max-md:empty:hidden" title={e.n}>{e.n}</span>
                  <span className="pl-0! text-right font-mono font-medium tabular-nums max-md:col-2 max-md:row-1">{e.h ? <Hrs v={e.h} /> : <span className="text-xs text-highlight">brak h</span>}</span>
                </button>
              )) : !d.v && (
                <div className="flex min-h-9 items-center px-1.5 max-md:hidden">
                  <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => onAdd(x.k)}><PlusIcon data-icon="inline-start" />Dodaj wpis</Button>
                </div>
              )}
              {collapsible && (
                <button type="button" aria-expanded={!collapsed} onClick={() => toggleDay(x.k)}
                  className="flex min-h-8 w-full cursor-pointer items-center gap-1.5 border-t border-border/40 px-3 text-left text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&_svg]:size-3.5">
                  {collapsed
                    ? <><ChevronDownIcon />Pokaż jeszcze {hidden.length} · <Hrs v={hidden.reduce((s, e) => s + (+e.h || 0), 0)} /></>
                    : <><ChevronUpIcon />Zwiń</>}
                </button>
              )}
            </div>

            <div className={cn("flex flex-col items-end justify-start gap-1.5 border-l px-3 py-3 font-mono text-sm font-semibold whitespace-nowrap tabular-nums max-md:col-2 max-md:row-1 max-md:border-l-0",
              tot >= S.norm && "text-success")}>
              <span className="flex items-baseline gap-1.5">
                <Deviation gap={gap} over={over} />
                {!gap && !over && tot > 0 && x.work && <small className="text-xs font-medium text-muted-foreground">{pct(tot / S.norm)}</small>}
                {tot ? <Hrs v={tot} /> : d.v && x.work ? <span className="font-medium text-muted-foreground"><Hrs v={S.norm} /></span> : "–"}
              </span>
              {x.work && !d.v && <DayMeter value={tot / S.norm} warn={!!gap} over={over > 0} />}
            </div>
          </div>
          </Fragment>
        )
      })}
      {!list.length && <div className="px-5 py-7 text-center text-muted-foreground">Nic nie pasuje do wyszukiwania.</div>}
    </Card>
  )
}

export function CalendarView({ onAdd, onEdit }: Handlers) {
  const tk = todayKey(), days = monthDays(S.y, S.m), lead = (days[0].w + 6) % 7
  const tail = (7 - ((lead + days.length) % 7)) % 7
  const blank = (key: string) => <div key={key} className="border-r border-b bg-muted [&:nth-child(7n)]:border-r-0" />

  return (
    <Card aria-label="Dni miesiąca" className="grid grid-cols-7 gap-0 py-0">
      {['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'].map(w => (
        <div key={w} className="border-b bg-muted px-2.5 py-2 text-[13px] font-semibold text-muted-foreground">{w}</div>
      ))}
      {Array.from({ length: lead }, (_, i) => blank('l' + i))}
      {days.map(x => {
        const d = day(x.k), tot = dayTotal(x.k), gap = dayGap(x, tk), over = dayOver(x)
        return (
          // Cała komórka otwiera nowy wpis myszą; z klawiatury służy przycisk „+ Dodaj”.
          <div key={x.k} data-today={x.k === tk || undefined} data-gap={gap ? '' : undefined} aria-current={x.k === tk ? 'date' : undefined} onClick={e => { if (e.target === e.currentTarget || !(e.target as HTMLElement).closest('button')) onAdd(x.k) }}
            className={cn('group/cell flex min-h-32 cursor-pointer flex-col gap-0.5 border-r border-b p-1.5 [&:nth-child(7n)]:border-r-0 max-md:min-h-21 max-md:p-1',
              (!x.work || d.v) && 'bg-muted/60', x.k < tk && !gap && pastDim, gap && 'bg-highlight/5 shadow-[inset_0_-3px_0_var(--highlight)]',
              x.k === tk && todayRow)}>
            <div className="flex items-center justify-between gap-1 max-md:flex-wrap max-md:gap-y-0">
              <b className={cn('font-mono font-semibold', x.k === tk && todayNum)}>{x.d}</b>
              {(gap > 0 || tot > 0) && <span className={cn('ml-auto flex flex-wrap items-baseline justify-end gap-x-1.5 font-mono text-[13px] font-semibold tabular-nums max-md:text-xs', gap && 'text-highlight')}>
                <Deviation gap={gap} over={over} className="max-md:hidden" /><Deviation gap={gap} over={over} bare className="md:hidden" />
                <span className="whitespace-nowrap">{fmt(tot)}<span className="ml-[0.12em] max-md:hidden">h</span></span></span>}
            </div>
            {x.hol && <span className="text-xs leading-tight text-highlight max-md:hidden">{x.hol}</span>}
            {d.v && <span className="self-start max-md:hidden"><VacationBadge /></span>}
            {d.w.filter(match).map(e => (
              <button key={e.id} type="button" title={pname(e.p) + (e.x ? ': ' + e.x : '')} onClick={() => onEdit(x.k, e.id)}
                style={{ '--c': pcol(e.p) } as CSSProperties}
                className="min-h-6.5 cursor-pointer truncate rounded-md border-l-3 border-(--c) bg-[color-mix(in_srgb,var(--c)_16%,transparent)] px-1.5 py-0.5 text-left text-[13px] font-medium hover:bg-[color-mix(in_srgb,var(--c)_28%,transparent)] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none max-md:min-h-2 max-md:border-l-0 max-md:bg-(--c) max-md:p-0 max-md:text-[0px]">
                {e.h ? <><Hrs v={e.h} /> · </> : ''}{e.x || pname(e.p)}
              </button>
            ))}
            <div className="mt-auto flex items-center justify-between max-md:hidden">
              <Button variant="ghost" size="sm" onClick={() => onAdd(x.k)}
                className="text-muted-foreground opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100">+ Dodaj</Button>
              <VacationToggle k={x.k} className="text-muted-foreground opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" />
            </div>
          </div>
        )
      })}
      {Array.from({ length: tail }, (_, i) => blank('t' + i))}
    </Card>
  )
}
