# Pyknijmy: plan wdrożenia (do zatwierdzenia)

**Cel:** poprawki i nowe gry z briefu, fazami; po każdej fazie testy, przeglądarka (360 px i 1280 px, 2 graczy), commit i push na main.
**Stos:** TypeScript + Vite, vanilla DOM, PeerJS, GitHub Pages. Bez nowych ciężkich zależności i bez kluczy w kodzie.

## Zasady
- Ścieżki względne (`base: './'`), kody pokoi bez zmian, warstwa sieciowa bez przepisywania.
- Zmiana formatu stanu gry = podbicie `PROTOCOL_VERSION`.
- Istniejące gry i 31 pytań Mammonologii zostają.

## Przypadki, na które trzeba uważać
- Odpowiedź bez polskich znaków („lodz”) nadal zaliczona (chyba że zdecydujesz inaczej).
- Gracz wraca w środku rundy: nie widzi własnej karty w Czółku.
- Sieć sprawdzacza słów nie działa: runda i głosowanie idą dalej.
- Odpowiedź w ostatniej sekundzie: punkty minimalne, nigdy 0 ani ujemne.
- Stare linki zaproszeń działają po dodaniu podstron.

## Faza 1 (kolejność wykonania)

### 1. Dokładne dopasowanie odpowiedzi
- Pliki: `src/core/normalize.ts`, `popsauce.ts`, `czolko.ts`, `quiz.ts`, test `tests/scoring.test.ts`.
- Interfejs: `matchesAnswer(guess: string, accepted: string[]): boolean` — trim, małe litery, pojedyncze spacje, bez diakrytyków; zero Levenshteina.
- Bazgroły: podpowiedź „blisko” może zostać, nie zalicza.
- Test: „Irlandia” ≠ „Islandia”, „warszawaa” odrzucone, „  WARSZAWA ” i alias przyjęte.

### 2. PopSauce: punkty za czas, bez audio
- Plik: `popsauce.ts`, `build_popsauce.mjs`.
- `timePoints(remainingMs: number, totalMs: number): number` = `5 + max(1, ceil(10 * remainingMs / totalMs))`, czyli 6–15; cel punktowy zostaje. Tryb „tylko pierwszy” zostaje.
- Usunąć iTunes (JSONP, `audio`, `pickTrack` i jego test); muzyka pokazuje tytuł.
- Test: `timePoints(20000,20000)=15`, `timePoints(1,20000)=6`.

### 3. Bomba: informacja o słowniku
- Plik: `bomba.ts`. Tekst w regułach i na ekranie: odmiany się liczą; imiona, nazwiska, państwa i miasta nie.
- Test: słownik odrzuca „warszawa”, przyjmuje „domami” (najpierw sprawdzić, co zawiera plik).

### 4. Państwa-Miasta
- Pliki: `panstwaMiasta.ts`, nowy `src/games/sprawdzacz.ts`, `lobby.ts`, `public/data/kategorie_pm.json`, `layout.css`.
- Animacja losowania litery w fazie `preload` (z `prefers-reduced-motion`).
- Tabela wyników: kategoria → odpowiedź każdego gracza, punkty i powód (10/5/15/0).
- Własne kategorie już są: dodać usuwanie i zapamiętanie; nowe zestawy kategorii.
- `explain(category: string, word: string): Promise<{ ok: boolean | null; note: string }>` — listy lokalne + SJP, potem Wikipedia/Wikidata (`origin=*`, timeout 3,5 s). `null` = nie wiadomo.
- Decyduje większość; remis bez zmian; zła litera zawsze odrzucona.
- Test: zła litera + same ✔ = 0 pkt; błąd sieci = `ok: null`.

### 5. Czółko: wszyscy naraz
- Plik: `czolko.ts`, `tests/room.test.ts`.
- Każdy ma własne hasło; widzi cudze, swojego nie. Tryby `Hasła` i `Obrazki` (pule z PopSauce/„Zgadnij kto to?”).
- Hasło gracza nie może trafić do jego widoku publicznego ani prywatnego (test).

### 6. Take or Fake (nowa gra)
- Pliki: `src/games/takeOrFake.ts`, `public/data/take-or-fake.json`, `contracts.ts`, `index.ts`, `lobby.ts`, test.
- Zasady zależą od Twojej odpowiedzi; propozycja: stwierdzenie, każdy wybiera „Take” (prawda) albo „Fake”, punkty za czas, po rundzie wyjaśnienie ze źródłem.

### 7. Więcej treści
- Hasła do Jedno słowo, Państwa-Miasta, Czółko; obrazki.
- Cytaty Mammona: tylko dosłownie ze źródła (Mammonopedia), z linkiem; bez spraw prywatnych, zdrowia i obraźliwych. Czego nie da się sprawdzić, nie wchodzi.

### 8. Wygląd, stopka, README
- Kontrast (min. 4,5:1), cienie, mikroanimacje; stopka „© 2026 F4ntis”.
- README: gry, architektura, tryby, uruchomienie, testy, prywatność, roadmapa.

### 9. SEO
- `scripts/build_seo.mjs` generuje `public/<slug>/index.html` dla 8 gier z briefu: własne `<h1>`, 300–600 słów, canonical, Open Graph, JSON-LD (`VideoGame`, `FAQPage`), link do gry; `sitemap.xml`.
- Test: każda strona ma unikalny tytuł i h1, 300–600 słów, linki względne.

### 10. PL + EN
- `src/core/i18n.ts`: `t(key)`, `setLang('pl'|'en')`. Tylko interfejs; hasła zostają po polsku. Na końcu, bo dotyka prawie każdego pliku.

## Faza 2
Blackjack (żetony, na bazie `pokerEngine`), Chińczyk (2–4), klon Uno pod własną nazwą.

## Faza 3 (osobny plan przed kodem)
Haxball (wymaga zawodnego kanału danych i predykcji — zmiana w sieci, więc najpierw pytam), gra słowna na planszy (SJP już jest), gra planszowa ekonomiczna 2D.

## Kontrola po każdej fazie
`npx tsc --noEmit && npm test && npm run build`, scenariusz 2 graczy w Playwright (synchronizacja stanu), zrzuty 360/1280 px, push, sprawdzenie wdrożenia.
