import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { CheckIcon, FlaskConicalIcon, LogOutIcon, PencilIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { S, applyImport, emit, isEmpty, start, useStore } from '@/lib/store'
import { plural } from '@/lib/time'
import { cn } from '@/lib/utils'
import { DbLoader } from './db-loader'
import { ErrorText, Field, Modal, ModalFooter, toast } from './primitives'

/** Uruchamia wczytywanie danych; przy włączonej bazie wpuszcza do aplikacji dopiero po zalogowaniu. */
export function AuthGate({ children }: { children: ReactNode }) {
  useStore()
  useEffect(() => { void start() }, [])
  if (S.auth === 'wait') return S.status.warn ? <p role="alert" className="p-6 text-highlight">{S.status.text}</p> : null
  if (S.auth === 'out') return <LoginScreen />
  if (S.auth === 'off') return children
  return <Session>{children}</Session>
}

const leave = async () => (S.demo ? (await import('@/lib/demo')).leaveDemo() : (await import('@/lib/cloud')).signOut())

/** Aplikacja po zalogowaniu; do wczytania danych przykrywa ją ekran bazy. */
function Session({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  return (
    <>
      <div inert={loading}>{children}</div>
      {loading ? <DbLoader onSignOut={leave} onDone={() => setLoading(false)} /> : <LocalDataDialog />}
    </>
  )
}

function LoginScreen() {
  const [create, setCreate] = useState(false), [name, setName] = useState(''), [email, setEmail] = useState(''), [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState({ err: '', info: '' })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (create && !name.trim()) { setMsg({ err: 'Podaj imię.', info: '' }); return }
    if (!email.trim() || !pass) { setMsg({ err: 'Podaj e-mail i hasło.', info: '' }); return }
    setBusy(true); setMsg({ err: '', info: '' })
    try { setMsg(await (await import('@/lib/cloud')).signIn(email.trim(), pass, create, name.trim())) }
    catch (err) { console.error(err); setMsg({ err: 'Nie udało się połączyć z kontem. Spróbuj ponownie.', info: '' }) }
    setBusy(false)
  }
  const demo = async () => {
    setBusy(true)
    try { (await import('@/lib/demo')).startDemo() }
    catch (err) { console.error(err); setMsg({ err: 'Nie udało się otworzyć konta testowego. Spróbuj ponownie.', info: '' }); setBusy(false) }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form noValidate onSubmit={submit} className="glass hud-corners flex w-full max-w-sm flex-col gap-4 bg-popover p-6 ring-1 ring-border">
        <div>
          <h1 className="hud-glow font-mono text-xl font-semibold tracking-[0.18em] text-primary uppercase">Czas pracy</h1>
          <p className="m-0 mt-1 text-sm text-muted-foreground">{create ? 'Załóż konto, aby zapisywać dane w bazie.' : 'Zaloguj się, aby zobaczyć swoje dane.'}</p>
        </div>
        {create && (
          <Field label="Imię" htmlFor="authName">
            <Input id="authName" autoComplete="given-name" maxLength={60} autoFocus className="h-9" value={name} onChange={e => setName(e.target.value)} />
          </Field>
        )}
        <Field label="E-mail" htmlFor="authEmail">
          <Input id="authEmail" type="email" autoComplete="email" autoFocus className="h-9" value={email} onChange={e => setEmail(e.target.value)} />
        </Field>
        <Field label="Hasło" htmlFor="authPass">
          <Input id="authPass" type="password" autoComplete={create ? 'new-password' : 'current-password'} className="h-9" value={pass} onChange={e => setPass(e.target.value)} />
        </Field>
        <div aria-live="polite" className="empty:hidden">
          {msg.err ? <ErrorText>{msg.err}</ErrorText> : msg.info ? <p className="m-0 text-sm">{msg.info}</p> : null}
        </div>
        <Button type="submit" size="lg" disabled={busy}>{create ? 'Załóż konto' : 'Zaloguj się'}</Button>
        <Button type="button" variant="ghost" size="lg" onClick={() => { setCreate(!create); setMsg({ err: '', info: '' }) }}>
          {create ? 'Mam już konto' : 'Nie mam konta'}
        </Button>
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" size="lg" disabled={busy} onClick={demo}><FlaskConicalIcon data-icon="inline-start" />Wypróbuj konto testowe</Button>
          <p className="m-0 text-center text-[13px] text-muted-foreground">Bez hasła, z przykładowymi danymi. Zmiany znikną po zamknięciu karty.</p>
        </div>
      </form>
    </main>
  )
}

/** Pierwsze logowanie na puste konto: przeniesienie danych zapisanych wcześniej w tej przeglądarce. */
function LocalDataDialog() {
  const offer = S.localOffer
  const close = () => { if (S.localOffer) { S.localOffer = null; emit() } }
  const days = offer ? Object.values(offer.days).filter(d => !isEmpty(d)).length : 0
  return (
    <Modal open={!!offer} onClose={close} title="Dane z tej przeglądarki" titleId="ldT"
      onSubmit={() => { if (!offer) return; applyImport(offer, true); close(); toast('Przeniesiono dane na konto') }}>
      <p className="m-0">Twoje konto jest puste, a w tej przeglądarce są zapisane dane: {plural(offer?.projects.length ?? 0, 'projekt', 'projekty', 'projektów')} i {plural(days, 'dzień', 'dni', 'dni')}. Przenieść je na konto?</p>
      <p className="m-0 text-[13px] text-muted-foreground">Kopia w przeglądarce zostanie bez zmian.</p>
      <ModalFooter>
        <Button type="button" variant="ghost" size="lg" onClick={close}>Nie teraz</Button>
        <Button type="submit" size="lg">Przenieś dane</Button>
      </ModalFooter>
    </Modal>
  )
}

/** Inicjały: „Jan Kowalski” albo „jan.kowalski@…” → JK; gdy jest tylko jedno słowo, jego dwie pierwsze litery. */
function initials(name: string, email: string) {
  const words = (s: string) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const n = words(name), e = words(email.split('@')[0].split('+')[0])
  const parts = n.length > 1 || (n.length && e.length < 2) ? n : e
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '?').slice(0, 2)).toUpperCase()
}

