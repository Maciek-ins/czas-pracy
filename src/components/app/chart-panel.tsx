import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { type ChartConfig } from '@/components/ui/chart'
import { ChartPieIcon, ChartColumnStackedIcon, Disc3Icon, Rotate3dIcon } from 'lucide-react'
import { DaysChart, DonutChart, DotBar, RingsChart, type ChartKind, type Slice } from './charts'
import { Month3DChart } from './chart-3d'
import { S, applyImport, balanceToDate, exportData, fromDoc, isEmpty, monthStats, pcol, pname, type Day, type Draft, type ImportData } from '@/lib/store'
import { MONTHS, PAL, migrateColor, fmt, parseH, pct, plural, todayKey } from '@/lib/time'
import { cn } from '@/lib/utils'
import { ErrorText, Hrs, Modal, ModalFooter, Tag, toast } from './primitives'
import { segBtn } from './styles'
import { CopyReport, SettlementButton } from './settlement'

export function ChartPanel({ draft, newName }: { draft: Draft | null; newName: string }) {
  const st = monthStats(draft)
  const scale = Math.max(st.norm, st.total) || 1
  const rest = st.norm - st.total
  const name = (p: string) => pname(p, newName)

  const [kind, setKind] = useState<ChartKind>(() => {
    try { let v = localStorage.getItem('czasPracy.chart'); if (v === 'orbits') v = '3d'; if (v && CHARTS.some(c => c.id === v)) return v as ChartKind } catch { /* brak storage */ }
    return 'donut'
  })
  const pick = (k: ChartKind) => { setKind(k); try { localStorage.setItem('czasPracy.chart', k) } catch { /* brak storage */ } }

  // Klucze serii muszą być bezpieczne dla CSS (ChartStyle tworzy z nich --color-<key>); kolor idzie za projektem, nie za pozycją.
  const slices: Slice[] = st.rows.map((r, i) => ({ key: `s${i}`, p: r.p, h: r.h, color: pcol(r.p), label: name(r.p) }))
  const config: ChartConfig = Object.fromEntries(slices.map(s => [s.key, { label: s.label, color: s.color }]))
  const props = { slices, config, total: st.total, norm: st.norm, draft }
  const Chart = CHART_VIEW[kind]
  // Bilans do wczoraj mówi więcej niż „do uzupełnienia” w trakcie miesiąca: pokazuje realną zaległość
  const bal = balanceToDate(), behind = bal.balance < -0.01
  const toGap = () => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.querySelector('[data-gap]')?.scrollIntoView({ block: 'center', behavior: calm ? 'instant' : 'smooth' })
  }
  const kpis = (
    <>
      <Kf value={<Hrs v={st.total} />} label={<>z <Hrs v={st.norm} /> normy</>} />
      {bal.past && bal.expected > 0 ? (
        <Kf value={<Hrs v={`${behind ? '−' : '+'}${fmt(Math.abs(bal.balance))}`} />} warn={behind}
          label={bal.gaps.length ? `bilans do wczoraj · ${plural(bal.gaps.length, 'dzień', 'dni', 'dni')} z brakami` : 'bilans do wczoraj'}
          onClick={bal.gaps.length ? toGap : undefined} />
      ) : (
        <Kf value={String(st.nd)} label={<>dni roboczych × <Hrs v={S.norm} /></>} />
      )}
      <Kf value={<Hrs v={rest < 0 ? '+' + fmt(-rest) : rest} />} label={rest < 0 ? 'ponad normę miesiąca' : 'do normy miesiąca'} />
    </>
  )

  return (
    <Card className="gap-0" aria-label="Podział etatu w miesiącu">
      <CardHeader>
        {draft && <p className="m-0 text-[13px] font-semibold text-highlight">Podgląd z niezapisanym wpisem</p>}
        <CardTitle className="hud-glow font-mono text-xs tracking-[0.16em] text-primary uppercase before:mr-1.5 before:content-['▍']">Podział etatu · {MONTHS[S.m]}</CardTitle>
        <CardAction>
          <div role="group" aria-label="Rodzaj wykresu" className="flex bg-secondary p-0.5 ring-1 ring-border">
            {CHARTS.map(c => (
              <Button key={c.id} variant="ghost" size="icon-sm" aria-pressed={kind === c.id} aria-label={c.label} title={c.label} onClick={() => pick(c.id)}
                className={segBtn}><c.Icon /></Button>
            ))}
          </div>
        </CardAction>
      </CardHeader>
      <CardContent className="mt-3.5">
        <Chart {...props} />
        <div className="mt-4 grid grid-cols-3 gap-2">{kpis}</div>
        <div className="mt-4"><SettlementButton /></div>

        <div className="mt-4 lg:columns-1 sm:max-lg:columns-2 sm:max-lg:gap-6">
          {st.rows.map(r => {
            const sh = st.norm ? r.h / st.norm : 0
            return (
              <div key={r.p} className="break-inside-avoid border-t py-2">
                <div className="flex justify-between gap-2 text-[15px]">
                  <Tag color={pcol(r.p)}>{name(r.p)}</Tag><b className="font-mono font-medium tabular-nums">{pct(sh)}</b>
                </div>
                <DotBar className="mt-1.5 mb-0.5" width={r.h / scale} color={pcol(r.p)} />
                <small className="text-[13px] text-muted-foreground">
                  <Hrs v={r.h} /> · {sh.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} etatu
                </small>
              </div>
            )
          })}
          {rest > 0.001 && st.rows.length > 0 && (
            <div className="break-inside-avoid border-t py-2">
              <div className="flex justify-between gap-2 text-[15px] text-muted-foreground"><span>Nieprzypisane</span><b>{pct(rest / st.norm)}</b></div>
              <DotBar className="mt-1.5 mb-0.5" width={0} />
              <small className="text-[13px] text-muted-foreground"><Hrs v={rest} /></small>
            </div>
          )}
          {!st.rows.length && <p className="text-[13px] text-muted-foreground">Wykres wypełni się, gdy dodasz pierwsze wpisy z czasem pracy.</p>}
        </div>
      </CardContent>
      <CardFooter className="mt-4 flex-wrap gap-2 border-t bg-transparent py-4">
        <div className="basis-full"><CopyReport /></div>
        <DataTransfer />
      </CardFooter>
    </Card>
  )
}

