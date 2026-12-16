import { useEffect, useState, type ReactNode } from 'react'
import { LogOutIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { S, applyImport, emit, isEmpty, start, useStore } from '@/lib/store'
import { plural } from '@/lib/time'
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

export function SignOutButton() {
  if (S.auth !== 'in') return null
  return (
    <Button variant="ghost" size="icon" aria-label={`Wyloguj: ${S.email}`} title={`Wyloguj: ${S.email}`}
      onClick={async () => (await import('@/lib/cloud')).signOut()}><LogOutIcon /></Button>
  )
}