const Avatar = ({ className }: { className?: string }) => (
  <span aria-hidden="true" className={cn('grid size-8 flex-none place-items-center rounded-full bg-primary/15 font-mono text-xs font-semibold tracking-normal text-primary ring-1 ring-primary/60', className)}>
    {initials(S.name, S.email)}
  </span>
)

/** Imię i adres w menu konta; ołówek do zmiany imienia pokazuje się po najechaniu (na dotyku zawsze). */
function Identity() {
  const [edit, setEdit] = useState<string | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = (edit ?? '').trim()
    if (busy) return
    if (!name) { setErr('Podaj imię.'); return }
    setBusy(true); setErr('')
    const ok = await import('@/lib/cloud').then(c => c.saveName(name)).catch(() => false)
    setBusy(false)
    if (ok) setEdit(null); else setErr('Nie udało się zapisać imienia. Spróbuj ponownie.')
  }
  const label = S.name ? 'Zmień imię' : 'Dodaj imię'
  return (
    <div className="group/id flex items-center gap-3">
      <Avatar className="size-10 text-sm" />
      <div className="min-w-0 flex-1">
        {edit === null ? (
          <div className="flex items-center gap-1">
            <p className={cn('m-0 min-w-0 wrap-anywhere', S.name ? 'font-medium' : 'text-muted-foreground')}>{S.name || 'Brak imienia'}</p>
            {!S.demo && <Button variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={() => { setErr(''); setEdit(S.name) }}
              className="flex-none text-muted-foreground opacity-0 transition-opacity group-hover/id:opacity-100 hover:text-primary focus-visible:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none"><PencilIcon /></Button>}
          </div>
        ) : (
          <form noValidate onSubmit={submit} className="mb-1.5 flex gap-1.5">
            <Input aria-label="Imię" autoComplete="given-name" maxLength={60} autoFocus className="h-8" value={edit} onChange={e => setEdit(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEdit(null); setErr('') } }} />
            <Button type="submit" size="icon" aria-label="Zapisz imię" title="Zapisz imię" disabled={busy}><CheckIcon /></Button>
          </form>
        )}
        <ErrorText>{err}</ErrorText>
        <p className="m-0 text-xs wrap-anywhere text-muted-foreground">{S.demo ? 'Przykładowe dane. Zmiany znikną po zamknięciu karty.' : S.email}</p>
      </div>
    </div>
  )
}

/** Zalogowane konto: avatar i imię, a po kliknięciu pełny adres, zmiana imienia i wylogowanie. */
export function AccountMenu() {
  const id = useId()
  const btn = useRef<HTMLButtonElement>(null), pop = useRef<HTMLDivElement>(null)
  if (S.auth !== 'in') return null
  const place = (e: React.ToggleEvent) => {
    if (e.newState !== 'open') return
    const r = btn.current!.getBoundingClientRect()
    pop.current!.style.top = `${r.bottom + 8}px`
    pop.current!.style.right = `${Math.max(8, document.documentElement.clientWidth - r.right)}px`
  }
  return (
    <>
      <button ref={btn} type="button" popoverTarget={id} aria-label={`Konto: ${S.name || S.email}`} title={S.email || S.name}
        className="flex cursor-pointer items-center gap-2 rounded-full outline-none hover:shadow-[0_0_14px_-2px_var(--glow)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
        <Avatar />
        {S.name && <span className="max-w-32 truncate pr-2 font-sans text-sm tracking-normal text-foreground normal-case max-xl:hidden">{S.name}</span>}
      </button>
      <div ref={pop} id={id} popover="auto" onBeforeToggle={place}
        className="fixed inset-auto m-0 w-max max-w-[min(320px,calc(100vw-16px))] hud-corners bg-popover p-4 font-sans text-sm tracking-normal text-popover-foreground normal-case shadow-[0_0_40px_-12px_var(--glow)] ring-1 ring-border backdrop-blur-xl">
        <Identity />
        <Button variant="outline" size="lg" className="mt-3 w-full" onClick={async () => { pop.current?.hidePopover(); await leave() }}>
          <LogOutIcon data-icon="inline-start" />{S.demo ? 'Wyjdź z konta testowego' : 'Wyloguj'}
        </Button>
      </div>
    </>
  )
}