const CHARTS: { id: ChartKind; label: string; Icon: typeof ChartPieIcon }[] = [
  { id: 'donut', label: 'Pierścień', Icon: ChartPieIcon },
  { id: 'rings', label: 'Pierścienie projektów', Icon: Disc3Icon },
  { id: 'days', label: 'Dzień po dniu', Icon: ChartColumnStackedIcon },
  { id: '3d', label: 'Miesiąc w 3D', Icon: Rotate3dIcon },
]

const CHART_VIEW = { donut: DonutChart, rings: RingsChart, days: DaysChart, '3d': Month3DChart }

const Kf = ({ value, label, warn, onClick }: { value: ReactNode; label: ReactNode; warn?: boolean; onClick?: () => void }) => {
  const El = onClick ? 'button' : 'div'
  return (
  <El {...(onClick ? { type: 'button' as const, onClick, title: 'Pokaż pierwszy dzień z brakami' } : {})}
    className={cn('block border-l-2 bg-secondary/60 px-2 py-1.5 text-left', warn ? 'border-highlight' : 'border-primary/60',
      onClick && 'cursor-pointer hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none')}>
    <b className={cn('block font-mono text-base leading-tight font-semibold tabular-nums', warn && 'text-highlight')}>{value}</b>
    <span className={cn('block text-[11px] leading-snug text-muted-foreground', onClick && 'underline decoration-dotted underline-offset-2')}>{label}</span>
  </El>
  )
}

