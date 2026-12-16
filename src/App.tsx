import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CalendarCheckIcon, ChevronLeftIcon, ChevronRightIcon, FoldersIcon, PlusIcon, SearchIcon, TreePalmIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SignOutButton } from '@/components/app/auth'
import { ChartPanel } from '@/components/app/chart-panel'
import { EntryDialog, NoteDialog, ProjectsDialog, VacationDialog, type EntryTarget } from '@/components/app/dialogs'
import { Toaster } from '@/components/app/primitives'
import { segBtn } from '@/components/app/styles'
import { CalendarView, TableView } from '@/components/app/views'
import { TimelineView } from '@/components/app/timeline'
import { S, day, emit, match, useStore, type Draft, type View } from '@/lib/store'
import { MONTHS, monthDays, pad, plural, todayKey } from '@/lib/time'
import { cn } from '@/lib/utils'

/** Zegar systemowy (aktualizacja co sekundę). */
function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])
  return <time className="ml-auto tabular-nums text-primary hud-glow" dateTime={now.toISOString()}>{now.toLocaleTimeString('pl-PL')}</time>
}

export default function App() {
  useStore()
  const [entry, setEntry] = useState<EntryTarget>(null)
  const [noteK, setNoteK] = useState<string | null>(null)
  const [projOpen, setProjOpen] = useState(false)
  const [vacOpen, setVacOpen] = useState(false)
  // Skrót „/” przenosi fokus do wyszukiwarki (poza polami tekstowymi i oknami)
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || t.closest('input, textarea, select, [contenteditable], dialog')) return
      e.preventDefault(); searchRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const [preview, setPreview] = useState<{ draft: Draft | null; newName: string }>({ draft: null, newName: '' })

  // Wysokość przypiętego nagłówka jako --header-h (dla przyklejonego panelu i nagłówka tabeli)
  const headerRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = headerRef.current!
    const set = () => document.documentElement.style.setProperty('--header-h', el.offsetHeight + 'px')
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Bieżący tydzień na górze tabeli (w kalendarzu i przy wyszukiwaniu: dzisiejszy dzień na środku); po wczytaniu, zmianie widoku i kliknięciu „Dziś”
  const scrollToToday = (smooth = false) => requestAnimationFrame(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const behavior = smooth && !calm ? 'smooth' : 'instant'
    // Oś czasu: dzisiejsza kolumna na środku poziomo, bez przewijania strony w pionie
    if (S.view === 'line') { document.querySelector('[data-today]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior }); return }
    const week = document.querySelector('[data-week-now]'), el = week ?? document.querySelector('[data-today]')
    el?.scrollIntoView({ block: week ? 'start' : 'center', behavior })
  })
  useEffect(() => { if (S.ready) scrollToToday() }, [S.ready, S.view])

  const goMonth = (dl: number) => {
    let m = S.m + dl, y = S.y
    if (m < 0) { m = 11; y-- }
    if (m > 11) { m = 0; y++ }
    S.m = m; S.y = y; emit()
  }
  const setView = (v: View) => { S.view = v; try { localStorage.setItem('czasPracy.view', v) } catch { /* brak storage */ } emit() }
  const openEntry = (k: string, id?: string) => { if (S.ready) setEntry({ k, id }) }
  const addNew = () => {
    const tk = todayKey(), days = monthDays(S.y, S.m)
    openEntry(tk.startsWith(`${S.y}-${pad(S.m + 1)}`) ? tk : (days.find(x => x.work) || days[0]).k)
  }
  const goToday = () => { const t = new Date(); S.y = t.getFullYear(); S.m = t.getMonth(); emit(); scrollToToday(true) }
  // Wyniki wyszukiwania w oglądanym miesiącu: pasujące wpisy i dni (także po notatce dnia)
  const hits = S.q ? monthDays(S.y, S.m).reduce((acc, x) => {
    const d = day(x.k), n = d.w.filter(match).length
    if (n || String(d.n || '').toLowerCase().includes(S.q.toLowerCase())) { acc.days++; acc.entries += n }
    return acc
  }, { days: 0, entries: 0 }) : null
  const handlers = { onAdd: (k: string) => openEntry(k), onEdit: openEntry, onNote: (k: string) => S.ready && setNoteK(k) }

  return (
    <>
      <header ref={headerRef} className="glass z-20 border-b bg-background/55 md:sticky md:top-0 px-[max(4vw,16px)] pt-3 pb-3 backdrop-blur-md md:pt-5 md:pb-4">
        <div className="mx-auto max-w-[1760px]">
          {/* Wiersz marki: tytuł z lewej, status systemu i zegar z prawej (na telefonie status tylko z ostrzeżeniem) */}
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
            <div className="min-w-0">
              <h1 className="hud-glow truncate font-mono text-base font-semibold tracking-[0.14em] text-primary uppercase md:text-[clamp(20px,2.2vw,26px)] md:tracking-[0.18em]">Czas pracy</h1>
              <p className="hud-label m-0 mt-0.5 max-md:hidden">// centrum dowodzenia etatem</p>
            </div>
            {/* Wyszukiwanie obejmuje cały miesiąc we wszystkich widokach, więc stoi w wierszu marki; skrót: / */}
            <search className="flex min-w-0 items-center gap-2 max-md:order-last max-md:mt-2 max-md:basis-full md:mx-auto md:w-full md:max-w-lg md:flex-1">
              <div className="relative min-w-0 flex-1">
                <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input ref={searchRef} type="search" placeholder="Szukaj w zadaniach i notatkach" aria-label="Szukaj" aria-describedby="searchHits" aria-keyshortcuts="/"
                  className="peer h-9 bg-secondary pr-8 pl-8 font-mono text-[13px] placeholder:tracking-wide" onChange={e => { S.q = e.target.value.trim(); emit() }} />
                <kbd aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 border border-border px-1.5 font-mono text-[11px] leading-5 text-muted-foreground peer-focus:hidden peer-[:not(:placeholder-shown)]:hidden max-md:hidden">/</kbd>
              </div>
              <span id="searchHits" aria-live="polite" className={cn('flex-none font-mono text-xs whitespace-nowrap tabular-nums empty:hidden', hits && !hits.days ? 'text-highlight' : 'text-muted-foreground')}>
                {hits && (hits.days ? `${plural(hits.entries, 'wpis', 'wpisy', 'wpisów')} · ${plural(hits.days, 'dzień', 'dni', 'dni')}` : 'brak wyników')}
              </span>
            </search>
            <div className={cn('flex flex-wrap items-center justify-end gap-x-4 gap-y-1 font-mono text-[11px] tracking-[0.12em] text-muted-foreground uppercase', !S.status.warn && S.auth !== 'in' && 'max-md:hidden')}>
              <span className="flex items-center gap-1.5 max-md:hidden">
                <i className={cn('hud-blink size-1.5 rounded-full', S.status.warn ? 'bg-highlight shadow-[0_0_8px_var(--highlight)]' : 'bg-primary shadow-[0_0_8px_var(--primary)]')} />
                {S.ready ? 'sys · online' : 'sys · init'}
              </span>
              <span className={cn('normal-case tracking-normal', S.status.warn ? 'font-semibold text-highlight' : 'max-md:hidden')}>{S.status.text}</span>
              <Clock />
              <SignOutButton />
            </div>
          </div>

          {/* Ta sama siatka co <main>: miesiąc zaczyna się nad lewą krawędzią tabeli, przyciski kończą się równo z prawą */}
          <div className="mt-3 grid gap-x-5.5 md:mt-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="flex flex-wrap items-center gap-2 md:gap-2.5">
              {/* Miesiąc wyznacza zakres danych, więc stoi pierwszy: miesiąc → widok → wyszukiwanie → akcje */}
              <nav className="flex items-center gap-1 max-md:basis-full" aria-label="Miesiąc">
                <Button variant="outline" size="icon-lg" aria-label="Poprzedni miesiąc" onClick={() => goMonth(-1)}><ChevronLeftIcon /></Button>
                <div className="min-w-[8.2em] text-center font-mono text-[15px] font-semibold tracking-[0.1em] uppercase max-md:flex-1 md:text-base" aria-live="polite">{MONTHS[S.m]} {S.y}</div>
                <Button variant="outline" size="icon-lg" aria-label="Następny miesiąc" onClick={() => goMonth(1)}><ChevronRightIcon /></Button>
                <Button variant="outline" size="lg" className="ml-1" onClick={goToday}><CalendarCheckIcon data-icon="inline-start" />Dziś</Button>
              </nav>
              <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-border max-md:hidden" />
              <div role="group" aria-label="Widok" className="inline-flex bg-secondary p-0.5 ring-1 ring-border">
                {(['table', 'cal', 'line'] as const).map(v => (
                  <Button key={v} variant="ghost" size="lg" aria-pressed={S.view === v} onClick={() => setView(v)}
                    className={cn(segBtn, 'px-3 font-mono text-[0.75rem] tracking-[0.1em] uppercase md:px-4')}>{{ table: 'Tabela', cal: 'Kalendarz', line: 'Oś czasu' }[v]}</Button>
                ))}
              </div>
              <span className="flex-1" />
              <Button variant="outline" size="lg" aria-label="Urlop dla zakresu dni" title="Urlop dla zakresu dni" className="max-md:size-9 max-md:px-0" onClick={() => S.ready && setVacOpen(true)}>
                <TreePalmIcon data-icon="inline-start" className="max-md:m-0" /><span className="max-md:hidden">Urlop</span>
              </Button>
              <Button variant="outline" size="lg" aria-label="Projekty" title="Projekty" className="max-md:size-9 max-md:px-0" onClick={() => S.ready && setProjOpen(true)}>
                <FoldersIcon data-icon="inline-start" className="max-md:m-0" /><span className="max-md:hidden">Projekty</span>
              </Button>
              <Button size="lg" className="max-md:hidden" onClick={() => S.ready && addNew()}><PlusIcon data-icon="inline-start" />Dodaj wpis</Button>
            </div>
          </div>
        </div>
      </header>
      {/* Telefon: główna akcja pod kciukiem */}
      <Button size="icon-lg" aria-label="Dodaj wpis" className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 size-14 md:hidden [&_svg:not([class*=size-])]:size-6" onClick={() => S.ready && addNew()}><PlusIcon /></Button>

      <div className="px-[max(4vw,16px)]">
        <main className="mx-auto grid max-w-[1760px] items-start gap-5.5 pt-5 pb-24 md:pb-12 lg:grid-cols-[minmax(0,1fr)_320px]">
          {S.view === 'cal' ? <CalendarView {...handlers} /> : S.view === 'line' ? <TimelineView {...handlers} /> : <TableView {...handlers} />}
          <aside className="max-lg:order-first lg:sticky lg:top-[calc(var(--header-h)+1.25rem)] lg:max-h-[calc(100dvh-var(--header-h)-2.5rem)] lg:overflow-y-auto">
            <ChartPanel draft={entry ? preview.draft : null} newName={preview.newName} />
          </aside>
        </main>
      </div>

      <EntryDialog target={entry} onClose={() => setEntry(null)} onDraft={(draft, newName) => setPreview({ draft, newName })} />
      <NoteDialog k={noteK} onClose={() => setNoteK(null)} />
      <ProjectsDialog open={projOpen} onClose={() => setProjOpen(false)} />
      <VacationDialog open={vacOpen} onClose={() => setVacOpen(false)} />
      <Toaster />
    </>
  )
}
