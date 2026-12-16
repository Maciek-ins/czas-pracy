import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { S, active, addProject, day, dayTotal, setVacation, workDaysBetween, draftColor, emit, mut, nextColor, pname, proj, saveDay, saveSettings, type Draft } from '@/lib/store'
import { MGEN, fmt, monthDays, parseH, plural, todayKey, uid } from '@/lib/time'
import { cn } from '@/lib/utils'
import { ColorPicker, ErrorText, Field, Hrs, Modal, ModalFooter, NativeSelect, Textarea, toast } from './primitives'

// --- Wpis ---
export type EntryTarget = { k: string; id?: string } | null

export function EntryDialog({ target, onClose, onDraft }: {
  target: EntryTarget; onClose: () => void; onDraft: (d: Draft | null, newName: string) => void
}) {
  const [f, setF] = useState({ k: '', h: '', p: '', newP: '', newC: '', x: '', n: '' })
  const [err, setErr] = useState('')
  const hRef = useRef<HTMLInputElement>(null), xRef = useRef<HTMLInputElement>(null), pRef = useRef<HTMLSelectElement>(null), newRef = useRef<HTMLInputElement>(null)
  const editing = target?.id ? target : null
  const existing = editing ? day(editing.k).w.find(x => x.id === editing.id) : undefined

  // Otwarcie: wypełnij formularz
  useEffect(() => {
    if (!target) return
    const last = [...day(target.k).w].reverse().find(x => x.p)
    let p = existing ? existing.p : last?.p || active()[0]?.id || ''
    if (!p && !active().length) p = '__new'
    setF({ k: target.k, h: existing?.h ? fmt(existing.h) : '', p, newP: '', newC: nextColor(), x: existing?.x || '', n: existing?.n || '' })
    setErr('')
    requestAnimationFrame(() => (p === '__new' ? newRef : existing ? xRef : hRef).current?.focus())
  }, [target]) // eslint-disable-line react-hooks/exhaustive-deps

  const draft = (): Draft => ({ id: editing?.id || '__draft', k: f.k, p: f.p, h: parseH(f.h), x: f.x.trim(), n: f.n.trim() })
  // Podgląd na żywo w wykresie
  useEffect(() => { draftColor.value = target ? f.newC : ''; onDraft(target ? draft() : null, f.newP.trim()) }, [f, target]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<typeof f>) => setF(v => ({ ...v, ...patch }))

  const used = dayTotal(f.k) - (editing && editing.k === f.k ? +(existing?.h || 0) : 0), rest = S.norm - used
  const chips = [...new Set([0.5, 1, 2, 4, S.norm])].map(v => ({ v, label: '' }))
  if (rest > 0 && rest !== S.norm) chips.push({ v: rest, label: 'reszta dnia: ' })

  const opts = active().map(p => ({ id: p.id, name: p.name }))
  if (f.p && f.p !== '__new' && !opts.some(o => o.id === f.p)) opts.unshift({ id: f.p, name: pname(f.p) })

  const submit = () => {
    const d = draft()
    if (!/^\d{4}-\d\d-\d\d$/.test(d.k)) return setErr('Wybierz dzień.')
    if (d.p === '__new') {
      const n = f.newP.trim()
      if (!n) { setErr('Podaj nazwę nowego projektu.'); newRef.current?.focus(); return }
      d.p = addProject(n, f.newC)
    }
    if (!d.p) { setErr('Wybierz projekt.'); pRef.current?.focus(); return }
    if (!d.h && !d.x) { setErr('Podaj czas albo opis zadania.'); hRef.current?.focus(); return }
    const entry = { id: editing?.id || uid(), p: d.p, h: d.h, x: d.x, n: d.n }
    if (editing && editing.k !== d.k) { const od = mut(editing.k); od.w = od.w.filter(x => x.id !== entry.id); saveDay(editing.k) }
    const nd = mut(d.k), i = nd.w.findIndex(x => x.id === entry.id)
    if (i >= 0) nd.w[i] = entry; else nd.w.push(entry)
    saveDay(d.k)
    const [y, m] = d.k.split('-').map(Number); S.y = y; S.m = m - 1
    onClose(); emit()
  }

  const remove = () => {
    if (!editing) return
    const { k, id } = editing, dd = mut(k), i = dd.w.findIndex(x => x.id === id)
    if (i < 0) return
    const [rm] = dd.w.splice(i, 1)
    saveDay(k); onClose(); emit()
    toast('Usunięto wpis', () => { const d2 = mut(k); d2.w.splice(Math.min(i, d2.w.length), 0, rm); saveDay(k); emit() })
  }

  return (
    <Modal open={!!target} onClose={onClose} title={existing ? 'Edytuj wpis' : 'Nowy wpis'} titleId="dlgT" onSubmit={submit}>
      <div className="grid grid-cols-2 gap-3 max-[460px]:grid-cols-1">
        <Field label="Dzień" htmlFor="fDate"><Input type="date" id="fDate" required className="h-9" value={f.k} onChange={e => set({ k: e.target.value })} /></Field>
        <Field label="Czas (h)" htmlFor="fH">
          <Input ref={hRef} id="fH" inputMode="decimal" placeholder="np. 2,5 lub 1:30" autoComplete="off" className="h-9" value={f.h} onChange={e => set({ h: e.target.value })} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {chips.map(c => <Button key={c.label + c.v} type="button" variant="outline" onClick={() => set({ h: fmt(c.v) })}>{c.label}<Hrs v={c.v} /></Button>)}
      </div>
      <Field label="Projekt" htmlFor="fP">
        <NativeSelect ref={pRef} id="fP" value={f.p} onChange={e => { set({ p: e.target.value }); if (e.target.value === '__new') requestAnimationFrame(() => newRef.current?.focus()) }}>
          <option value="">Wybierz projekt</option>
          {opts.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          <option value="__new">+ Nowy projekt…</option>
        </NativeSelect>
        {f.p === '__new' && (
          <div className="flex gap-2">
            <ColorPicker value={f.newC} onChange={c => set({ newC: c })} used={S.projects} label="Kolor nowego projektu" />
            <Input ref={newRef} placeholder="Nazwa nowego projektu" aria-label="Nazwa nowego projektu" autoComplete="off" className="h-9" value={f.newP} onChange={e => set({ newP: e.target.value })} />
          </div>
        )}
      </Field>
      <Field label="Zadanie" htmlFor="fX"><Input ref={xRef} id="fX" placeholder="Co konkretnie robisz?" autoComplete="off" className="h-9" value={f.x} onChange={e => set({ x: e.target.value })} /></Field>
      <Field label="Notatka" htmlFor="fN"><Textarea id="fN" placeholder="Szczegóły, ustalenia, blokery…" value={f.n} onChange={e => set({ n: e.target.value })} /></Field>
      <ErrorText>{err}</ErrorText>
      <ModalFooter>
        {existing && <Button type="button" variant="ghost" size="lg" className="mr-auto text-destructive" onClick={remove}>Usuń wpis</Button>}
        <Button type="button" variant="ghost" size="lg" onClick={onClose}>Anuluj</Button>
        <Button type="submit" size="lg">Zapisz</Button>
      </ModalFooter>
    </Modal>
  )
}

// --- Notatka dnia ---
export function NoteDialog({ k, onClose }: { k: string | null; onClose: () => void }) {
  const [txt, setTxt] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (k) { setTxt(day(k).n || ''); requestAnimationFrame(() => ref.current?.focus()) } }, [k])
  const [, m, d] = (k || '0-1-0').split('-').map(Number)
  return (
    <Modal open={!!k} onClose={onClose} title={`Notatka · ${d} ${MGEN[m - 1]}`} titleId="dnT"
      onSubmit={() => { if (!k) return; mut(k).n = txt.trim(); saveDay(k); onClose(); emit() }}>
      <Textarea ref={ref} aria-label="Notatka dnia" placeholder="Ogólne notatki z tego dnia" className="min-h-40" value={txt} onChange={e => setTxt(e.target.value)} />
      <ModalFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onClose}>Anuluj</Button>
        <Button type="submit" size="lg">Zapisz</Button>
      </ModalFooter>
    </Modal>
  )
}

