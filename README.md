# Czas pracy

Ewidencja czasu pracy z podziałem na projekty (React, TypeScript, Vite, Tailwind).

```bash
npm install
npm run dev
```

Bez dodatkowej konfiguracji dane są zapisywane tylko w przeglądarce.

## Baza danych (Supabase)

1. Utwórz projekt na [supabase.com](https://supabase.com).
2. Otwórz **SQL Editor**, wklej zawartość `supabase/migrations/20261216120000_init.sql` i uruchom (jeden raz).
3. Skopiuj `.env.example` do `.env.local` i wpisz adres projektu oraz klucz **publishable** (lub starszy **anon**).
   Klucza `secret` / `service_role` nie wolno tu wpisywać: omija zabezpieczenia i trafiłby do przeglądarki.
4. W **Authentication → URL Configuration** ustaw **Site URL** na adres aplikacji (lokalnie ten, który wypisuje `npm run dev`).
5. Uruchom ponownie `npm run dev`, załóż konto i potwierdź je linkiem z e-maila.
   Konto możesz też dodać ręcznie w **Authentication → Users → Add user**.
6. Przy pierwszym logowaniu aplikacja zaproponuje przeniesienie danych z przeglądarki na konto.

Jeśli aplikacja ma być tylko dla Ciebie, po założeniu konta wyłącz rejestrację w ustawieniach **Authentication**.

### Jak to działa

- Tabele: `settings`, `projects`, `days`, `entries`. RLS ogranicza każdego użytkownika do własnych wierszy.
- `src/lib/cloud.ts` wczytuje całość funkcją `load_data()` i zapisuje zmienione dni funkcją `save_data()`.
- Zmiany z innych urządzeń pojawiają się po powrocie do karty. Przy równoczesnej edycji tego samego dnia
  wygrywa ostatni zapis; podobnie lista projektów zapisuje się w całości.
