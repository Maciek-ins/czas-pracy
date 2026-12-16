import { useEffect, useId, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties, type ReactNode } from 'react'
import { CheckIcon, ChevronDownIcon, XIcon } from 'lucide-react'
import { PAL, fmt } from '@/lib/time'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { colorName, swatch } from './styles'

/** Te same klasy co shadcn <Input>, dla natywnych select/textarea (bez osobnych komponentów shadcn). */
export const fieldClass =
  'w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 md:text-sm dark:bg-input/30'

export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(fieldClass, 'h-9', className)} {...props} />
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(fieldClass, 'min-h-24 resize-y py-2', className)} {...props} />
}

export function Field({ label, htmlFor, children, hint }: { label: string; htmlFor: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold">{label}</label>
      {children}
      {hint && <span className="text-[13px] text-muted-foreground">{hint}</span>}
    </div>
  )
}

/** Plakietka projektu; kolor projektu to dane użytkownika, więc przychodzi z danych przez --c. */
export function Tag({ color, children, className }: { color: string; children: ReactNode; className?: string }) {
  return (
    <span
      style={{ '--c': color } as CSSProperties}
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 truncate rounded-[2px] bg-[color-mix(in_oklch,var(--c)_12%,transparent)] px-2 py-0.5 text-sm ring-1 ring-[color-mix(in_oklch,var(--c)_35%,transparent)]',
        "before:size-1.5 before:flex-none before:bg-(--c) before:shadow-[0_0_8px_var(--c)] before:content-['']",
        className,
      )}
    >
      {children}
    </span>
  )
}

/** Okno modalne na natywnym <dialog> (fokus, Esc, tło). */
export function Modal({ open, onClose, title, titleId, children, onSubmit }: {
  open: boolean; onClose: () => void; title: ReactNode; titleId: string; children: ReactNode; onSubmit?: (e: React.FormEvent) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-24px)] w-[min(560px,calc(100vw-24px))] glass hud-corners bg-popover p-0 text-popover-foreground shadow-[0_0_60px_-20px_var(--glow)] ring-1 ring-border"
    >
      <form noValidate onSubmit={e => { e.preventDefault(); onSubmit?.(e) }} className="flex flex-col gap-3.5 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="hud-glow font-mono text-base tracking-[0.14em] text-primary uppercase">{title}</h2>
          <Button type="button" variant="ghost" size="icon-lg" aria-label="Zamknij" onClick={onClose}><XIcon /></Button>
        </div>
        {children}
      </form>
    </dialog>
  )
}

/** Godziny z jednostką tuż przy liczbie. */
export const Hrs = ({ v }: { v: number | string }) => (
  <span className="whitespace-nowrap normal-case">{typeof v === 'number' ? fmt(v) : v}<span className="ml-[0.12em]">h</span></span>
)

/** Odchylenie od wymiaru w godzinach, w nawiasie: braki z minusem (bursztynowe), nadgodziny z plusem (zielone). bare: bez „h” (ciasne pola). */
export function Deviation({ gap = 0, over = 0, bare, className }: { gap?: number; over?: number; bare?: boolean; className?: string }) {
  const h = gap || over
  if (!h) return null
  return (
    <small title={gap ? `Brakuje ${fmt(gap)} h` : `${fmt(over)} h ponad wymiar`}
      className={cn('text-xs font-semibold whitespace-nowrap tabular-nums', gap ? 'text-highlight' : 'text-over', className)}>
      ({gap ? '−' : '+'}{bare ? fmt(h) : <Hrs v={h} />})
    </small>
  )
}

export const ModalFooter = ({ children }: { children: ReactNode }) => (
  <div className="mt-1 flex flex-wrap justify-end gap-2">{children}</div>
)

export const ErrorText = ({ children }: { children: ReactNode }) =>
  children ? <p className="m-0 text-sm font-semibold text-highlight">{children}</p> : null

// --- Toast z „Cofnij” ---
type ToastState = { msg: string; undo: (() => void) | null } | null
let toastState: ToastState = null, toastTimer: ReturnType<typeof setTimeout> | undefined
const toastListeners = new Set<() => void>()
const setToast = (v: ToastState) => { toastState = v; toastListeners.forEach(l => l()) }
export function toast(msg: string, undo: (() => void) | null = null) {
  setToast({ msg, undo })
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => setToast(null), 6000)
}
export function Toaster() {
  const t = useSyncExternalStore(cb => { toastListeners.add(cb); return () => toastListeners.delete(cb) }, () => toastState)
  if (!t) return null
  return (
    <div role="status" className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 glass hud-corners bg-popover py-1.5 pr-1.5 pl-5 font-mono text-sm text-popover-foreground shadow-xl ring-1 ring-border">
      <span>{t.msg}</span>
      {t.undo && (
        <Button variant="outline" size="lg"
          onClick={() => { t.undo!(); setToast(null) }}>Cofnij</Button>
      )}
    </div>
  )
}

// --- Wybór koloru projektu z palety ---

const PICKER_W = 228