// --- Projekty ---
export function ProjectsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState(nextColor)
  const [norm, setNorm] = useState(fmt(S.norm))
  const newRef = useRef<HTMLInputElement>(null)
  useEffect(() => { if (open) { setNorm(fmt(S.norm)); setNewColor(nextColor()) } }, [open])

  const add = () => {
    const n = newName.trim(); if (!n) return
    addProject(n, newColor); setNewName(''); setNewColor(nextColor()); emit(); newRef.current?.focus()
  }
  const change = (fn: () => void) => { fn(); saveSettings(); emit() }

  return (
    <Modal open={open} onClose={onClose} title="Projekty" titleId="dpT" onSubmit={onClose}>
      <p className="m-0 text-[13px] text-muted-foreground">Kliknij kolor, aby wybrać inny z palety. Zarchiwizowane projekty znikają z listy wyboru, ale zostają w raportach.</p>
      <div className="flex flex-col gap-2">
        {S.projects.map(p => (
          <div key={p.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2" style={{ '--c': p.color } as CSSProperties}>
            <ColorPicker value={p.color} label={`Kolor projektu ${p.name}`} used={S.projects.filter(o => o.id !== p.id)}
              onChange={c => change(() => { p.color = c })} />
            <Input aria-label="Nazwa projektu" defaultValue={p.name} className={cn('h-9', p.archived && 'text-muted-foreground line-through')}
              onChange={e => change(() => { proj(p.id)!.name = e.target.value })} />
            <Button type="button" variant="ghost" size="lg" onClick={() => change(() => { p.archived = !p.archived })}>{p.archived ? 'Przywróć' : 'Archiwizuj'}</Button>
          </div>
        ))}
        {!S.projects.length && <p className="m-0 text-[13px] text-muted-foreground">Nie masz jeszcze projektów.</p>}
      </div>
      <div className="flex gap-2">
        <ColorPicker value={newColor} onChange={setNewColor} used={S.projects} label="Kolor nowego projektu" />
        <Input ref={newRef} placeholder="Nazwa nowego projektu" aria-label="Nazwa nowego projektu" autoComplete="off" className="h-9" value={newName}
          onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
        <Button type="button" size="lg" onClick={add}>Dodaj</Button>
      </div>
      <Field label="Wymiar dnia pracy (h)" htmlFor="norm"
        hint={<><Hrs v={8} /> to pełny etat, <Hrs v={4} /> pół etatu. Norma miesiąca to dni robocze bez świąt w Polsce; święto w sobotę obniża ją o jeden dzień.</>}>
        <Input id="norm" inputMode="decimal" className="h-9 max-w-30" value={norm}
          onChange={e => { setNorm(e.target.value); const v = parseH(e.target.value); if (v > 0) change(() => { S.norm = v }) }} />
      </Field>
      <ModalFooter><Button type="submit" size="lg">Gotowe</Button></ModalFooter>
    </Modal>
  )
}

