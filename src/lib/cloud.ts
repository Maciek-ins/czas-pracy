import { createClient } from '@supabase/supabase-js'
import { S, day, emit, isEmpty, loadData, readLocal, setRemote, setStatus } from './store'

/** Synchronizacja z Supabase: logowanie, wczytanie całości i zapis zmienionych dni. Ładowany tylko, gdy ustawiono klucze. */
const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)

const SAVED = 'Zapisywane automatycznie na Twoim koncie.'
let user = '' // id zalogowanego użytkownika
let dirtySettings = false, rev = 0 // rev: licznik lokalnych zmian
const dirtyDays = new Set<string>()
let timer: ReturnType<typeof setTimeout> | undefined
let running: Promise<boolean> | null = null

const isDate = (k: string) => { const t = new Date(k + 'T00:00:00Z'); return !isNaN(+t) && t.toISOString().slice(0, 10) === k }
const pending = () => dirtyDays.size > 0 || dirtySettings || !!running
const plan = (ms: number) => { clearTimeout(timer); timer = setTimeout(flush, ms) }

/** Wysyła wszystkie zaległe zmiany; false, gdy się nie udało (zmiany czekają na ponowną próbę). */
function flush(): Promise<boolean> {
  return (running ??= send().finally(() => { running = null }))
}
async function send() {
  clearTimeout(timer)
  const owner = user
  while (dirtyDays.size || dirtySettings) {
    const keys = [...dirtyDays], settings = dirtySettings
    dirtyDays.clear(); dirtySettings = false
    const { error } = await sb.rpc('save_data', {
      p_days: Object.fromEntries(keys.map(k => [k, isEmpty(day(k)) ? null : day(k)])),
      p_settings: settings ? { norm: S.norm, projects: S.projects } : null,
    })
    if (user !== owner) return false // w trakcie zapisu zmieniło się konto
    if (error) {
      console.error(error)
      for (const k of keys) dirtyDays.add(k)
      dirtySettings ||= settings
      setStatus('Nie udało się zapisać zmian. Ponawiam próbę…', true)
      plan(15000)
      return false
    }
    setStatus(SAVED)
  }
  return true
}

async function load() {
  const owner = user, at = rev
  const { data, error } = await sb.rpc('load_data')
  if (user !== owner || rev !== at) return // inne konto albo nowsze zmiany lokalne
  if (error) {
    console.error(error)
    setStatus(S.ready ? 'Brak połączenia z bazą.' : 'Nie udało się wczytać danych. Ponawiam próbę…', true)
    if (!S.ready) timer = setTimeout(load, 5000)
    return
  }
  loadData(data)
  // Puste konto, a w przeglądarce są dane sprzed logowania: zaproponuj przeniesienie
  if (!S.ready && !S.projects.length && !Object.keys(S.days).length) S.localOffer = readLocal()
  S.ready = true
  setStatus(SAVED)
}

/** Po powrocie do karty: dokończ zapis i pobierz zmiany z innych urządzeń. */
async function refresh() {
  if (user && S.ready && await flush() && !pending()) await load()
}

function setUser(id: string, email: string, name: string) {
  if (S.demo) return // karta z kontem testowym; wyjście z niego przeładowuje stronę
  if (S.name !== name) { S.name = name; emit() }
  if (id === user && S.auth !== 'wait') return
  clearTimeout(timer)
  user = id; dirtyDays.clear(); dirtySettings = false; rev++
  S.ready = false; S.projects = []; S.days = {}; S.norm = 8; S.localOffer = null
  S.auth = id ? 'in' : 'out'; S.email = email
  setStatus('Wczytywanie danych…')
  if (id) void load()
}

export function startCloud() {
  S.mode = 'cloud'
  setRemote({
    day: k => { if (isDate(k)) { dirtyDays.add(k); rev++; plan(400) } },
    settings: () => { dirtySettings = true; rev++; plan(400) },
  })
  // Wywołań Supabase nie wolno czekać wewnątrz tego callbacku, stąd setTimeout
  sb.auth.onAuthStateChange((_e, session) => { setTimeout(() => setUser(session?.user.id ?? '', session?.user.email ?? '', String(session?.user.user_metadata?.name ?? ''))) })
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (pending()) void flush() } else void refresh() })
  window.addEventListener('online', () => void refresh())
  window.addEventListener('beforeunload', e => { if (user && pending()) { void flush(); e.preventDefault() } })
}

// --- Konto ---
const ERRORS: Record<string, string> = {
  invalid_credentials: 'Nieprawidłowy e-mail lub hasło.',
  email_not_confirmed: 'Najpierw potwierdź adres linkiem z wiadomości e-mail.',
  user_already_exists: 'Konto z tym adresem już istnieje. Zaloguj się.',
  weak_password: 'Hasło jest za słabe. Użyj dłuższego.',
  signup_disabled: 'Zakładanie kont jest wyłączone.',
  over_email_send_rate_limit: 'Wysłano zbyt wiele wiadomości. Spróbuj ponownie później.',
}
/** Zwraca komunikat błędu i informację dla użytkownika (puste, gdy zalogowano). */
export async function signIn(email: string, password: string, create: boolean, name: string) {
  const { data, error } = create
    ? await sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } })
    : await sb.auth.signInWithPassword({ email, password })
  if (error) { console.error(error); return { err: ERRORS[error.code ?? ''] ?? 'Nie udało się połączyć z kontem. Spróbuj ponownie.', info: '' } }
  return { err: '', info: data.session ? '' : 'Sprawdź skrzynkę: wysłaliśmy link potwierdzający konto.' }
}

/** Zapisuje imię na koncie; false, gdy się nie udało. */
export async function saveName(name: string) {
  const { error } = await sb.auth.updateUser({ data: { name } })
  if (error) { console.error(error); return false }
  S.name = name; emit()
  return true
}

export async function signOut() {
  if (S.ready && !await flush() && !confirm('Ostatnie zmiany nie zostały zapisane w bazie. Wylogować i je utracić?')) return
  const { error } = await sb.auth.signOut({ scope: 'local' })
  if (error) { console.error(error); setStatus('Nie udało się wylogować. Spróbuj ponownie.', true) }
  emit()
}