function DataTransfer() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [imp, setImp] = useState<{ data: ImportData | null; summary: string; err: string } | null>(null)

  const doExport = async () => {
    if (!S.ready) return
    const json = exportData(), name = `czas-pracy-${todayKey()}.json`
    if (!window.claude?.use) {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' })), a = document.createElement('a')
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast(`Zapisano plik ${name}`); return
    }
    try { const dl = await window.claude.use('downloads'); if (dl) { await dl.save({ filename: name, data: json }); toast(`Zapisano plik ${name}`); return } } catch (e) { console.error(e) }
    try { await navigator.clipboard.writeText(json); toast('Pobieranie niedostępne — dane skopiowano do schowka jako JSON') } catch { toast('Nie udało się wyeksportować danych') }
  }

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    try {
      const v = JSON.parse(await f.text())
      if (!v || typeof v !== 'object' || typeof v.days !== 'object' || !Array.isArray(v.projects)) throw new Error('format')
      const projects = v.projects.filter((p: any) => p && typeof p.id === 'string' && typeof p.name === 'string') // eslint-disable-line @typescript-eslint/no-explicit-any
        .map((p: any) => ({ id: p.id, name: p.name.slice(0, 120), color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? migrateColor(p.color) : PAL[0], archived: !!p.archived })) // eslint-disable-line @typescript-eslint/no-explicit-any
      const days: Record<string, Day> = {}
      for (const [k, d] of Object.entries(v.days)) if (/^\d{4}-\d\d-\d\d$/.test(k) && d && typeof d === 'object') {
        const x = fromDoc(d)
        x.w = x.w.map(e => ({ ...e, x: String(e.x).slice(0, 500), n: String(e.n).slice(0, 4000) })); x.n = String(x.n).slice(0, 4000)
        if (!isEmpty(x)) days[k] = x
      }
      const keys = Object.keys(days).sort(), n = keys.reduce((s, k) => s + days[k].w.length, 0)
      setImp({
        data: { projects, days, norm: parseH(v.norm) || 8 }, err: '',
        summary: `Plik ${f.name}: ${plural(projects.length, 'projekt', 'projekty', 'projektów')}, ${plural(keys.length, 'dzień', 'dni', 'dni')}, ${plural(n, 'wpis', 'wpisy', 'wpisów')}${keys.length ? ` (od ${keys[0]} do ${keys[keys.length - 1]})` : ''}.`,
      })
    } catch {
      setImp({ data: null, summary: `Plik ${f.name} nie jest eksportem z tej aplikacji.`, err: 'Wybierz plik JSON zapisany przyciskiem „Eksportuj JSON”.' })
    }
  }

  const run = (replace: boolean) => {
    if (!imp?.data) return
    const n = applyImport(imp.data, replace)
    setImp(null)
    toast(replace ? 'Dane zastąpione danymi z pliku' : `Połączono — zmienione dni: ${n}`)
  }

  return (
    <>
      <Button variant="ghost" size="lg" onClick={doExport}>Eksportuj JSON</Button>
      <Button variant="ghost" size="lg" onClick={() => S.ready && fileRef.current?.click()}>Importuj JSON</Button>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={onFile} />
      <Modal open={!!imp} onClose={() => setImp(null)} title="Import danych" titleId="diT">
        <p className="m-0">{imp?.summary}</p>
        <p className="m-0 text-[13px] text-muted-foreground">
          <b>Połącz</b> dodaje brakujące projekty i wpisy, nie ruszając istniejących. <b>Zastąp</b> usuwa wszystkie obecne dane i wstawia te z pliku; przed zastąpieniem warto zrobić eksport.
        </p>
        <ErrorText>{imp?.err}</ErrorText>
        <ModalFooter>
          <Button type="button" variant="ghost" size="lg" onClick={() => setImp(null)}>Anuluj</Button>
          <Button type="button" variant="destructive" size="lg" disabled={!imp?.data} onClick={() => run(true)}>Zastąp wszystko</Button>
          <Button type="button" size="lg" disabled={!imp?.data} onClick={() => run(false)}>Połącz</Button>
        </ModalFooter>
      </Modal>
    </>
  )
}