// --- Urlop dla zakresu dni ---
const dateLabel = (k: string) => { const [, m, d] = k.split('-').map(Number); return `${d} ${MGEN[m - 1]}` }

export function VacationDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [from, setFrom] = useState(''), [to, setTo] = useState('')
  const fromRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!open) return
    // Domyślnie dziś, a gdy oglądany jest inny miesiąc: jego pierwszy dzień roboczy
    const tk = todayKey(), days = monthDays(S.y, S.m)
    const k = days.some(x => x.k === tk) ? tk : (days.find(x => x.work) || days[0]).k
    setFrom(k); setTo(k)
    requestAnimationFrame(() => fromRef.current?.focus())
  }, [open])

  const keys = workDaysBetween(from, to)
  const already = keys.filter(k => day(k).v).length
  const withWork = keys.filter(k => dayTotal(k) > 0).length
  const bad = !!from && !!to && from > to

  const apply = (on: boolean) => {
    const changed = setVacation(keys, on)
    onClose()
    if (!changed.length) return
    const msg = on ? `Urlop: ${plural(changed.length, 'dzień roboczy', 'dni robocze', 'dni roboczych')}`
      : `Usunięto urlop z ${plural(changed.length, 'dnia', 'dni', 'dni')}`
    toast(msg, () => setVacation(changed, !on))
  }

  return (
    <Modal open={open} onClose={onClose} title="Urlop" titleId="vacT" onSubmit={() => keys.length && apply(true)}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Od" htmlFor="vacFrom">
          <Input ref={fromRef} id="vacFrom" type="date" className="h-9 font-mono [color-scheme:dark]" value={from}
            onChange={e => { setFrom(e.target.value); if (!to || e.target.value > to) setTo(e.target.value) }} />
        </Field>
        <Field label="Do" htmlFor="vacTo">
          <Input id="vacTo" type="date" min={from} className="h-9 font-mono [color-scheme:dark]" value={to} onChange={e => setTo(e.target.value)} />
        </Field>
      </div>
      <div className="border-l-2 border-primary/60 bg-secondary/60 px-3 py-2 text-sm" aria-live="polite">
        {bad ? <ErrorText>Data końcowa jest wcześniejsza niż początkowa.</ErrorText>
          : keys.length ? (
            <>
              <b className="font-mono font-semibold">{plural(keys.length, 'dzień roboczy', 'dni robocze', 'dni roboczych')}</b>
              <span className="text-muted-foreground"> · {dateLabel(keys[0])}{keys.length > 1 && ` – ${dateLabel(keys[keys.length - 1])}`} · <Hrs v={keys.length * S.norm} /> normy. Weekendy i święta są pomijane.</span>
              {already > 0 && <span className="block text-muted-foreground">Urlop jest już zaznaczony na {plural(already, 'dzień', 'dni', 'dni')}.</span>}
              {withWork > 0 && <span className="block text-highlight">{plural(withWork, 'dzień ma', 'dni mają', 'dni ma')} już wpisy z czasem pracy. Wpisy zostaną bez zmian.</span>}
            </>
          ) : <span className="text-muted-foreground">W tym zakresie nie ma dni roboczych.</span>}
      </div>
      <ModalFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onClose}>Anuluj</Button>
        <Button type="button" variant="outline" size="lg" disabled={!already} onClick={() => apply(false)}>Usuń urlop</Button>
        <Button type="submit" size="lg" disabled={!keys.length || already === keys.length}>Zaznacz urlop</Button>
      </ModalFooter>
    </Modal>
  )
}
