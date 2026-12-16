import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { LogOutIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { S, applyImport, emit, isEmpty, start, useStore } from '@/lib/store'
import { plural } from '@/lib/time'
import { cn } from '@/lib/utils'
import { ErrorText, Field, Modal, ModalFooter, toast } from './primitives'

/** Uruchamia wczytywanie danych; przy włączonej bazie wpuszcza do aplikacji dopiero po zalogowaniu. */
export function AuthGate({ children }: { children: ReactNode }) {
  useStore()
  useEffect(() => { void start() }, [])
  if (S.auth === 'wait') return S.status.warn ? <p role="alert" className="p-6 text-highlight">{S.status.text}</p> : null
  if (S.auth === 'out') return <LoginScreen />
  return <>{children}<LocalDataDialog /></>
}

function LoginScreen() {
  const [create, setCreate] = useState(false), [email, setEmail] = useState(''), [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState({ err: '', info: '' })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!email.trim() || !pass) { setMsg({ err: 'Podaj e-mail i hasło.', info: '' }); return }
    setBusy(true); setMsg({ err: '', info: '' })
    try { setMsg(await (await import('@/lib/cloud')).signIn(email.trim(), pass, create)) }
    catch (err) { console.error(err); setMsg({ err: 'Nie udało się połączyć z kontem. Spróbuj ponownie.', info: '' }) }
    setBusy(false)
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form noValidate onSubmit={submit} className="glass hud-corners flex w-full max-w-sm flex-col gap-4 bg-popover p-6 ring-1 ring-border">
        <div>
          <h1 className="hud-glow font-mono text-xl font-semibold tracking-[0.18em] text-primary uppercase">Czas pracy</h1>
          <p className="m-0 mt-1 text-sm text-muted-foreground">{create ? 'Załóż konto, aby zapisywać dane w bazie.' : 'Zaloguj się, aby zobaczyć swoje dane.'}</p>
        </div>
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

/** Inicjały z adresu: „jan.kowalski@…” → JK, „jan@…” → JA. */
function initials(email: string) {
  const name = email.split('@')[0].split('+')[0], parts = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '?').slice(0, 2)).toUpperCase()
}

const Avatar = ({ email, className }: { email: string; className?: string }) => (
  <span aria-hidden="true" className={cn('grid size-8 flex-none place-items-center rounded-full bg-primary/15 font-mono text-xs font-semibold tracking-normal text-primary ring-1 ring-primary/60', className)}>
    {initials(email)}
  </span>
)

/** Zalogowane konto: avatar z inicjałami, a po kliknięciu pełny adres i wylogowanie. */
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
      <button ref={btn} type="button" popoverTarget={id} aria-label={`Konto: ${S.email}`} title={S.email}
        className="cursor-pointer rounded-full outline-none hover:shadow-[0_0_14px_-2px_var(--glow)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
        <Avatar email={S.email} />
      </button>
      <div ref={pop} id={id} popover="auto" onBeforeToggle={place}
        className="fixed inset-auto m-0 w-max max-w-[min(320px,calc(100vw-16px))] hud-corners bg-popover p-4 font-sans text-sm tracking-normal text-popover-foreground normal-case shadow-[0_0_40px_-12px_var(--glow)] ring-1 ring-border backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <Avatar email={S.email} className="size-10 text-sm" />
          <div className="min-w-0">
            <p className="m-0 text-xs text-muted-foreground">Zalogowane konto</p>
            <p className="m-0 font-medium break-all">{S.email}</p>
          </div>
        </div>
        <Button variant="outline" size="lg" className="mt-3 w-full" onClick={async () => { pop.current?.hidePopover(); await (await import('@/lib/cloud')).signOut() }}>
          <LogOutIcon data-icon="inline-start" />Wyloguj
        </Button>
      </div>
    </>
  )
}