export function ColorPicker({ value, onChange, used = [], label = 'Kolor projektu' }: {
  value: string; onChange: (c: string) => void; used?: { color: string; name: string }[]; label?: string
}) {
  const id = useId()
  const btn = useRef<HTMLButtonElement>(null), pop = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [hot, setHot] = useState<string | null>(null)
  const owners = (c: string) => used.filter(u => u.color === c).map(u => u.name)

  // Natywny popover leży w warstwie wierzchniej: nie ucina go przewijane okno dialogowe.
  useEffect(() => {
    const el = pop.current!
    const before = (e: Event) => {
      if ((e as ToggleEvent).newState !== 'open') return
      const r = btn.current!.getBoundingClientRect()
      el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - PICKER_W - 8))}px`
      // Pod przyciskiem, a gdy brakuje miejsca, nad nim
      if (innerHeight - r.bottom > 200) { el.style.top = `${r.bottom + 6}px`; el.style.bottom = 'auto' }
      else { el.style.bottom = `${innerHeight - r.top + 6}px`; el.style.top = 'auto' }
    }
    const toggle = (e: Event) => {
      const isOpen = (e as ToggleEvent).newState === 'open'
      setOpen(isOpen); setHot(null)
      if (isOpen) el.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
    }
    el.addEventListener('beforetoggle', before)
    el.addEventListener('toggle', toggle)
    return () => { el.removeEventListener('beforetoggle', before); el.removeEventListener('toggle', toggle) }
  }, [])

  // Strzałki przesuwają fokus po siatce 5×2
  const nav = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 5, ArrowUp: -5 }[e.key]
    if (!step) return
    e.preventDefault()
    const items = [...pop.current!.querySelectorAll<HTMLElement>('[role="radio"]')]
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[(i + step + items.length) % items.length]?.focus()
  }

  const shown = hot ?? value, shownOwners = owners(shown)
  return (
    <>
      <button ref={btn} type="button" popoverTarget={id} aria-label={`${label}: ${colorName(value)}. Zmień`} aria-expanded={open} title={colorName(value)}
        className="flex h-9 flex-none cursor-pointer items-center gap-1 border border-input bg-secondary pr-1 pl-1.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-accent">
        <i className="size-6 shadow-[0_0_10px_-2px_var(--c)]" style={{ background: swatch(value), '--c': value } as CSSProperties} />
        <ChevronDownIcon className={cn('size-3.5 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
      </button>
      <div ref={pop} id={id} popover="auto" style={{ width: PICKER_W }}
        className="fixed m-0 hud-corners bg-popover p-2.5 text-popover-foreground shadow-[0_0_40px_-12px_var(--glow)] ring-1 ring-border backdrop-blur">
        <p className="hud-label m-0 mb-2">{label}</p>
        <div role="radiogroup" aria-label={label} className="grid grid-cols-5 gap-1.5" onKeyDown={nav} onMouseLeave={() => setHot(null)}>
          {PAL.map(c => {
            const own = owners(c), sel = c === value
            return (
              <button key={c} type="button" role="radio" aria-checked={sel} tabIndex={sel ? 0 : -1}
                aria-label={`${colorName(c)}, ${own.length ? 'używa: ' + own.join(', ') : 'wolny'}`}
                onMouseEnter={() => setHot(c)} onFocus={() => setHot(c)}
                onClick={() => { onChange(c); pop.current!.hidePopover(); btn.current!.focus() }}
                style={{ background: swatch(c), '--c': c } as CSSProperties}
                className={cn('relative grid h-9 cursor-pointer place-items-center text-primary-foreground outline-none transition-shadow hover:shadow-[0_0_14px_-2px_var(--c)] focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-popover',
                  sel && 'ring-2 ring-foreground ring-offset-2 ring-offset-popover')}>
                {sel ? <CheckIcon className="size-4 stroke-3" /> : own.length > 0 && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary-foreground/70" />}
              </button>
            )
          })}
        </div>
        <p className="m-0 mt-2.5 flex min-h-8 items-start gap-2 border-t pt-2 text-xs leading-snug" aria-hidden="true">
          <i className="mt-0.5 size-3 flex-none" style={{ background: swatch(shown) }} />
          <span><b className="font-medium">{colorName(shown)}</b>
            <span className="text-muted-foreground"> · {shownOwners.length ? `używa: ${shownOwners.join(', ')}` : 'wolny'}</span></span>
        </p>
      </div>
    </>
  )
}

/** Przełącznik (natywny checkbox z rolą switch): kwadratowy tor, świecący suwak po włączeniu. */
export function Switch({ checked, onChange, children, className, title }: {
  checked: boolean; onChange: (v: boolean) => void; children: ReactNode; className?: string; title?: string
}) {
  return (
    <label title={title} className={cn('inline-flex min-h-8 cursor-pointer items-center gap-2 select-none', className)}>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span aria-hidden="true" className={cn(
        'relative h-4.5 w-8 flex-none bg-secondary ring-1 ring-border transition-colors motion-reduce:transition-none',
        'after:absolute after:top-[3px] after:left-[3px] after:size-3 after:bg-muted-foreground after:transition-transform motion-reduce:after:transition-none',
        'peer-checked:bg-primary/20 peer-checked:ring-primary peer-checked:after:translate-x-3.5 peer-checked:after:bg-primary peer-checked:after:shadow-[0_0_8px_var(--primary)]',
        'peer-hover:ring-primary/60 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring',
      )} />
      <span className="text-muted-foreground transition-colors peer-checked:text-foreground">{children}</span>
    </label>
  )
}
